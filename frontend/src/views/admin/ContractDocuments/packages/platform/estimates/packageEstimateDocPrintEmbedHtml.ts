import type {
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';

import { formatMoneyWholeGrouped } from '../form/moneyWhole';
import {
  applyPackageContractDiscountToAmount,
  formatDiscountPercentShort,
  parsePackageContractDiscountPercent,
} from '../form/packageContractDiscount';
import {
  type EstimateSnapshot,
  type EstimateSnapshotRoom,
  getSnapshotForEstimateAttach,
} from './applyEstimatePresetIds';
import { parseDraftRooms } from './contractDocumentsEstimateSnapshot';
import {
  type EstimateDocPrintExecutorPartyLabel,
  buildEstimateDocPrintFooterHtml,
} from './estimateDocPrintSignatures';
import {
  type EstimatePreviewGroupMode,
  type EstimateRoomSection,
  buildEstimateRoomSections,
} from './estimatePreviewGrouping';

export type EstimateEmbedSection = {
  categoryName: string;
  rooms: EstimateSnapshotRoom[];
};

type DraftMultiCategoryMeta = {
  categories?: Array<{ slug: string; name: string; roomCount: number; total: number }>;
  slugs?: string[];
};

function normalizeUniqueSlugs(slugs: string[] | undefined): string[] {
  if (!Array.isArray(slugs)) return [];
  const seen = new Set<string>();
  const out: string[] = [];
  for (const s of slugs) {
    const t = typeof s === 'string' ? s.trim() : '';
    if (!t || seen.has(t)) continue;
    seen.add(t);
    out.push(t);
  }
  return out;
}

function resolvePresetMultiSlugOrder(
  preset: ContractEstimatePreset,
  meta: DraftMultiCategoryMeta | null
): string[] {
  const fromPreset = normalizeUniqueSlugs(preset.multiCategorySlugs);
  if (fromPreset.length > 1) return fromPreset;
  const fromMeta = normalizeUniqueSlugs(meta?.slugs);
  if (fromMeta.length > 1) return fromMeta;
  return [];
}

/** Диапазон помещений одной категории комплексного расчёта в исходном (нефильтрованном) снимке. */
type EmbedCategoryRange = { categoryName: string; from: number; count: number };

/**
 * Раскладка помещений снимка по категориям комплексного расчёта.
 * Диапазоны считаются по исходному снимку: у помещений, прошедших фильтр границ работ
 * (`estimateWorkScopeKeys`), есть `sourceRoomIndex`, поэтому они попадают в свою категорию
 * по исходному индексу. Позиционная нарезка после фильтра смешивала бы категории
 * (все оставшиеся помещения доставались бы первой категории).
 */
function sectionsFromCategoryRanges(
  rooms: EstimateSnapshotRoom[],
  ranges: EmbedCategoryRange[],
  fallbackCategoryName: string
): EstimateEmbedSection[] {
  const buckets = ranges.map((range) => ({
    categoryName: range.categoryName,
    from: range.from,
    to: range.from + range.count,
    rooms: [] as EstimateSnapshotRoom[],
  }));
  const tailRooms: EstimateSnapshotRoom[] = [];
  rooms.forEach((room, position) => {
    const sourceIndex = typeof room.sourceRoomIndex === 'number' ? room.sourceRoomIndex : position;
    const bucket = buckets.find((b) => sourceIndex >= b.from && sourceIndex < b.to);
    if (bucket) bucket.rooms.push(room);
    else tailRooms.push(room);
  });
  const sections: EstimateEmbedSection[] = buckets
    .filter((b) => b.rooms.length > 0)
    .map((b) => ({ categoryName: b.categoryName, rooms: [...b.rooms] }));
  if (tailRooms.length > 0) {
    sections.push({ categoryName: fallbackCategoryName, rooms: [...tailRooms] });
  }
  return sections;
}

/**
 * Помещения объединённого снимка режутся по категориям комплексного расчёта (как при сохранении):
 * сначала `__adminMultiCategory.categories`, иначе порядок slug'ов и число помещений из черновиков по категориям.
 */
function buildEmbedSectionsForMergedPreset(
  preset: ContractEstimatePreset,
  snapshot: EstimateSnapshot
): EstimateEmbedSection[] {
  if (!snapshot.rooms.length) return [];
  const meta = parseDraftMultiCategoryMeta(preset.calculatorDraft);
  const categories = meta?.categories ?? [];
  const fallbackName = preset.categoryName.trim() || '—';

  if (categories.length > 1) {
    let cursor = 0;
    const ranges = categories.map((cat) => {
      const count = Math.max(0, Number(cat.roomCount) || 0);
      const slug = (cat.slug || '').trim();
      const categoryName = (cat.name || '').trim() || slug.replace(/-/g, ' ') || '—';
      const range = { categoryName, from: cursor, count };
      cursor += count;
      return range;
    });
    return sectionsFromCategoryRanges(snapshot.rooms, ranges, fallbackName);
  }

  const slugOrder = resolvePresetMultiSlugOrder(preset, meta);
  const byCat = preset.calculatorDraftByCategory as Record<string, string> | undefined;
  if (slugOrder.length > 1 && byCat && typeof byCat === 'object') {
    let cursor = 0;
    const ranges: EmbedCategoryRange[] = [];
    for (const slug of slugOrder) {
      const draft = byCat[slug];
      if (!draft || !String(draft).trim()) {
        return [{ categoryName: fallbackName, rooms: [...snapshot.rooms] }];
      }
      const roomCount = parseDraftRooms(draft).length;
      if (roomCount <= 0) {
        return [{ categoryName: fallbackName, rooms: [...snapshot.rooms] }];
      }
      const catMeta = categories.find((c) => (c.slug || '').trim() === slug);
      const categoryName =
        (catMeta?.name && String(catMeta.name).trim()) || slug.replace(/-/g, ' ') || '—';
      ranges.push({ categoryName, from: cursor, count: roomCount });
      cursor += roomCount;
    }
    const sections = sectionsFromCategoryRanges(snapshot.rooms, ranges, fallbackName);
    if (sections.length > 0) return sections;
  }

  return [{ categoryName: fallbackName, rooms: [...snapshot.rooms] }];
}

function parseDraftMultiCategoryMeta(draftRaw: string): DraftMultiCategoryMeta | null {
  try {
    const parsed = JSON.parse(draftRaw) as Record<string, unknown>;
    const raw = parsed.__adminMultiCategory;
    if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
    return raw as DraftMultiCategoryMeta;
  } catch {
    return null;
  }
}

/** Как на вкладке «Смета»: группировка помещений по категориям выбранных расчётов (с учётом доп. наценки). */
export function buildEstimateSectionsFromPresetIds(
  presetIds: string[] | undefined | null,
  estimatePresets: ContractEstimatePreset[],
  estimateGroups: ContractEstimateGroup[] = []
): EstimateEmbedSection[] {
  const sectionMap = new Map<string, { categoryName: string; rooms: EstimateSnapshotRoom[] }>();
  for (const presetId of presetIds ?? []) {
    const preset = estimatePresets.find((row) => row.id === presetId);
    if (!preset) continue;
    const snapshot = getSnapshotForEstimateAttach(preset, estimateGroups);
    if (!snapshot?.rooms?.length) continue;
    for (const sec of buildEmbedSectionsForMergedPreset(preset, snapshot)) {
      const existing = sectionMap.get(sec.categoryName);
      if (existing) existing.rooms.push(...sec.rooms);
      else
        sectionMap.set(sec.categoryName, { categoryName: sec.categoryName, rooms: [...sec.rooms] });
    }
  }
  return [...sectionMap.values()];
}

/**
 * Строки, цены и суммы в печати — всегда из сохранённого снимка пакета: подписанный договор
 * не меняется вслед за правкой расчёта. Секции расчётов дают только разбивку по категориям
 * и подходят, если их структура (помещения и число позиций) совпадает со снимком; иначе —
 * пусто, и вызывающий код печатает один раздел из снимка.
 */
export function alignEstimateSectionsToSnapshot(
  sections: EstimateEmbedSection[],
  snapshot: Pick<EstimateSnapshot, 'rooms'>
): EstimateEmbedSection[] {
  const sectionRooms = sections.flatMap((section) => section.rooms);
  if (sectionRooms.length === 0 || sectionRooms.length !== snapshot.rooms.length) return [];
  const structureMatches = sectionRooms.every((room, index) => {
    const storedRoom = snapshot.rooms[index];
    return (
      storedRoom !== undefined &&
      room.name === storedRoom.name &&
      room.lines.length === storedRoom.lines.length
    );
  });
  if (!structureMatches) return [];
  let cursor = 0;
  return sections.map((section) => {
    const rooms = snapshot.rooms.slice(cursor, cursor + section.rooms.length);
    cursor += section.rooms.length;
    return { categoryName: section.categoryName, rooms };
  });
}

function escapeHtml(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** Суммы в смете — целыми рублями (без копеек). */
function formatMoney(value: number): string {
  return formatMoneyWholeGrouped(value);
}

/** Таблица позиций одного помещения (снимка категории) — общая для обоих вариантов отображения. */
function estimateRoomLinesTableHtml(room: EstimateSnapshotRoom): string {
  return `<table class="estimateA4Table">
      <thead>
        <tr>
          <th>№</th>
          <th>Наименование</th>
          <th>Ед.</th>
          <th>Кол-во</th>
          <th>Цена</th>
          <th>Сумма</th>
        </tr>
      </thead>
      <tbody>
        ${room.lines
          .map(
            (line, lineIndex) => `<tr>
          <td>${lineIndex + 1}</td>
          <td>${escapeHtml(line.name)}</td>
          <td>${escapeHtml(line.unit)}</td>
          <td>${line.quantity}</td>
          <td>${formatMoney(line.price)}</td>
          <td>${formatMoney(line.amount)}</td>
        </tr>`
          )
          .join('')}
      </tbody>
    </table>`;
}

/** Секция «категория → помещения» (первично по категориям). */
function estimateCategorySectionHtml(section: EstimateEmbedSection): string {
  return `<section class="estimateA4CategorySection">
  <p class="estimateA4Meta">Категория работ: <strong>${escapeHtml(section.categoryName)}</strong>;&nbsp;&nbsp;&nbsp;&nbsp;Помещений: ${section.rooms.length}</p>
  ${section.rooms
    .map(
      (room, roomIndex) => `<section class="estimateA4Room">
    <div class="estimateA4RoomHeader estimateA4SecondaryRoomHeader">
      <span>${roomIndex + 1}. ${escapeHtml(room.name)}</span>
      <strong>${formatMoney(room.total)} руб.</strong>
    </div>
    ${estimateRoomLinesTableHtml(room)}
  </section>`
    )
    .join('')}
</section>`;
}

/** Секция «помещение → категории» (первично по помещениям): внутри помещения — блоки категорий. */
function estimateRoomSectionHtml(roomSection: EstimateRoomSection): string {
  return `<section class="estimateA4CategorySection">
  <p class="estimateA4Meta">Помещение: <strong>${escapeHtml(roomSection.roomName)}</strong>;&nbsp;&nbsp;&nbsp;&nbsp;Категорий: ${roomSection.categories.length}</p>
  ${roomSection.categories
    .map(
      (block, blockIndex) => `<section class="estimateA4Room">
    <div class="estimateA4RoomHeader estimateA4SecondaryRoomHeader">
      <span>${blockIndex + 1}. ${escapeHtml(block.categoryName)}</span>
      <strong>${formatMoney(block.room.total)} руб.</strong>
    </div>
    ${estimateRoomLinesTableHtml(block.room)}
  </section>`
    )
    .join('')}
</section>`;
}

/**
 * Итоговая часть сметы: по помещениям (первично по помещениям) или по категориям.
 * `roomSections` пуст → считаем, что режим «по помещениям» неприменим (нет секций) → итоги по категориям.
 */
function estimateSummaryInnerHtml(
  sections: EstimateEmbedSection[],
  roomSections: EstimateRoomSection[]
): string {
  if (roomSections.length > 0) {
    return `<h5 class="estimateA4SummaryTitle">Итоги по помещениям</h5>
  <ul class="estimateA4SummaryList">
    ${roomSections
      .map(
        (roomSection) =>
          `<li><span>${escapeHtml(roomSection.roomName)}</span><strong>${formatMoney(roomSection.total)} руб.</strong></li>`
      )
      .join('')}
  </ul>`;
  }
  if (sections.length === 0) return '';
  return `<h5 class="estimateA4SummaryTitle">Итоги по категориям</h5>
  <ul class="estimateA4SummaryList">
    ${sections
      .map((section) => {
        const categoryTotal = section.rooms.reduce((sum, room) => sum + room.total, 0);
        return `<li><span>${escapeHtml(section.categoryName)}</span><strong>${formatMoney(categoryTotal)} руб.</strong></li>`;
      })
      .join('')}
  </ul>`;
}

export type { EstimateDocPrintExecutorPartyLabel };
export {
  buildEstimateDocPrintFooterHtml,
  buildProductPackageSignaturesFooterHtml,
} from './estimateDocPrintSignatures';

export type EstimateSheetPrintVariant = 'repair' | 'windows';

/** Итоги сметы в подвале: как на вкладке «Смета» договора. */
export function buildEstimateDiscountTotalsBlockHtml(options: {
  grossTotal: number;
  contractDiscountPercent?: string;
  /** Скидка в рублях (режим «руб.»): показываем сумму и производный %. */
  discountAmountRub?: number | null;
  /** Подпись строки скидки («по договору» / «по Д/с №…»). */
  discountLabel?: string;
  /** Подпись «Итого … (без скидки)» — для «Окна» это счёт-заказ. */
  grossLabel?: string;
  /** Подпись итога без скидки по договору. */
  finalLabel?: string;
}): string {
  const grossTotal = options.grossTotal;
  if (!Number.isFinite(grossTotal)) return '';
  const grossLabel = options.grossLabel ?? 'Итого по смете (без скидки):';
  const finalLabel = options.finalLabel ?? 'Итого по смете:';
  const discountPercent = parsePackageContractDiscountPercent(
    options.contractDiscountPercent ?? ''
  );
  if (discountPercent > 0 && grossTotal > 0) {
    const totalAfterDiscount = applyPackageContractDiscountToAmount(grossTotal, discountPercent);
    const amountRub =
      typeof options.discountAmountRub === 'number' && Number.isFinite(options.discountAmountRub)
        ? options.discountAmountRub
        : null;
    const discountLabel = escapeHtml(options.discountLabel ?? 'Скидка по договору');
    const discountText = amountRub
      ? `${discountLabel}: ${formatMoney(amountRub)} руб. (≈${formatDiscountPercentShort(
          discountPercent
        )}%)`
      : `${discountLabel}: ${formatDiscountPercentShort(discountPercent)}%`;
    return `<p class="estimateA4Total">${escapeHtml(grossLabel)} <strong>${formatMoney(grossTotal)} руб.</strong></p>
<p class="estimateA4DiscountMeta">${discountText}</p>
<p class="estimateA4Total">Итого со скидкой: <strong>${formatMoney(totalAfterDiscount)} руб.</strong></p>`;
  }
  return `<p class="estimateA4Total">${escapeHtml(finalLabel)} <strong>${formatMoney(grossTotal)} руб.</strong></p>`;
}

/**
 * HTML-блок сметы для вставки в `.docPrint` (Д/с и т.п.): как на вкладке «Смета» —
 * таблицы помещений, итоги, итого, подписи, примечание, подписи.
 * `groupMode: 'byRooms'` (первично по помещениям): помещения сверху, внутри — блоки по категориям,
 * итоги — по помещениям.
 *
 * Договорная скидка: цены и суммы **по строкам** всегда без скидки (как в расчёте).
 * При переданном `contractDiscountPercent` скидка отражается **только** в подвальном `discountBlock`
 * (итоги). Дисконт по позициям — только в заказ-наряде (`buildWorkOrderRoomsHtmlFromSnapshot`).
 */
export function buildEstimateDocPrintEmbedHtml(options: {
  sections: EstimateEmbedSection[];
  snapshot: EstimateSnapshot | null;
  directorName: string;
  customerFullName: string;
  includeFooter?: boolean;
  /** Итого по смете / скидка / итого со скидкой в конце блока. */
  includeTotals?: boolean;
  /** Скидка по договору, % — блок в подвале сметы. */
  contractDiscountPercent?: string;
  /** Скидка в рублях (режим «руб.») — показывается вместе с производным %. */
  discountAmountRub?: number | null;
  /** Подпись строки скидки («по договору» / «по Д/с №…»). */
  discountLabel?: string;
  grossLabel?: string;
  finalLabel?: string;
  executorPartyLabel?: EstimateDocPrintExecutorPartyLabel;
  /** Вариант отображения: первично по помещениям или по категориям (по умолчанию). */
  groupMode?: EstimatePreviewGroupMode;
}): string {
  const {
    snapshot,
    directorName,
    customerFullName,
    includeFooter = true,
    includeTotals = true,
    contractDiscountPercent = '',
    grossLabel,
    finalLabel,
    executorPartyLabel = 'Подрядчик',
    groupMode = 'byCategories',
  } = options;
  if (!snapshot?.rooms?.length) return '';

  let sections = alignEstimateSectionsToSnapshot(options.sections, snapshot).filter(
    (s) => s.rooms.length > 0
  );
  if (sections.length === 0) {
    sections = [{ categoryName: '—', rooms: snapshot.rooms }];
  }

  const roomSections = groupMode === 'byRooms' ? buildEstimateRoomSections(sections) : [];
  const sectionsHtml =
    roomSections.length > 0
      ? roomSections.map(estimateRoomSectionHtml).join('')
      : sections.map(estimateCategorySectionHtml).join('');

  const summaryInner = estimateSummaryInnerHtml(sections, roomSections);

  const discountBlock = includeTotals
    ? buildEstimateDiscountTotalsBlockHtml({
        grossTotal: snapshot.total,
        contractDiscountPercent,
        discountAmountRub: options.discountAmountRub,
        discountLabel: options.discountLabel,
        grossLabel,
        finalLabel,
      })
    : '';

  const bodyHtml = `<div class="estimateA4DocPrintEmbed estimateRoomsEmbed">
${sectionsHtml}
<section class="estimateA4Summary">
${summaryInner}
</section>
${discountBlock}
</div>`;
  if (!includeFooter) return bodyHtml;
  return `${bodyHtml}
${buildEstimateDocPrintFooterHtml({ directorName, customerFullName, executorPartyLabel })}`;
}

/**
 * Полный лист сметы / счёт-заказа для печати (семантические классы как в `printDocument`).
 * Используется для пакета «Окна», чтобы вид совпадал со «Сметой работ» в «Ремонт».
 */
export function buildEstimateSheetPrintHtml(options: {
  variant: EstimateSheetPrintVariant;
  appendixNumber: number;
  contractNum: string;
  contractDate: string;
  sections: EstimateEmbedSection[];
  snapshot: EstimateSnapshot | null;
  directorName: string;
  customerFullName: string;
  contractDiscountPercent?: string;
  /** Скидка в рублях (режим «руб.») — показывается вместе с производным %. */
  discountAmountRub?: number | null;
  /** Класс корня `.docPrint` (например `windowsPackageUnifiedPrint`). */
  docPrintRootClass?: string;
  /** Вариант отображения: первично по помещениям или по категориям (по умолчанию). */
  groupMode?: EstimatePreviewGroupMode;
}): string {
  const snapshot = options.snapshot;
  if (!snapshot?.rooms?.length) {
    return `<div class="docPrint ${options.docPrintRootClass ?? ''}"><div class="estimateA4DocPrintEmbed estimateA4Sheet"><p class="estimateA4Empty">Расчёты не прикреплены.</p></div></div>`;
  }

  const isWindows = options.variant === 'windows';
  const title = isWindows ? 'Счёт-заказ на работы.' : 'Смета работ';
  const grossLabel = isWindows ? 'Итого по счёт-заказу (без скидки):' : undefined;
  const finalLabel = isWindows ? 'Итого по счёт-заказу:' : undefined;
  const appendixRef = `Приложение №${options.appendixNumber} к договору № ${escapeHtml(options.contractNum.trim() || '—')} от ${escapeHtml(options.contractDate.trim() || '—')}`;
  const rootClass = ['docPrint', options.docPrintRootClass].filter(Boolean).join(' ');

  const body = buildEstimateDocPrintEmbedHtml({
    sections: options.sections,
    snapshot,
    directorName: options.directorName,
    customerFullName: options.customerFullName,
    includeFooter: false,
    contractDiscountPercent: options.contractDiscountPercent,
    discountAmountRub: options.discountAmountRub,
    grossLabel,
    finalLabel,
    groupMode: options.groupMode,
  });
  const footer = buildEstimateDocPrintFooterHtml({
    directorName: options.directorName,
    customerFullName: options.customerFullName,
    executorPartyLabel: isWindows ? 'Исполнитель' : 'Подрядчик',
  });

  return `<div class="${rootClass}"><div class="estimateA4DocPrintEmbed estimateA4Sheet estimateRoomsEmbed">
<p class="estimateA4AppendixRef contractAppendixRef">${appendixRef}</p>
<h4 class="estimateA4Title">${escapeHtml(title)}</h4>
${body}
${footer}
</div></div>`;
}
