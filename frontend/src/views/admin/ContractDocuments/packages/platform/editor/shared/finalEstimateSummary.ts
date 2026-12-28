import { isEstimateCustomItemId } from '../../estimates/estimateCustomWorkItems';
import { formatMoneyRublesKopecksGrouped } from '../../form/moneyWhole';
import {
  packageContractDiscountMoneyFactor,
  parsePackageContractDiscountPercent,
  resolveAddendumSlotDiscount,
} from '../../form/packageContractDiscount';
import type { PackageFormData } from '../../form/packageForm';

/** Источник строки итоговой сметы: смета договора или Д/с №1…5. */
export type FinalEstimateRowSource = 'main' | 0 | 1 | 2 | 3 | 4;

export type FinalEstimateSummaryRow = {
  key: string;
  roomName: string;
  workName: string;
  unit: string;
  quantity: number;
  amount: number;
  includedQuantity: number;
  excludedQuantity: number;
  /**
   * Части строки по источникам (смета договора / Д/с) после вычета исключений —
   * у каждой части своя скидка (Д/с может замещать договорную).
   */
  sourceAmounts: Array<{ source: FinalEstimateRowSource; amount: number }>;
};

export type InstallerGradePercent = 0 | 5 | 10;

export function parseInstallerGradePercent(rawGrade: string): InstallerGradePercent {
  const match = rawGrade.match(/\d+/);
  const rank = match ? Number.parseInt(match[0] ?? '', 10) : NaN;
  if (!Number.isFinite(rank)) return 0;
  if (rank >= 6) return 10;
  if (rank >= 5) return 5;
  return 0;
}

export function formatInstallerGradeShort(rawGrade: string): string {
  const match = rawGrade.match(/\d+/);
  const rank = match ? Number.parseInt(match[0] ?? '', 10) : NaN;
  if (!Number.isFinite(rank)) return rawGrade.trim() || '—';
  return `${rank}р`;
}

export function formatInstallerNameShort(fullName: string): string {
  const parts = fullName
    .trim()
    .split(/\s+/)
    .filter((x) => x.length > 0);
  if (parts.length === 0) return '—';
  const surname = parts[0] ?? '';
  const initials = parts
    .slice(1, 3)
    .map((part) => `${part[0]?.toUpperCase() ?? ''}.`)
    .join('');
  return `${surname}${initials ? ` ${initials}` : ''}`;
}

export function formatMoneyRubShort(value: number): string {
  return formatMoneyRublesKopecksGrouped(value);
}

export function parsePercentForWorkOrder(raw: string): number {
  const normalized = raw.replace(/\s+/g, '').replace(',', '.');
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed)) return 0;
  if (parsed < 0) return 0;
  if (parsed > 100) return 100;
  return parsed;
}

export function normalizeWorkOrderGrade(v: unknown): InstallerGradePercent {
  return v === 5 || v === 10 ? v : 0;
}

/** Источники строк итоговой сметы в порядке вычета исключений: смета договора, затем Д/с №1…5. */
const FINAL_ESTIMATE_ROW_SOURCES: readonly FinalEstimateRowSource[] = ['main', 0, 1, 2, 3, 4];

/** Остаток суммы меньше этого — ноль (не держим строку ради погрешности вычитания). */
const AMOUNT_EPS = 1e-9;

/** Строка снимка расчёта; `itemId` приходит из расчёта, но в типе формы не объявлен. */
type EstimateSnapshotLineForSummary = NonNullable<
  PackageFormData['estimate']['snapshot']
>['rooms'][number]['lines'][number] & { itemId?: unknown };

/** Текст для сопоставления работ: без регистра, ё→е, с одинарными пробелами. */
function normalizeWorkText(value: unknown): string {
  return String(value ?? '')
    .trim()
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/\s+/g, ' ');
}

/** Id позиции каталога строки; null — работа добавлена вручную («Прочие работы»). */
function readCatalogItemId(raw: unknown): string | null {
  const id = typeof raw === 'string' ? raw.trim() : '';
  return id && !isEstimateCustomItemId(id) ? id : null;
}

/**
 * Итоговая смета: строки сметы договора + Д/с за вычетом непроводимых работ разделов Д/с.
 * Итог строк всегда равен тому, что заказчик платит по договору (смета + Д/с − непроводимые).
 */
