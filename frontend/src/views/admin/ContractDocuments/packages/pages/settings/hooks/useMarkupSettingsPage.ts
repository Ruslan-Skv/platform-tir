'use client';

import { useCallback, useEffect, useState } from 'react';

import { useAdminResourcePermission } from '@/features/admin/contexts/AdminAccessibleResourcesContext';
import {
  type ContractCalcSettingsHistoryItem,
  deleteContractDocumentCalcSettingsPeriod,
} from '@/shared/api/admin-contract-document-packages';

import type { CalcSettingsHistoryGroup } from '../calcHistory/CalcSettingsHistoryList';
import { type ApplyFromMode, resolveApplyFromDate } from '../calcHistory/applyFromDate';
import {
  calcSettingsHistoryRows,
  formatCalcSettingsFromLabel,
} from '../calcHistory/calcSettingsHistory';
import {
  MARKUP_KIND_CONFIG,
  MARKUP_SETTINGS_KINDS,
  type MarkupKindSettingsSnapshot,
  type MarkupSettingsKind,
} from '../markupSettingsConstants';
import {
  formatCornerPriceInput,
  formatMarkupPercentInput,
  parseCornerPriceInput,
  parseMarkupPercentInput,
} from '../markupSettingsUtils';

export type MarkupSettingsPageMessage = { type: 'success' | 'error'; text: string };

export type MarkupRow = {
  kind: MarkupSettingsKind;
  title: string;
  inputId: string;
  /** Поле «Налог, %» (только «Ремонт»). */
  taxInputId: string | null;
  /** Поле «Углы, ₽» (только «Натяжные потолки»). */
  cornerPriceInputId: string | null;
  markupInput: string;
  taxInput: string | null;
  cornerPriceInput: string | null;
  /** Значения, уже сохранённые на сервере (для отбора изменённых строк). */
  savedMarkupPercent: number;
  savedTaxPercent: number;
  savedCornerPrice: number | null;
  updatedAt: string | null;
  /** История значений направления — от новых к старым. */
  history: ContractCalcSettingsHistoryItem[];
};

/** Строка из снимка настроек; null — настроек ещё нет, показываем значения по умолчанию. */
function buildRow(
  kind: MarkupSettingsKind,
  snapshot: MarkupKindSettingsSnapshot | null
): MarkupRow {
  const config = MARKUP_KIND_CONFIG[kind];
  const markupPercent = snapshot?.markupPercent ?? config.fallbackPercent ?? 0;
  const taxPercent = snapshot?.taxPercent ?? 0;
  const cornerPrice = config.cornerPriceInputId ? (snapshot?.cornerPrice ?? null) : null;
  return {
    kind,
    title: config.title,
    inputId: config.inputId,
    taxInputId: config.taxInputId ?? null,
    cornerPriceInputId: config.cornerPriceInputId ?? null,
    markupInput: formatMarkupPercentInput(markupPercent),
    taxInput: config.taxInputId ? formatMarkupPercentInput(taxPercent) : null,
    cornerPriceInput: config.cornerPriceInputId ? formatCornerPriceInput(cornerPrice) : null,
    savedMarkupPercent: markupPercent,
    savedTaxPercent: taxPercent,
    savedCornerPrice: cornerPrice,
    updatedAt: snapshot?.updatedAt ?? null,
    history: snapshot?.history ?? [],
  };
}

function describeSavedRow(row: MarkupRow, res: MarkupKindSettingsSnapshot): string {
  if (row.taxInputId !== null) {
    return `${row.title} — наценка ${res.markupPercent ?? 0} %, налог ${res.taxPercent ?? 0} %`;
  }
  if (row.cornerPriceInputId !== null) {
    const corners = res.cornerPrice != null ? `углы ${res.cornerPrice} ₽` : 'углы не добавляются';
    return `${row.title} — наценка ${res.markupPercent ?? 0} %, ${corners}`;
  }
  return `${row.title} — наценка ${res.markupPercent ?? 0} %`;
}

type PersistResult = { res: MarkupKindSettingsSnapshot } | { error: string };

