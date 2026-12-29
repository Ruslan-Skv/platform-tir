'use client';

import { useCallback, useMemo, useRef, useState } from 'react';

import { useQueries } from '@tanstack/react-query';

import { useAuth } from '@/features/auth/context/AuthContext';
import type {
  ContractDocumentPackageKind,
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';
import { getServiceCatalogCategory } from '@/shared/api/service-catalog';
import {
  serviceCatalogCategoryQueryKey,
  useServiceCatalog,
} from '@/shared/lib/hooks/useServiceCatalog';
import { packageKindCreatesEmbeddedEstimates } from '@/views/admin/ContractDocuments/packages/config/packageDirectionRegistry';
import { isProductDirectionPackageKind } from '@/views/admin/ContractDocuments/packages/config/productDirectionPackageKind';
import { persistEstimateWorkspacePresets } from '@/views/admin/ContractDocuments/packages/pages/estimates/workspace/estimateWorkspacePersist';

import {
  type AddendumEstimateSectionMode,
  clampEstimateAdditionalMarkupPercent,
  getGroupEstimateAdditionalMarkupPercent,
  parseOptionalPercentInput,
} from '../../estimates/applyEstimatePresetIds';
import {
  type EstimateCalculatorDraftCustomItems,
  createEstimateCustomItemId,
  parseCustomWorkFormInput,
} from '../../estimates/estimateCustomWorkItems';
import {
  type QuickEstimateCategoryInput,
  buildQuickEstimatePreset,
  moveQuickEstimateCategory,
  parseQuickEstimateDraft,
  quickEstimateDraftsByCategory,
  quickEstimateEditBlockReason,
  quickEstimateResultingGroupKey,
  resolveAddendumQuickEstimateObjectAddress,
  resolveQuickEstimateCalcName,
  resolveQuickEstimateObjectAddress,
  resolveQuickEstimateRoomDraft,
  validateQuickEstimateInput,
} from '../../estimates/packageEstimateQuickCreate';
import { buildPackageCustomerTemplateFields } from '../../form/customerTemplateFields';
import type { PackageFormData } from '../../form/packageForm';
import { packageCustomerBlockHasContent } from '../../questionnaires/applyCrmContractToForm';

/** Черновик строки «Дополнительные виды работ» по категории (поля ввода). */
export type QuickEstimateCustomDraft = { name: string; unit: string; price: string };

function parsePositiveQuantity(raw: string): number {
  const n = Number(raw.replace(',', '.').trim());
  return Number.isFinite(n) && n > 0 ? n : 0;
}

/** Итог по категории: количества × цены каталога/доп. работ (для заголовка секции). */
export type QuickEstimateCategoryPreview = {
  /** Позиции с количеством > 0 (каталог + доп. работы). */
  lineCount: number;
  /** Сумма без наценки; при hasUnknownPrice — только по позициям с известной ценой. */
  total: number;
  markupBase: number;
  /** У части выбранных позиций нет цены в каталоге — точный итог недоступен. */
  hasUnknownPrice: boolean;
};

function computeQuickEstimateCategoryPreview(params: {
  qtyMap: Record<string, string>;
  customDefs: EstimateCalculatorDraftCustomItems;
  customNoMarkup: boolean;
  items: Array<{ id: string; price?: number }>;
}): QuickEstimateCategoryPreview {
  const priceById = new Map(params.items.map((it) => [it.id, it.price] as const));
  let total = 0;
  let markupBase = 0;
  let lineCount = 0;
  let hasUnknownPrice = false;
  for (const [itemId, raw] of Object.entries(params.qtyMap)) {
    const qty = parsePositiveQuantity(raw);
    if (qty <= 0) continue;
    lineCount += 1;
    const custom = params.customDefs[itemId];
    if (custom) {
      const amount = custom.price * qty;
      total += amount;
      if (!params.customNoMarkup) markupBase += amount;
      continue;
    }
    const price = priceById.get(itemId);
    if (typeof price !== 'number') {
      hasUnknownPrice = true;
      continue;
    }
    total += price * qty;
    markupBase += price * qty;
  }
  return { lineCount, total, markupBase, hasUnknownPrice };
}

function emptyCustomDraft(): QuickEstimateCustomDraft {
  return { name: '', unit: 'шт', price: '' };
}

export type QuickEstimateFormStateKeyInput = {
  title: string;
  /** Наценка, % (undefined — «наценка объекта»). */
  markup?: number;
  /** Поле «Помещение». */
  room?: string;
  slugs: string[];
  linesBySlug: Record<string, Array<{ itemId: string; quantity: number }>>;
  customItemsBySlug: Record<string, EstimateCalculatorDraftCustomItems>;
  noMarkupBySlug: Record<string, boolean>;
};

/**
 * Канонический ключ состояния формы правки: для «Сохранить» неактивна без изменений.
 * Позиции и кастомные работы сортируются по itemId — порядок не влияет на «грязь».
 */
export function quickEstimateFormStateKey(input: QuickEstimateFormStateKeyInput): string {
  const sortedLines = Object.fromEntries(
    Object.entries(input.linesBySlug).map(([slug, lines]) => [
      slug,
      [...lines].sort((a, b) => a.itemId.localeCompare(b.itemId)),
    ])
  );
  const sortedCustom = Object.fromEntries(
    Object.entries(input.customItemsBySlug).map(([slug, defs]) => [
      slug,
      Object.fromEntries(
        Object.entries(defs)
          .sort(([a], [b]) => a.localeCompare(b))
          .map(([id, def]) => [id, [def.name, def.unit, def.price]])
      ),
    ])
  );
  const sortedNoMarkup = Object.fromEntries(
    Object.entries(input.noMarkupBySlug)
      .filter(([, v]) => v)
      .sort(([a], [b]) => a.localeCompare(b))
  );
  return JSON.stringify({
    title: input.title.trim(),
    markup: input.markup ?? null,
    room: input.room?.trim() ?? '',
    slugs: input.slugs,
    lines: sortedLines,
    custom: sortedCustom,
    noMarkup: sortedNoMarkup,
  });
}

/**
 * Куда прикрепляется расчёт, созданный модалкой вкладки договора:
 * - `package` — смета/счёт-заказ договора (вкладка «Смета»/«Счёт-заказ»);
 * - `addendum` — раздел активного Д/с («Смета дополнительных работ» или «Непроводимые работы»).
 */
export type PackageEstimateCreateTarget = {
  kind: 'package' | 'addendum';
  /**
   * Вкладка только для просмотра: договор подписан (или отказ) — для `package`;
   * Д/с подписано или оплачено — для `addendum`.
   */
  locked: boolean;
};

export type UsePackageEstimateCreateModalOptions = {
  packageKind: ContractDocumentPackageKind;
  target: PackageEstimateCreateTarget;
  form: PackageFormData;
  linkedCrmCustomerId: string | null;
  estimatePresets: ContractEstimatePreset[];
  estimateGroups: ContractEstimateGroup[];
  /**
   * Объект вкладки: для `package` — выбранный/зафиксированный объект сметы; для `addendum` —
   * объект Д/с, заданный сметой (счёт-заказом) договора (`__ungrouped__` — «Вне объекта»,
   * пусто — объект договора ещё не определён).
   */
  contractEstimateObjectKey: string;
  /** Расчёты, прикреплённые к подписанным договорам/Д/с — правка закрыта (как в «Расчётах»). */
  lockedEstimatePresetIds: Set<string>;
  setEstimatePresets: React.Dispatch<React.SetStateAction<ContractEstimatePreset[]>>;
  setEstimateGroups: React.Dispatch<React.SetStateAction<ContractEstimateGroup[]>>;
  /**
   * Прикрепление свежесозданного расчёта к форме пакета (со свежим списком пресетов);
   * `addendumMode` — раздел Д/с, в который прикрепить (для цели `addendum`).
   */
  attachCreatedPreset: (
    presetId: string,
    presets: ContractEstimatePreset[],
    groups: ContractEstimateGroup[],
    addendumMode: AddendumEstimateSectionMode
  ) => void;
  /** Сохранение отредактированного здесь расчёта: пересчёт сметы пакета + отложенное сохранение. */
  presetUpdated: (
    presetId: string,
    presets: ContractEstimatePreset[],
    groups: ContractEstimateGroup[]
  ) => void;
};

export function usePackageEstimateCreateModal({
  packageKind,
  target,
  form,
  linkedCrmCustomerId,
  estimatePresets,
  estimateGroups,
  contractEstimateObjectKey,
  lockedEstimatePresetIds,
  setEstimatePresets,
  setEstimateGroups,
  attachCreatedPreset,
  presetUpdated,
}: UsePackageEstimateCreateModalOptions) {
  const { user } = useAuth();
  const catalog = useServiceCatalog();
  const targetKind = target.kind;
  const targetLocked = target.locked;
  const [isOpen, setIsOpen] = useState(false);
  /** Правка существующего расчёта (иначе — создание нового). */
  const [editingPresetId, setEditingPresetId] = useState<string | null>(null);
  /** Раздел Д/с, в который прикрепится новый расчёт (задаётся при открытии — цель `addendum`). */
  const [createAddendumMode, setCreateAddendumMode] =
    useState<AddendumEstimateSectionMode>('additional');
  const [titleDraft, setTitleDraft] = useState('');
  /** Поле «Помещение»: помещение расчёта в смете/счёт-заказе (одно на все категории). */
  const [roomDraft, setRoomDraft] = useState('');
  const [selectedSlugs, setSelectedSlugs] = useState<string[]>([]);
  const [markupRaw, setMarkupRaw] = useState('');
  /** Количество по позиции: qtyBySlug[slug][itemId] — строки ввода (каталог и est-custom:*). */
  const [qtyBySlug, setQtyBySlug] = useState<Record<string, Record<string, string>>>({});
  const [customItemsBySlug, setCustomItemsBySlug] = useState<
    Record<string, EstimateCalculatorDraftCustomItems>
  >({});
  const [customDraftBySlug, setCustomDraftBySlug] = useState<
    Record<string, QuickEstimateCustomDraft>
  >({});
  const [customNoMarkupBySlug, setCustomNoMarkupBySlug] = useState<Record<string, boolean>>({});
  /**
   * Текущие имена блоков позиций категорий — помещение в смете («Работы», «Помещение 1», …).
   * Поле «Помещение» заменяет их, только если его изменили.
   */
  const [calcNameBySlug, setCalcNameBySlug] = useState<Record<string, string>>({});
  /** Поле «Помещение» на момент открытия модалки (при создании — пусто). */
  const editBaselineRoomRef = useRef('');
  /** Ошибка формы «Дополнительные виды работ» по категории. */
  const [customErrorBySlug, setCustomErrorBySlug] = useState<Record<string, string | null>>({});
  const [error, setError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  /** Состояние формы на момент открытия правки — «Сохранить» активна только при отличиях. */
  const [editBaselineKey, setEditBaselineKey] = useState<string | null>(null);

  const categories = useMemo(() => {
    const list = catalog.data?.categories ?? [];
    return list.map((c) => ({ slug: c.slug, name: c.name })).filter((c) => c.slug);
  }, [catalog.data]);

  const categoryDetails = useQueries({
    queries: selectedSlugs.map((slug) => ({
      queryKey: serviceCatalogCategoryQueryKey(slug),
      queryFn: () => getServiceCatalogCategory(slug),
      staleTime: 60_000,
      gcTime: 5 * 60_000,
    })),
  });

  const detailBySlug = useMemo(() => {
    const map: Record<
      string,
      { loading: boolean; items: Array<{ id: string; name: string; unit: string; price?: number }> }
    > = {};
    selectedSlugs.forEach((slug, idx) => {
      const q = categoryDetails[idx];
      map[slug] = {
        loading: q?.isLoading ?? false,
        items: (q?.data?.items ?? []).map((it) => ({
          id: it.id,
          name: it.name,
          unit: it.unit,
          ...(typeof it.price === 'number' ? { price: it.price } : {}),
        })),
      };
    });
    return map;
  }, [selectedSlugs, categoryDetails]);

  const resetForm = useCallback(() => {
    setEditingPresetId(null);
    setTitleDraft('');
    setRoomDraft('');
    editBaselineRoomRef.current = '';
    setSelectedSlugs([]);
    setMarkupRaw('');
    setQtyBySlug({});
    setCustomItemsBySlug({});
    setCustomDraftBySlug({});
    setCustomNoMarkupBySlug({});
    setCalcNameBySlug({});
    setCustomErrorBySlug({});
    setEditBaselineKey(null);
    setError(null);
  }, []);

  /** Открытие создания: для цели `addendum` — раздел Д/с, в который прикрепится новый расчёт. */
  const open = useCallback(
    (addendumMode: AddendumEstimateSectionMode = 'additional') => {
      setCreateAddendumMode(addendumMode);
      resetForm();
      setIsOpen(true);
    },
    [resetForm]
  );

  /** Почему расчёт нельзя править в модалке вкладки (null — можно). */
  const editBlockReason = useCallback(
    (preset: ContractEstimatePreset): string | null => {
      if (targetLocked) {
        return targetKind === 'addendum'
          ? 'Д/с подписано или оплачено: расчёты этого Д/с не меняются.'
          : 'Договор подписан: вкладка только для просмотра.';
      }
      if (lockedEstimatePresetIds.has(preset.id)) {
        return 'Расчёт закрыт для изменений: прикреплён к пакету со статусом «Договор подписан» или к подписанному Д/с.';
      }
      return quickEstimateEditBlockReason(preset);
    },
    [targetLocked, targetKind, lockedEstimatePresetIds]
  );

  /** Правка прикреплённого расчёта прямо здесь: черновики по категориям → поля модалки. */
  const openEdit = useCallback(
    (preset: ContractEstimatePreset) => {
      const reason = editBlockReason(preset);
      if (reason) {
        setError(reason);
        return;
      }
      const drafts = quickEstimateDraftsByCategory(preset);
      const nextQty: Record<string, Record<string, string>> = {};
      const nextCustom: Record<string, EstimateCalculatorDraftCustomItems> = {};
      const nextNoMarkup: Record<string, boolean> = {};
      const nextCalcNames: Record<string, string> = {};
      const nextSlugs = Object.keys(drafts);
      const baselineLines: Record<string, Array<{ itemId: string; quantity: number }>> = {};
      for (const [slug, draftRaw] of Object.entries(drafts)) {
        const parsed = parseQuickEstimateDraft(draftRaw);
        if (!parsed) {
          setError('Расчёт с несколькими помещениями — редактируйте его в разделе «Расчёты».');
          return;
        }
        const qtyMap: Record<string, string> = {};
        for (const line of parsed.lines) qtyMap[line.itemId] = String(line.quantity);
        nextQty[slug] = qtyMap;
        baselineLines[slug] = parsed.lines;
        if (Object.keys(parsed.customItems).length > 0) nextCustom[slug] = parsed.customItems;
        if (parsed.customItemsNoMarkup) nextNoMarkup[slug] = true;
        nextCalcNames[slug] = parsed.calcName;
      }
      /** Точка отсчёта: с этим ключом сравнивается текущее состояние («Сохранить» без правок неактивна). */
      const nextRoomDraft = resolveQuickEstimateRoomDraft(nextCalcNames);
      editBaselineRoomRef.current = nextRoomDraft;
      setEditBaselineKey(
        quickEstimateFormStateKey({
          title: preset.title,
          markup:
            typeof preset.additionalMarkupPercent === 'number'
              ? preset.additionalMarkupPercent
              : undefined,
          room: nextRoomDraft,
          slugs: nextSlugs,
          linesBySlug: baselineLines,
          customItemsBySlug: nextCustom,
          noMarkupBySlug: nextNoMarkup,
        })
      );
      setEditingPresetId(preset.id);
      setTitleDraft(preset.title);
      setRoomDraft(nextRoomDraft);
      setSelectedSlugs(Object.keys(drafts));
      setMarkupRaw(
        typeof preset.additionalMarkupPercent === 'number'
          ? String(preset.additionalMarkupPercent)
          : ''
      );
      setQtyBySlug(nextQty);
      setCustomItemsBySlug(nextCustom);
      setCustomDraftBySlug({});
      setCustomNoMarkupBySlug(nextNoMarkup);
      setCalcNameBySlug(nextCalcNames);
      setCustomErrorBySlug({});
      setError(null);
      setIsOpen(true);
    },
    [editBlockReason]
  );

  const close = useCallback(() => {
    if (saving) return;
    setIsOpen(false);
    resetForm();
  }, [saving, resetForm]);

  const toggleCategory = useCallback((slug: string) => {
    setSelectedSlugs((prev) =>
      prev.includes(slug) ? prev.filter((s) => s !== slug) : [...prev, slug]
    );
  }, []);

  /** Сдвиг категории вверх/вниз: порядок панели = порядок категорий в смете/счёт-заказе. */
  const moveCategory = useCallback((slug: string, direction: -1 | 1) => {
    setSelectedSlugs((prev) => moveQuickEstimateCategory(prev, slug, direction));
  }, []);

  const setQuantity = useCallback((slug: string, itemId: string, raw: string) => {
    setQtyBySlug((prev) => ({
      ...prev,
      [slug]: { ...(prev[slug] ?? {}), [itemId]: raw },
    }));
  }, []);

  const setCustomDraftField = useCallback(
    (slug: string, field: keyof QuickEstimateCustomDraft, value: string) => {
      setCustomDraftBySlug((prev) => ({
        ...prev,
        [slug]: { ...(prev[slug] ?? emptyCustomDraft()), [field]: value },
      }));
    },
    []
  );

  const addCustomItem = useCallback(
    (slug: string) => {
      const draft = customDraftBySlug[slug] ?? emptyCustomDraft();
      const def = parseCustomWorkFormInput(draft.name, draft.unit, draft.price);
      if (!def) {
        setCustomErrorBySlug((prev) => ({
          ...prev,
          [slug]: 'Укажите название, единицу измерения и цену за единицу (неотрицательное число).',
        }));
        return;
      }
      const itemId = createEstimateCustomItemId();
      setCustomItemsBySlug((prev) => ({
        ...prev,
        [slug]: { ...(prev[slug] ?? {}), [itemId]: def },
      }));
      setQuantity(slug, itemId, '1');
      setCustomDraftBySlug((prev) => ({ ...prev, [slug]: emptyCustomDraft() }));
      setCustomErrorBySlug((prev) => ({ ...prev, [slug]: null }));
    },
    [customDraftBySlug, setQuantity]
  );

  const removeCustomItem = useCallback((slug: string, itemId: string) => {
    setCustomItemsBySlug((prev) => {
      const next = { ...(prev[slug] ?? {}) };
      delete next[itemId];
      return { ...prev, [slug]: next };
    });
  }, []);

  const toggleCustomNoMarkup = useCallback((slug: string) => {
    setCustomNoMarkupBySlug((prev) => ({ ...prev, [slug]: !prev[slug] }));
  }, []);

  /**
   * Позиции категории с количеством > 0: каталог + кастомные. Идут по введённым количествам
   * (а не по каталогу) — при правке сохраняются и позиции, которых уже нет в каталоге.
   */
  const buildCategoryLines = useCallback(
    (slug: string): Array<{ itemId: string; quantity: number }> => {
      const qtyMap = qtyBySlug[slug] ?? {};
      const customDefs = customItemsBySlug[slug] ?? {};
      return Object.entries(qtyMap)
        .map(([itemId, raw]) => ({ itemId, quantity: parsePositiveQuantity(raw) }))
        .filter(
          (l) =>
            l.itemId &&
            l.quantity > 0 &&
            (customDefs[l.itemId] || !l.itemId.startsWith('est-custom:'))
        );
    },
    [qtyBySlug, customItemsBySlug]
  );

  /** Есть ли отличия от состояния на момент открытия правки («Сохранить» без правок неактивна). */
  const isDirty = useMemo(() => {
    if (editBaselineKey === null) return false;
    const parsedMarkup = parseOptionalPercentInput(markupRaw);
    return (
      quickEstimateFormStateKey({
        title: titleDraft,
        markup: parsedMarkup,
        room: roomDraft,
        slugs: selectedSlugs,
        linesBySlug: Object.fromEntries(selectedSlugs.map((s) => [s, buildCategoryLines(s)])),
        customItemsBySlug,
        noMarkupBySlug: customNoMarkupBySlug,
      }) !== editBaselineKey
    );
  }, [
    editBaselineKey,
    markupRaw,
    titleDraft,
    roomDraft,
    selectedSlugs,
    buildCategoryLines,
    customItemsBySlug,
    customNoMarkupBySlug,
  ]);

  /** Итоги по каждой выбранной категории — для заголовков секций (в т.ч. свёрнутых). */
  const previewTotalsBySlug = useMemo(() => {
    const map: Record<string, QuickEstimateCategoryPreview> = {};
    for (const slug of selectedSlugs) {
      map[slug] = computeQuickEstimateCategoryPreview({
        qtyMap: qtyBySlug[slug] ?? {},
        customDefs: customItemsBySlug[slug] ?? {},
        customNoMarkup: Boolean(customNoMarkupBySlug[slug]),
        items: detailBySlug[slug]?.items ?? [],
      });
    }
    return map;
  }, [selectedSlugs, qtyBySlug, customItemsBySlug, customNoMarkupBySlug, detailBySlug]);

  /**
   * Предварительный итог по ценам каталога и кастомным позициям (снимок на сохранении —
   * с сервера): `total` — без наценки; `markupBase` — часть, к которой применяется наценка
   * (доп. работы категорий с галочкой «наценка не применяется» наценкой не облагаются).
   */
  const previewTotals = useMemo(() => {
    let total = 0;
    let markupBase = 0;
    let unknownPrice = false;
    for (const slug of selectedSlugs) {
      const preview = previewTotalsBySlug[slug];
      if (!preview) continue;
      total += preview.total;
      markupBase += preview.markupBase;
      if (preview.hasUnknownPrice) unknownPrice = true;
    }
    return unknownPrice ? null : { total, markupBase };
  }, [selectedSlugs, previewTotalsBySlug]);

  const previewTotal = previewTotals?.total ?? null;

  /**
   * Адрес объекта расчёта. Для Д/с объект фиксирован сметой договора — адрес = заголовок
   * объекта (для «Вне объекта» — пусто); для сметы/счёт-заказа — заголовок выбранного
   * объекта вкладки, иначе адрес из «Данных».
   */
  const objectAddress = useMemo(
    () =>
      targetKind === 'addendum'
        ? resolveAddendumQuickEstimateObjectAddress({
            addendumObjectKey: contractEstimateObjectKey,
            estimateGroups,
          })
        : resolveQuickEstimateObjectAddress({
            contractEstimateObjectKey,
            estimateGroups,
            packageObjectAddress: form.object?.objectAddress ?? '',
          }),
    [targetKind, contractEstimateObjectKey, estimateGroups, form.object?.objectAddress]
  );

  /** Адрес не обязателен только для Д/с «Вне объекта»: его расчёты, как и расчёты договора, без адреса. */
  const addressRequired =
    targetKind !== 'addendum' || contractEstimateObjectKey !== '__ungrouped__';

  /**
   * Наценка расчёта, %, для итога «с наценкой» в модалке: поле «Наценка, %», иначе —
   * наценка объекта (при правке группа расчёта, при создании — группа по адресу объекта).
   */
  const previewMarkup = useMemo(() => {
    const own = parseOptionalPercentInput(markupRaw);
    if (own !== undefined) {
      return { percent: clampEstimateAdditionalMarkupPercent(own), fromObject: false };
    }
    const groupId = editingPresetId
      ? estimatePresets.find((p) => p.id === editingPresetId)?.groupId
      : quickEstimateResultingGroupKey({ objectAddress, estimateGroups });
    const percent =
      !groupId || groupId === '__new_group__' || groupId === '__ungrouped__'
        ? 0
        : getGroupEstimateAdditionalMarkupPercent(groupId, estimateGroups);
    return { percent, fromObject: true };
  }, [markupRaw, editingPresetId, estimatePresets, estimateGroups, objectAddress]);

  /** Итог «с наценкой» — как в смете: наценка не касается позиций «без наценки». */
  const previewTotalWithMarkup = useMemo(() => {
    if (previewTotals === null) return null;
    const factor = 1 + previewMarkup.percent / 100;
    if (factor <= 1) return previewTotals.total;
    const noMarkupTotal = previewTotals.total - previewTotals.markupBase;
    return Math.round((previewTotals.markupBase * factor + noMarkupTotal) * 100) / 100;
  }, [previewTotals, previewMarkup]);

  const customerName = useMemo(
    () => buildPackageCustomerTemplateFields(form.customer).displayName,
    [form.customer]
  );

  const save = useCallback(async () => {
    if (saving) return;
    setError(null);

    const existing = editingPresetId
      ? estimatePresets.find((it) => it.id === editingPresetId)
      : undefined;
    if (editingPresetId && !existing) {
      setError('Расчёт не найден — обновите страницу и попробуйте ещё раз.');
      return;
    }

    const baselineRoom = editBaselineRoomRef.current;
    const categoryInputs: QuickEstimateCategoryInput[] = selectedSlugs.map((slug) => ({
      slug,
      name: categories.find((c) => c.slug === slug)?.name ?? slug,
      calcName: resolveQuickEstimateCalcName({
        roomDraft,
        baselineRoom,
        currentName: calcNameBySlug[slug],
      }),
      lines: buildCategoryLines(slug),
      customItems: customItemsBySlug[slug] ?? {},
      customItemsNoMarkup: customNoMarkupBySlug[slug] ?? false,
    }));
    /**
     * Объект Д/с фиксирован сметой договора: новый расчёт должен попасть в тот же объект,
     * иначе прикрепление молча его отбросит. Адрес для него выводится из объекта вкладки
     * и в модалке не редактируется — проверяем до полей, с понятной причиной.
     */
    if (!existing && targetKind === 'addendum') {
      const resultingKey = quickEstimateResultingGroupKey({ objectAddress, estimateGroups });
      if (resultingKey !== contractEstimateObjectKey) {
        setError(
          'Не удалось определить объект создаваемого расчёта: объект Д/с задаётся сметой (счёт-заказом) договора. Обновите страницу; если ошибка повторится — создайте расчёт в разделе «Расчёты» с адресом объекта договора.'
        );
        return;
      }
    }

    const validation = validateQuickEstimateInput({
      title: titleDraft,
      customerBlockFilled: packageCustomerBlockHasContent(form.customer),
      objectAddress,
      categories: categoryInputs,
      isEditingExisting: Boolean(existing),
      addressRequired,
    });
    if (validation) {
      setError(validation.message);
      return;
    }

    /**
     * Объект вкладки «Смета»/«Счёт-заказ» зафиксирован прикреплёнными расчётами, а новый
     * расчёт по своему адресу попадёт в другой объект — прикрепление молча отбросит его.
     * Блокируем заранее.
     */
    if (
      !existing &&
      targetKind === 'package' &&
      (form.estimate.selectedPresetIds?.length ?? 0) > 0 &&
      contractEstimateObjectKey
    ) {
      const resultingKey = quickEstimateResultingGroupKey({ objectAddress, estimateGroups });
      if (resultingKey !== contractEstimateObjectKey) {
        setError(
          'Адрес создаваемого расчёта относится к другому объекту, а объект сметы/счёт-заказа уже зафиксирован. Создайте расчёт того же объекта (адрес — как у прикреплённых) в разделе «Расчёты».'
        );
        return;
      }
    }

    setSaving(true);
    try {
      const parsedMarkup = parseOptionalPercentInput(markupRaw);
      const preset = await buildQuickEstimatePreset({
        title: titleDraft,
        crmCustomerId: linkedCrmCustomerId ?? '',
        customerName,
        objectAddress,
        direction: packageKind,
        // Малые направления (Окна/Двери/Потолки/Жалюзи/Мебель): расчёт живёт только
        // в этом договоре и не попадает в раздел «Расчёты».
        embeddedInPackage: packageKindCreatesEmbeddedEstimates(packageKind),
        actorUserId: user?.id ?? null,
        ...(parsedMarkup !== undefined
          ? { additionalMarkupPercent: clampEstimateAdditionalMarkupPercent(parsedMarkup) }
          : {}),
        categories: categoryInputs,
        ...(existing ? { existing } : {}),
      });
      const nextItems = existing
        ? estimatePresets.map((it) => (it.id === existing.id ? preset : it))
        : [preset, ...estimatePresets].slice(0, 200);
      const synced = await persistEstimateWorkspacePresets(nextItems, estimateGroups);
      setEstimatePresets(synced.items);
      setEstimateGroups(synced.groups);
      if (existing) {
        presetUpdated(preset.id, synced.items, synced.groups);
      } else {
        attachCreatedPreset(preset.id, synced.items, synced.groups, createAddendumMode);
      }
      setIsOpen(false);
      resetForm();
    } catch (e) {
      setError(
        e instanceof Error
          ? e.message
          : existing
            ? 'Не удалось сохранить расчёт. Попробуйте ещё раз.'
            : 'Не удалось создать расчёт. Попробуйте ещё раз.'
      );
    } finally {
      setSaving(false);
    }
  }, [
    saving,
    editingPresetId,
    estimatePresets,
    selectedSlugs,
    categories,
    calcNameBySlug,
    roomDraft,
    buildCategoryLines,
    customItemsBySlug,
    customNoMarkupBySlug,
    titleDraft,
    linkedCrmCustomerId,
    form.customer,
    customerName,
    objectAddress,
    addressRequired,
    targetKind,
    form.estimate.selectedPresetIds,
    contractEstimateObjectKey,
    estimateGroups,
    markupRaw,
    packageKind,
    user?.id,
    setEstimatePresets,
    setEstimateGroups,
    attachCreatedPreset,
    createAddendumMode,
    presetUpdated,
    resetForm,
  ]);

  /**
   * Кнопка «+ Создать расчёт» недоступна: вкладка только для просмотра, у Д/с не определён
   * объект (задаётся сметой договора) или пуст блок «Заказчик» на вкладке «Данные». Карточка
   * CRM в «Поиске заказчика в базе» не обязательна: заказчик может быть заполнен и без неё
   * (например, договор из анкеты).
   */
  const createBlockedReason = targetLocked
    ? targetKind === 'addendum'
      ? 'Д/с подписано или оплачено: расчёты этого Д/с не меняются.'
      : 'Договор подписан: вкладка только для просмотра.'
    : targetKind === 'addendum' && !contractEstimateObjectKey.trim()
      ? `Сначала определите объект договора: выберите объект и прикрепите расчёты на вкладке «${
          isProductDirectionPackageKind(packageKind) ? 'Счёт-заказ' : 'Смета'
        }» — объект доп. соглашения задаётся сметой договора.`
      : !packageCustomerBlockHasContent(form.customer)
        ? 'Сначала укажите заказчика в блоке «Заказчик» на вкладке «Данные».'
        : null;

  return {
    isOpen,
    open,
    openEdit,
    editBlockReason,
    isEditing: editingPresetId != null,
    /** Правка: есть изменения относительно открытого расчёта. */
    isDirty,
    close,
    titleDraft,
    setTitleDraft,
    roomDraft,
    setRoomDraft,
    categories,
    categoriesLoading: catalog.isLoading,
    selectedSlugs,
    toggleCategory,
    moveCategory,
    detailBySlug,
    qtyBySlug,
    setQuantity,
    customItemsBySlug,
    customDraftBySlug,
    setCustomDraftField,
    addCustomItem,
    removeCustomItem,
    customErrorBySlug,
    customNoMarkupBySlug,
    toggleCustomNoMarkup,
    markupRaw,
    setMarkupRaw,
    objectAddress,
    customerName,
    previewTotal,
    /** Итоги по категориям: количество позиций и сумма (для заголовков секций). */
    previewTotalsBySlug,
    /** Итог «с наценкой» и активная наценка, % (`fromObject` — наценка объекта, не поля). */
    previewTotalWithMarkup,
    previewMarkupPercent: previewMarkup.percent,
    previewMarkupFromObject: previewMarkup.fromObject,
    error,
    saving,
    save,
    createBlockedReason,
  };
}

export type PackageEstimateCreateModalModel = ReturnType<typeof usePackageEstimateCreateModal>;