export function buildFinalEstimateSummary(form: PackageFormData): {
  rows: FinalEstimateSummaryRow[];
  totalAmount: number;
} {
  /** Строка по точному ключу «помещение::работа::ед.» (смета договора + Д/с). */
  type Agg = {
    key: string;
    roomName: string;
    workName: string;
    unit: string;
    includedQuantity: number;
    includedAmount: number;
    /** Остаток после вычета исключений. */
    remainingQuantity: number;
    remainingAmount: number;
    /** Включённые суммы по источникам в фиксированном порядке: договор, затем Д/с №1… (остатки). */
    sourceAmounts: Array<{ source: FinalEstimateRowSource; amount: number }>;
    /** Признаки для сопоставления исключения, у которого нет строки с точным ключом. */
    normKey: string;
    normWork: string;
    normUnit: string;
    catalogItemId: string | null;
    /** Цена за единицу по первой строке с количеством; null — не определена. */
    unitPrice: number | null;
  };
  /** Непроводимая работа раздела Д/с. */
  type Exclusion = {
    key: string;
    normKey: string;
    normWork: string;
    normUnit: string;
    catalogItemId: string | null;
    quantity: number;
    amount: number;
    unitPrice: number | null;
  };

  const aggs: Agg[] = [];
  const aggByKey = new Map<string, Agg>();
  const exclusions: Exclusion[] = [];

  const unitPriceOf = (quantity: number, amount: number): number | null =>
    quantity > 0 && amount > 0 ? amount / quantity : null;
  const isSameMoney = (a: number, b: number) => Math.abs(a - b) <= 0.005;

  const addSnapshot = (
    snapshot: PackageFormData['estimate']['snapshot'] | null | undefined,
    kind: 'included' | 'excluded',
    source: FinalEstimateRowSource
  ) => {
    if (!snapshot?.rooms?.length) return;
    for (const room of snapshot.rooms) {
      const roomName = (room.name || '').trim() || 'Помещение';
      const normRoom = normalizeWorkText(roomName);
      for (const line of room.lines ?? []) {
        const workName = (line.name || '').trim();
        if (!workName) continue;
        const unit = (line.unit || '').trim();
        const key = `${roomName}::${workName}::${unit}`;
        const quantity = Number.isFinite(Number(line.quantity)) ? Number(line.quantity) : 0;
        const amount = Number.isFinite(Number(line.amount)) ? Number(line.amount) : 0;
        const normWork = normalizeWorkText(workName);
        const normUnit = normalizeWorkText(unit);
        const catalogItemId = readCatalogItemId((line as EstimateSnapshotLineForSummary).itemId);
        if (kind === 'excluded') {
          exclusions.push({
            key,
            normKey: `${normRoom}::${normWork}::${normUnit}`,
            normWork,
            normUnit,
            catalogItemId,
            quantity,
            amount,
            unitPrice: unitPriceOf(quantity, amount),
          });
          continue;
        }
        let agg = aggByKey.get(key);
        if (!agg) {
          agg = {
            key,
            roomName,
            workName,
            unit,
            includedQuantity: 0,
            includedAmount: 0,
            remainingQuantity: 0,
            remainingAmount: 0,
            sourceAmounts: [],
            normKey: `${normRoom}::${normWork}::${normUnit}`,
            normWork,
            normUnit,
            catalogItemId,
            unitPrice: null,
          };
          aggByKey.set(key, agg);
          aggs.push(agg);
        }
        agg.includedQuantity += quantity;
        agg.includedAmount += amount;
        agg.remainingQuantity += quantity;
        agg.remainingAmount += amount;
        const src = agg.sourceAmounts.find((x) => x.source === source);
        if (src) src.amount += amount;
        else agg.sourceAmounts.push({ source, amount });
        if (agg.catalogItemId === null) agg.catalogItemId = catalogItemId;
        if (agg.unitPrice === null) agg.unitPrice = unitPriceOf(quantity, amount);
      }
    }
  };

  addSnapshot(form.estimate.snapshot, 'included', 'main');
  const slotCount = Math.min(5, Math.max(0, Math.trunc(Number(form.addendumSlotCount) || 0)));
  for (let i = 0; i < slotCount; i++) {
    const slot = form.addendumSlots[i];
    addSnapshot(slot?.snapshot, 'included', i as FinalEstimateRowSource);
    addSnapshot(slot?.excludedSnapshot, 'excluded', i as FinalEstimateRowSource);
  }

  /** Сумма строки исчерпана — позиции больше нет: количество обнуляем вместе с суммой. */
  const zeroIfExhausted = (agg: Agg, amountBefore: number) => {
    if (agg.remainingAmount > AMOUNT_EPS || amountBefore <= AMOUNT_EPS) return;
    agg.remainingAmount = 0;
    agg.remainingQuantity = 0;
  };

  /**
   * Вычитает исключение из строки: сумму — из частей по источникам по порядку (сначала смета
   * договора, затем Д/с), количество — пропорционально взятой сумме (цена за единицу не меняется).
   * Возвращает взятую сумму.
   */
  const excludeFromAgg = (agg: Agg, amount: number, quantity: number): number => {
    if (amount <= 0) {
      agg.remainingQuantity = Math.max(0, agg.remainingQuantity - quantity);
      return 0;
    }
    const amountBefore = agg.remainingAmount;
    const taken = Math.min(amountBefore, amount);
    let left = taken;
    for (const part of agg.sourceAmounts) {
      const cut = Math.min(part.amount, left);
      part.amount -= cut;
      left -= cut;
    }
    agg.remainingAmount = amountBefore - taken;
    if (agg.remainingAmount > AMOUNT_EPS) {
      agg.remainingQuantity = Math.max(0, agg.remainingQuantity - quantity * (taken / amount));
    }
    zeroIfExhausted(agg, amountBefore);
    return taken;
  };

  /** Имя одной работы — начало имени другой (сопоставление сокращённого названия). */
  const nameIsPrefixOf = (a: string, b: string) =>
    a !== '' && b !== '' && (a.startsWith(b) || b.startsWith(a));

  /** Исключения, не привязанные ни к одной строке: договор уменьшен на их сумму целиком. */
  let unboundExclusionAmount = 0;

  for (const exclusion of exclusions) {
    let remainingAmount = exclusion.amount;
    if (remainingAmount <= 0 && exclusion.quantity <= 0) continue;
    /** Количество, соответствующее ещё не вычтенной сумме исключения. */
    const remainingQuantity = () =>
      exclusion.amount > 0
        ? exclusion.quantity * (remainingAmount / exclusion.amount)
        : exclusion.quantity;

    const exact = aggByKey.get(exclusion.key);
    if (exact) {
      // Сверх самой строки — уменьшение договора в целом, а не другая строка с тем же именем.
      remainingAmount -= excludeFromAgg(exact, remainingAmount, remainingQuantity());
      unboundExclusionAmount += Math.max(0, remainingAmount);
      continue;
    }

    // Строки с точным ключом нет: непроводимую работу в Д/с набрали иначе (другой регистр,
    // название помещения, сокращённое имя). Ищем по убыванию точности признака; кандидаты
    // внутри признака — сначала самые похожие (те же количество и сумма, та же цена за
    // единицу), затем по порядку сметы.
    const isSameQuantityAndAmount = (agg: Agg) =>
      agg.includedQuantity === exclusion.quantity &&
      isSameMoney(agg.includedAmount, exclusion.amount);
    const isSameUnitPrice = (agg: Agg) =>
      exclusion.unitPrice !== null &&
      agg.unitPrice !== null &&
      isSameMoney(agg.unitPrice, exclusion.unitPrice);
    const matchers: Array<(agg: Agg) => boolean> = [
      (agg) => agg.normKey === exclusion.normKey,
      (agg) => exclusion.catalogItemId !== null && agg.catalogItemId === exclusion.catalogItemId,
      (agg) =>
        agg.normUnit === exclusion.normUnit && nameIsPrefixOf(exclusion.normWork, agg.normWork),
    ];
    for (const matches of matchers) {
      if (remainingAmount <= AMOUNT_EPS) break;
      const candidates = aggs.filter((agg) => agg.remainingAmount > AMOUNT_EPS && matches(agg));
      candidates.sort(
        (a, b) =>
          Number(isSameQuantityAndAmount(b)) - Number(isSameQuantityAndAmount(a)) ||
          Number(isSameUnitPrice(b)) - Number(isSameUnitPrice(a))
      );
      for (const agg of candidates) {
        if (remainingAmount <= AMOUNT_EPS) break;
        remainingAmount -= excludeFromAgg(agg, remainingAmount, remainingQuantity());
      }
    }
    unboundExclusionAmount += Math.max(0, remainingAmount);
  }

  // Непривязанные исключения (в Д/с это работы, которых нет в сметах, или сумма больше самой
  // строки) всё равно уменьшают договор — «Итого» Д/с считается по суммам расчётов. Уменьшаем
  // на них и итоговую смету: по источникам по порядку (смета договора, затем Д/с), внутри
  // источника — пропорционально остатку части строки; количество — пропорционально сумме строки.
  for (const source of FINAL_ESTIMATE_ROW_SOURCES) {
    if (unboundExclusionAmount <= AMOUNT_EPS) break;
    const parts: Array<{ agg: Agg; part: Agg['sourceAmounts'][number] }> = [];
    for (const agg of aggs) {
      const part = agg.sourceAmounts.find((x) => x.source === source);
      if (part && part.amount > AMOUNT_EPS) parts.push({ agg, part });
    }
    const sourceTotal = parts.reduce((sum, x) => sum + x.part.amount, 0);
    if (sourceTotal <= AMOUNT_EPS) continue;
    const deduction = Math.min(unboundExclusionAmount, sourceTotal);
    const keepRatio = deduction >= sourceTotal - AMOUNT_EPS ? 0 : 1 - deduction / sourceTotal;
    for (const { agg, part } of parts) {
      const amountBefore = agg.remainingAmount;
      const cut = part.amount * (1 - keepRatio);
      part.amount -= cut;
      agg.remainingAmount = Math.max(0, amountBefore - cut);
      agg.remainingQuantity *= agg.remainingAmount / amountBefore;
      zeroIfExhausted(agg, amountBefore);
    }
    unboundExclusionAmount -= deduction;
  }

  const rows: FinalEstimateSummaryRow[] = [];
  for (const agg of aggs) {
    const quantity = Math.max(0, agg.remainingQuantity);
    const amount = Math.max(0, agg.remainingAmount);
    if (quantity <= 0 && amount <= 0) continue;
    rows.push({
      key: agg.key,
      roomName: agg.roomName,
      workName: agg.workName,
      unit: agg.unit,
      quantity,
      amount,
      includedQuantity: agg.includedQuantity,
      excludedQuantity: agg.includedQuantity - quantity,
      sourceAmounts: agg.sourceAmounts.map((src) => ({
        source: src.source,
        amount: Math.max(0, src.amount),
      })),
    });
  }
  rows.sort(
    (a, b) =>
      a.roomName.localeCompare(b.roomName, 'ru') || a.workName.localeCompare(b.workName, 'ru')
  );
  return { rows, totalAmount: rows.reduce((sum, row) => sum + row.amount, 0) };
}

/** Факторы скидки по источникам строк итоговой сметы (Д/с замещает договорную). */
export function buildFinalEstimateDiscountFactors(form: PackageFormData): {
  contractDiscountFactor: number;
  slotDiscountFactors: number[];
  factorFor: (source: FinalEstimateRowSource) => number;
} {
  const contractDiscountFactor = packageContractDiscountMoneyFactor(
    parsePackageContractDiscountPercent(form.contract.discountPercent)
  );
  const slotDiscountFactors = [0, 1, 2, 3, 4].map((i) =>
    packageContractDiscountMoneyFactor(resolveAddendumSlotDiscount(form, i).percent)
  );
  return {
    contractDiscountFactor,
    slotDiscountFactors,
    factorFor: (source) =>
      source === 'main' ? contractDiscountFactor : (slotDiscountFactors[source] ?? 1),
  };
}

/** Сумма строк со скидкой: каждая часть — с фактором скидки своего источника. */
export function applyFinalEstimateDiscountToRowAmount(
  row: Pick<FinalEstimateSummaryRow, 'sourceAmounts'>,
  factorFor: (source: FinalEstimateRowSource) => number
): number {
  return row.sourceAmounts.reduce((sum, part) => sum + part.amount * factorFor(part.source), 0);
}