export function useMarkupSettingsPage() {
  // Ресурсная пермиссия: хук используется и в модалке «Настройки договоров»
  // (pathname там — страница договора, секционная пермиссия неприменима).
  const { canEdit: isSuperAdmin } = useAdminResourcePermission('admin.contract-documents.markups');
  const [message, setMessage] = useState<MarkupSettingsPageMessage | null>(null);
  const [rows, setRows] = useState<MarkupRow[]>(() =>
    MARKUP_SETTINGS_KINDS.map((kind) => buildRow(kind, null))
  );
  const [loading, setLoading] = useState(true);
  const [savingKind, setSavingKind] = useState<MarkupSettingsKind | null>(null);
  /** С какого момента действуют сохраняемые значения: сейчас или с выбранной даты. */
  const [applyMode, setApplyMode] = useState<ApplyFromMode>('now');
  const [applyFromDateInput, setApplyFromDateInput] = useState('');
  const [deletingPeriodId, setDeletingPeriodId] = useState<string | null>(null);

  const load = useCallback(async () => {
    setLoading(true);
    setMessage(null);
    try {
      /** Падение одного направления не должно ломать всю страницу. */
      const settled = await Promise.all(
        MARKUP_SETTINGS_KINDS.map(async (kind) => {
          try {
            return {
              kind,
              failed: false,
              row: buildRow(kind, await MARKUP_KIND_CONFIG[kind].load()),
            };
          } catch {
            return { kind, failed: true, row: buildRow(kind, null) };
          }
        })
      );
      setRows(settled.map((item) => item.row));
      const failedTitles = settled
        .filter((item) => item.failed)
        .map((item) => MARKUP_KIND_CONFIG[item.kind].title);
      if (failedTitles.length > 0) {
        setMessage({
          type: 'error',
          text: `Не удалось загрузить настройки: ${failedTitles.join(', ')} — показаны значения по умолчанию.`,
        });
      }
    } catch (e) {
      setMessage({
        type: 'error',
        text: e instanceof Error ? e.message : 'Не удалось загрузить настройки',
      });
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const setMarkupInput = useCallback((kind: MarkupSettingsKind, raw: string) => {
    setRows((prev) => prev.map((row) => (row.kind === kind ? { ...row, markupInput: raw } : row)));
  }, []);

  const setTaxInput = useCallback((kind: MarkupSettingsKind, raw: string) => {
    setRows((prev) =>
      prev.map((row) =>
        row.kind === kind && row.taxInput !== null ? { ...row, taxInput: raw } : row
      )
    );
  }, []);

  const setCornerPriceInput = useCallback((kind: MarkupSettingsKind, raw: string) => {
    setRows((prev) =>
      prev.map((row) =>
        row.kind === kind && row.cornerPriceInputId !== null
          ? { ...row, cornerPriceInput: raw }
          : row
      )
    );
  }, []);

  /** Сохраняет направление «с момента» без сообщений; ошибка — с текстом (валидация или запрос). */
  const persistKind = useCallback(
    async (kind: MarkupSettingsKind, applyFromDate?: string): Promise<PersistResult> => {
      if (!isSuperAdmin) return { error: 'Изменять настройки может только суперадмин.' };
      const row = rows.find((r) => r.kind === kind);
      if (!row) return { error: 'Направление не найдено.' };
      const parsed = parseMarkupPercentInput(row.markupInput);
      if (parsed === null) return { error: 'Наценка — целое число от 0 до 100 %.' };
      const parsedTax = row.taxInput !== null ? parseMarkupPercentInput(row.taxInput) : null;
      if (row.taxInput !== null && parsedTax === null) {
        return { error: 'Налог — целое число от 0 до 100 %.' };
      }
      const parsedCornerPrice =
        row.cornerPriceInput !== null ? parseCornerPriceInput(row.cornerPriceInput) : null;
      if (parsedCornerPrice === 'invalid') {
        return { error: 'Цена угла — целое число рублей (или пусто).' };
      }
      setSavingKind(kind);
      try {
        // Ответ — действующие сейчас значения и история: при сохранении с будущей даты
        // действующие значения не меняются, а будущее появляется в истории.
        const res = await MARKUP_KIND_CONFIG[kind].save({
          markupPercent: parsed,
          taxPercent: parsedTax,
          cornerPrice: parsedCornerPrice,
          ...(applyFromDate ? { applyFromDate } : {}),
        });
        setRows((prev) =>
          prev.map((r) =>
            r.kind === kind
              ? {
                  ...r,
                  markupInput: formatMarkupPercentInput(res.markupPercent ?? 0),
                  taxInput:
                    r.taxInput !== null ? formatMarkupPercentInput(res.taxPercent ?? 0) : null,
                  cornerPriceInput:
                    r.cornerPriceInputId !== null
                      ? formatCornerPriceInput(res.cornerPrice ?? null)
                      : null,
                  savedMarkupPercent: res.markupPercent ?? 0,
                  savedTaxPercent: res.taxPercent ?? 0,
                  savedCornerPrice: res.cornerPrice ?? null,
                  updatedAt: res.updatedAt,
                  history: res.history ?? [],
                }
              : r
          )
        );
        return { res };
      } catch (e) {
        return {
          error: e instanceof Error ? e.message : 'Не удалось сохранить настройку',
        };
      } finally {
        setSavingKind(null);
      }
    },
    [isSuperAdmin, rows]
  );

  /** Сохраняет только изменённые направления с выбранного момента и показывает один итог. */
  const saveAllMarkups = useCallback(async (): Promise<void> => {
    if (!isSuperAdmin) return;
    const applyFrom = resolveApplyFromDate(applyMode, applyFromDateInput);
    if (!applyFrom.ok) {
      setMessage({ type: 'error', text: applyFrom.error });
      return;
    }
    const invalid = rows.find((row) => {
      const markupInvalid = parseMarkupPercentInput(row.markupInput) === null;
      const taxInvalid = row.taxInput !== null && parseMarkupPercentInput(row.taxInput) === null;
      const cornerPriceInvalid =
        row.cornerPriceInput !== null && parseCornerPriceInput(row.cornerPriceInput) === 'invalid';
      return markupInvalid || taxInvalid || cornerPriceInvalid;
    });
    if (invalid) {
      setMessage({
        type: 'error',
        text: `Проверьте «${invalid.title}»: наценка и налог — целое число от 0 до 100 %, углы — целое число рублей (или пусто).`,
      });
      return;
    }
    const dirty = rows.filter((row) => {
      const markup = parseMarkupPercentInput(row.markupInput) ?? 0;
      const tax = row.taxInput !== null ? (parseMarkupPercentInput(row.taxInput) ?? 0) : null;
      const cornerPrice =
        row.cornerPriceInput !== null ? parseCornerPriceInput(row.cornerPriceInput) : null;
      const cornerDirty =
        row.cornerPriceInput !== null &&
        (cornerPrice === 'invalid' || cornerPrice !== row.savedCornerPrice);
      return (
        markup !== row.savedMarkupPercent ||
        (tax !== null && tax !== row.savedTaxPercent) ||
        cornerDirty
      );
    });
    if (dirty.length === 0) {
      setMessage({ type: 'success', text: 'Нет изменений для сохранения.' });
      return;
    }
    const savedParts: string[] = [];
    const failedTitles: string[] = [];
    let firstError: string | null = null;
    for (const row of dirty) {
      const result = await persistKind(row.kind, applyFrom.applyFromDate);
      if ('res' in result) {
        savedParts.push(describeSavedRow(row, result.res));
      } else {
        failedTitles.push(row.title);
        firstError ??= result.error;
      }
    }
    if (failedTitles.length > 0) {
      setMessage({
        type: 'error',
        text: `${savedParts.length > 0 ? `Сохранено: ${savedParts.join('; ')}. ` : ''}Не удалось сохранить: ${failedTitles.join(', ')}.${firstError ? ` ${firstError}` : ''}`,
      });
      return;
    }
    // При сохранении с будущей даты в ответе действующие значения — описываем введённые.
    const savedDescriptions = dirty.map((row) => {
      const cornerPrice =
        row.cornerPriceInput !== null ? parseCornerPriceInput(row.cornerPriceInput) : null;
      return describeSavedRow(row, {
        markupPercent: parseMarkupPercentInput(row.markupInput),
        taxPercent: row.taxInput !== null ? parseMarkupPercentInput(row.taxInput) : null,
        cornerPrice: cornerPrice === 'invalid' ? null : cornerPrice,
        updatedAt: null,
        history: [],
      });
    });
    const prefix = applyFrom.applyFromDate
      ? `Изменения начнут действовать ${formatCalcSettingsFromLabel(applyFrom.applyFromDate)}`
      : 'Сохранено';
    setMessage({ type: 'success', text: `${prefix}: ${savedDescriptions.join('; ')}.` });
    // Каждое следующее сохранение — снова явный выбор момента.
    setApplyMode('now');
    setApplyFromDateInput('');
  }, [applyFromDateInput, applyMode, isSuperAdmin, rows, persistKind]);

  /** Отменяет ещё не начавшийся период: договоры, подписанные раньше, при этом не меняются. */
  const deleteFuturePeriod = useCallback(
    async (periodId: string): Promise<void> => {
      if (!isSuperAdmin) return;
      setDeletingPeriodId(periodId);
      try {
        await deleteContractDocumentCalcSettingsPeriod(periodId);
        await load();
        setMessage({ type: 'success', text: 'Запланированные изменения отменены.' });
      } catch (e) {
        setMessage({
          type: 'error',
          text: e instanceof Error ? e.message : 'Не удалось отменить запланированные изменения',
        });
      } finally {
        setDeletingPeriodId(null);
      }
    },
    [isSuperAdmin, load]
  );

  /** «История изменений» по направлениям — только моменты, когда значения менялись. */
  const historyGroups: CalcSettingsHistoryGroup[] = rows.map((row) => ({
    title: row.title,
    rows: calcSettingsHistoryRows(row.history, MARKUP_KIND_CONFIG[row.kind].describeHistoryItem),
  }));

  /** Сохранение «с момента сохранения» заменяет всё запланированное. */
  const replacesScheduled =
    applyMode === 'now' && rows.some((row) => row.history.some((item) => item.status === 'FUTURE'));

  const busy = loading || savingKind !== null;

  return {
    applyFromDateInput,
    applyMode,
    busy,
    deletingPeriodId,
    deleteFuturePeriod,
    historyGroups,
    isSuperAdmin,
    loading,
    message,
    refresh: load,
    replacesScheduled,
    rows,
    saveAllMarkups,
    savingKind,
    setApplyFromDateInput,
    setApplyMode,
    setMarkupInput,
    setTaxInput,
    setCornerPriceInput,
    setMessage,
  };
}

export type MarkupSettingsPageModel = ReturnType<typeof useMarkupSettingsPage>;
