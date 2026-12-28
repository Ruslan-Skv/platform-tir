import { ContractDocumentPackageKind } from '@prisma/client';

/**
 * Порт фронтендового расчёта «Начислено по заказ-наряду» мастера
 * (usePackageFinalEstimateWorkOrders.ts + finalEstimateSummary.ts):
 * строки итоговой сметы (смета + Д/с, минус исключённые) × коэффициенты
 * скидки / налога / наценки / разряда, назначенные на мастеров;
 * для товарных направлений — ещё строки «Углы» из спецификации потолков
 * по цене настройки (окончательной, без скидки и наценки).
 * Изменения формул — синхронно с фронтендом.
 */

/** Дефолт наценки заказ-наряда товарных направлений (как на фронте). */
export const DEFAULT_PRODUCT_WORK_ORDER_MARKUP_PERCENT = 33;

/** Товарные направления: без налога и разряда, с наценкой из настроек направления. */
const PRODUCT_LIKE_KINDS: ReadonlySet<ContractDocumentPackageKind> = new Set([
  ContractDocumentPackageKind.WINDOWS,
  ContractDocumentPackageKind.DOORS,
  ContractDocumentPackageKind.BLINDS,
  ContractDocumentPackageKind.CEILINGS,
]);

export function isProductLikeKind(kind: ContractDocumentPackageKind): boolean {
  return PRODUCT_LIKE_KINDS.has(kind);
}

type EstimateSnapshotLine = {
  name?: unknown;
  unit?: unknown;
  quantity?: unknown;
  amount?: unknown;
  /** Id позиции каталога (у работ, добавленных вручную, — `est-custom:…`). */
  itemId?: unknown;
};

type EstimateSnapshot = {
  rooms?: Array<{ name?: unknown; lines?: EstimateSnapshotLine[] }> | null;
  total?: unknown;
} | null;

/** Спецификация потолков: нужны блоки потолков и их строки «Доп.» (кол-во углов). */
type CeilingsSpecificationForAccrual = {
  ceilings?: Array<{ extras?: Array<{ name?: unknown; qty?: unknown }> | null } | null> | null;
} | null;

type FormDataForAccrual = {
  contract?: {
    discountPercent?: unknown;
    discountType?: unknown;
    discountAmount?: unknown;
  };
  workOrder?: { taxPercent?: unknown; markupPercent?: unknown; gradeIncreasePercent?: unknown };
  estimate?: { snapshot?: EstimateSnapshot };
  ceilingsSpecification?: CeilingsSpecificationForAccrual;
  addendumSlotCount?: unknown;
  addendumSlots?: Array<{
    snapshot?: EstimateSnapshot;
    excludedSnapshot?: EstimateSnapshot;
    discountType?: unknown;
    discountPercent?: unknown;
    discountAmount?: unknown;
  }> | null;
  finalEstimateInstallerAssignments?: Record<string, { installerId?: unknown }> | null;
  /** Разряд мастеров, установленный для этого договора: id мастера → разряд («6 разряд»). */
  installerGradeOverrides?: Record<string, unknown> | null;
};

/** Неотрицательный процент из поля формы (строки «5», «5,5» и т.п.); пусто/мусор → 0. */
function parseNonNegativePercent(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  if (typeof raw !== 'string') return 0;
  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) return 0;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

/** Скидка договора: 0…100. */
export function parseContractDiscountPercent(raw: unknown): number {
  return Math.min(100, parseNonNegativePercent(raw));
}

/** Сумма скидки в рублях из поля формы: ≥ 0; пусто/мусор → 0. */
function parseDiscountAmountRub(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  if (typeof raw !== 'string') return 0;
  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) return 0;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

/** Эффективный % из рублёвой скидки и базы: рубли ≥ базы → 100; пустая база → 0. */
function deriveDiscountPercentFromAmount(amountRub: number, baseTotal: number | null): number {
  if (!Number.isFinite(amountRub) || amountRub <= 0) return 0;
  if (baseTotal == null || !Number.isFinite(baseTotal) || baseTotal <= 0) return 0;
  return Math.min(100, (amountRub / baseTotal) * 100);
}

/** Итог снимка сметы: `total`, иначе сумма строк (как во фронтенде). */
function snapshotTotalRub(snapshot: EstimateSnapshot): number | null {
  if (!snapshot) return null;
  if (typeof snapshot.total === 'number' && Number.isFinite(snapshot.total)) {
    return snapshot.total;
  }
  let sum = 0;
  let seen = false;
  for (const room of snapshot.rooms ?? []) {
    for (const line of room?.lines ?? []) {
      sum += toFiniteNumber(line?.amount);
      seen = true;
    }
  }
  return seen ? sum : null;
}

/**
 * Эффективная скидка договора, %: режим «рубли» пересчитывается от итога сметы
 * (как `resolveContractDiscount` на фронтенде; `discountPercent` при этом
 * поддерживается актуальным самим фронтом — здесь пересчёт для надёжности).
 */
function effectiveContractDiscountPercent(form: FormDataForAccrual): number {
  if (form.contract?.discountType === 'AMOUNT') {
    return deriveDiscountPercentFromAmount(
      parseDiscountAmountRub(form.contract?.discountAmount),
      snapshotTotalRub(form.estimate?.snapshot ?? null),
    );
  }
  return parseContractDiscountPercent(form.contract?.discountPercent);
}

/** Скидка Д/с (0…100): своя (%/рубли от итога работ Д/с) или договоровая (INHERIT). */
function addendumSlotDiscountPercent(form: FormDataForAccrual, slotIndex0: number): number {
  const slot = form.addendumSlots?.[slotIndex0];
  if (!slot) return effectiveContractDiscountPercent(form);
  if (slot.discountType === 'AMOUNT') {
    return deriveDiscountPercentFromAmount(
      parseDiscountAmountRub(slot.discountAmount),
      snapshotTotalRub(slot.snapshot ?? null),
    );
  }
  if (slot.discountType === 'PERCENT') {
    return parseContractDiscountPercent(slot.discountPercent);
  }
  return effectiveContractDiscountPercent(form);
}

/** Процент поля заказ-наряда (налог/наценка): 0…100. */
function parseWorkOrderPercent(raw: unknown): number {
  return Math.min(100, parseNonNegativePercent(raw));
}

/** Разряд повышения из поля заказ-наряда: строго 0 / 5 / 10. */
function normalizeWorkOrderGrade(v: unknown): 0 | 5 | 10 {
  return v === 5 || v === 10 ? v : 0;
}

/** Разряд мастера («6 разряд» и т.п.): ≥6 → 10%, ≥5 → 5%, иначе 0. */
export function parseInstallerGradePercent(rawGrade: string): 0 | 5 | 10 {
  const match = rawGrade.match(/\d+/);
  const rank = match ? Number.parseInt(match[0] ?? '', 10) : NaN;
  if (!Number.isFinite(rank)) return 0;
  if (rank >= 6) return 10;
  if (rank >= 5) return 5;
  return 0;
}

/** Разряд мастера, переопределённый для договора (formData.installerGradeOverrides); null — не задан. */
export function readInstallerGradeOverride(formData: unknown, installerId: string): string | null {
  const overrides = (formData as FormDataForAccrual | null)?.installerGradeOverrides;
  if (!overrides || typeof overrides !== 'object') return null;
  const grade = (overrides as Record<string, unknown>)[installerId];
  return typeof grade === 'string' && grade.trim() ? grade.trim() : null;
}

/**
 * Разряд строки заказ-наряда: назначенному мастеру — разряд из справочника на дату договора
 * (карту собирает вызывающий), а если для договора разряд переопределён — его;
 * мастеру не из справочника — разряд из поля заказ-наряда.
 */
function rowGradePercent(
  form: FormDataForAccrual,
  installerId: string,
  installerGradeById: Map<string, string>,
): 0 | 5 | 10 {
  const override = readInstallerGradeOverride(form, installerId);
  if (override !== null) return parseInstallerGradePercent(override);
  const directoryGrade = installerGradeById.get(installerId);
  return directoryGrade !== undefined
    ? parseInstallerGradePercent(directoryGrade)
    : normalizeWorkOrderGrade(form.workOrder?.gradeIncreasePercent);
}

/** Наценка заказ-наряда товарного направления из настроек: 0…100 целое, дефолт 33. */
export function normalizeProductMarkupPercent(value: unknown): number {
  const n =
    typeof value === 'number'
      ? value
      : Number.parseFloat(
          String(value ?? '')
            .trim()
            .replace(',', '.'),
        );
  if (!Number.isFinite(n) || n < 0) return DEFAULT_PRODUCT_WORK_ORDER_MARKUP_PERCENT;
  return Math.min(100, Math.max(0, Math.trunc(n)));
}

export type AccruedInstallerTotal = {
  installerId: string;
  /** Сумма «Начислено» по заказ-наряду (копейки, без округления до рублей). */
  total: number;
  lineCount: number;
};

/** Строка журнала авансов для подсказки колонки «З/п» (как в модалке «Заказ-наряды»). */
export type InstallerSalaryAdvanceRow = {
  id: string;
  /** Мастер записи; null — мастер удалён из справочника (аванс записан по имени). */
  installerId: string | null;
  /** Дата выдачи (ISO YYYY-MM-DD). */
  paidAt: string;
  /** Сумма, ₽. */
  amount: number;
  /** Мастер: живое имя из справочника либо снимок из записи (мастер удалён). */
  installerName: string | null;
  /** CASH — наличные, BANK — банк; null — не указан (старые записи). */
  paymentMethod: string | null;
  note: string | null;
  /** Кто выдал: ФИО либо email. */
  createdByName: string | null;
};

/** Мастер с переплатой по договору: выданные ему авансы превысили его начисление. */
export type InstallerSalaryOverpaidMaster = {
  /** id мастера; null — мастер удалён из справочника (аванс записан по имени). */
  installerId: string | null;
  /** Имя мастера: живое из справочника либо снимок из записи. */
  installerName: string;
  /** На сколько выдано больше начисленного, ₽. */
  amount: number;
};

/** Сводка з/п мастерам по договору: полная начисленная и выданные авансы. */
export type InstallerSalarySummary = {
  /** Полная з/п (сумма начислений всех мастеров); null — мастера не назначены. */
  total: number | null;
  /** Выдано авансов по договору, ₽. */
  paid: number;
  /** Выдано от полной з/п, % (округлён до целых); null — полная з/п неизвестна. */
  paidPercent: number | null;
  /** Журнал авансов договора (подсказка колонки «З/п»); пусто — выплат не было. */
  advances: InstallerSalaryAdvanceRow[];
  /**
   * Мастера, у которых выданные авансы больше их начисления (по убыванию суммы);
   * пусто — переплаты по мастерам нет.
   */
  overpaidMasters: InstallerSalaryOverpaidMaster[];
};

/**
 * Переплатившие мастера договора: выданное каждому (по журналу авансов) против его
 * начисления; у мастера без начислений (не назначен на работы или удалён из справочника)
 * переплатой считается вся его выдача.
 */
function findOverpaidMasters(
  accrued: Map<string, AccruedInstallerTotal>,
  advances: InstallerSalaryAdvanceRow[],
): InstallerSalaryOverpaidMaster[] {
  const round2 = (value: number) => Math.round(value * 100) / 100;
  const paidByInstaller = new Map<string | null, number>();
  const nameByInstaller = new Map<string | null, string>();
  for (const advance of advances) {
    const key = advance.installerId;
    paidByInstaller.set(key, (paidByInstaller.get(key) ?? 0) + advance.amount);
    if (advance.installerName) nameByInstaller.set(key, advance.installerName);
  }
  const overpaid: InstallerSalaryOverpaidMaster[] = [];
  for (const [installerId, paid] of paidByInstaller) {
    const accruedTotal = installerId === null ? 0 : (accrued.get(installerId)?.total ?? 0);
    const amount = round2(paid - accruedTotal);
    if (amount <= 0) continue;
    overpaid.push({
      installerId,
      installerName: nameByInstaller.get(installerId) ?? 'Мастер удалён из справочника',
      amount,
    });
  }
  return overpaid.sort(
    (a, b) => b.amount - a.amount || a.installerName.localeCompare(b.installerName, 'ru'),
  );
}

/**
 * Сводка з/п по договору из начислений заказ-нарядов, суммы выданных авансов
 * и их журнала. Единые правила для колонок «З/п» план-графиков ремонта и ОДПЖ:
 * суммы — до копеек, % — до целых; без назначенных мастеров полная з/п неизвестна (null).
 */
export function summarizeInstallerSalary(
  accrued: Map<string, AccruedInstallerTotal>,
  paidRub: number,
  advances: InstallerSalaryAdvanceRow[] = [],
): InstallerSalarySummary {
  const round2 = (value: number) => Math.round(value * 100) / 100;
  let total: number | null = null;
  for (const value of accrued.values()) total = (total ?? 0) + value.total;
  return {
    total: total == null ? null : round2(total),
    paid: round2(paidRub),
    paidPercent: total != null && total > 0 ? Math.round((paidRub / total) * 100) : null,
    advances,
    overpaidMasters: findOverpaidMasters(accrued, advances),
  };
}

/** Переплата по з/п: выдано авансов больше полной з/п (процент выдачи > 100%). */
export function installerSalaryOverpaid(
  salary: InstallerSalarySummary | null | undefined,
): boolean {
  return (salary?.paidPercent ?? 0) > 100;
}

function toFiniteNumber(value: unknown): number {
  const n = Number(value);
  return Number.isFinite(n) ? n : 0;
}

/** Источник строки итоговой сметы: смета договора или Д/с №1…5. */
type FinalEstimateRowSource = 'main' | 0 | 1 | 2 | 3 | 4;

/** Источники в порядке вычета исключений: смета договора, затем Д/с №1…5. */
const FINAL_ESTIMATE_ROW_SOURCES: readonly FinalEstimateRowSource[] = ['main', 0, 1, 2, 3, 4];

/** Остаток суммы меньше этого — ноль (не держим строку ради погрешности вычитания). */
const AMOUNT_EPS = 1e-9;

/** Префикс id работы, добавленной вручную в расчёте (не позиция каталога). */
const ESTIMATE_CUSTOM_ITEM_ID_PREFIX = 'est-custom:';

/** Строка итоговой сметы с частями по источникам (остатки после вычета исключений). */
type FinalEstimateRow = {
  key: string;
  roomName: string;
  sourceAmounts: Array<{ source: FinalEstimateRowSource; amount: number }>;
};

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
  return id && !id.startsWith(ESTIMATE_CUSTOM_ITEM_ID_PREFIX) ? id : null;
}

/**
 * Строки итоговой сметы: смета договора + Д/с за вычетом непроводимых работ разделов Д/с.
 * Итог строк всегда равен тому, что заказчик платит по договору (смета + Д/с − непроводимые).
 * Порт `buildFinalEstimateSummary` с фронтенда.
 */
function buildFinalEstimateRows(form: FormDataForAccrual): FinalEstimateRow[] {
  /** Строка по точному ключу «помещение::работа::ед.» (смета договора + Д/с). */
  type Agg = {
    key: string;
    roomName: string;
    includedQuantity: number;
    includedAmount: number;
    /** Остаток после вычета исключений. */
    remainingQuantity: number;
    remainingAmount: number;
    /** Включённые суммы по источникам в фиксированном порядке: договор, затем Д/с №1… (остатки). */
    sourceAmounts: FinalEstimateRow['sourceAmounts'];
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
    snapshot: EstimateSnapshot | null,
    kind: 'included' | 'excluded',
    source: FinalEstimateRowSource,
  ) => {
    if (!snapshot?.rooms?.length) return;
    for (const room of snapshot.rooms) {
      const roomName = String(room?.name ?? '').trim() || 'Помещение';
      const normRoom = normalizeWorkText(roomName);
      for (const line of room?.lines ?? []) {
        const workName = String(line?.name ?? '').trim();
        if (!workName) continue;
        const unit = String(line?.unit ?? '').trim();
        const key = `${roomName}::${workName}::${unit}`;
        const quantity = toFiniteNumber(line?.quantity);
        const amount = toFiniteNumber(line?.amount);
        const normWork = normalizeWorkText(workName);
        const normUnit = normalizeWorkText(unit);
        const catalogItemId = readCatalogItemId(line?.itemId);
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

  addSnapshot(form.estimate?.snapshot ?? null, 'included', 'main');
  const slotCount = Math.min(5, Math.max(0, Math.trunc(toFiniteNumber(form.addendumSlotCount))));
  const slots = Array.isArray(form.addendumSlots) ? form.addendumSlots.slice(0, slotCount) : [];
  slots.forEach((slot, index) => {
    const source = index as FinalEstimateRowSource;
    addSnapshot(slot?.snapshot ?? null, 'included', source);
    addSnapshot(slot?.excludedSnapshot ?? null, 'excluded', source);
  });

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
          Number(isSameUnitPrice(b)) - Number(isSameUnitPrice(a)),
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
    const parts: Array<{ agg: Agg; part: FinalEstimateRow['sourceAmounts'][number] }> = [];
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

  const rows: FinalEstimateRow[] = [];
  for (const agg of aggs) {
    const quantity = Math.max(0, agg.remainingQuantity);
    const amount = Math.max(0, agg.remainingAmount);
    if (quantity <= 0 && amount <= 0) continue;
    rows.push({
      key: agg.key,
      roomName: agg.roomName,
      sourceAmounts: agg.sourceAmounts.map((src) => ({
        source: src.source,
        amount: Math.max(0, src.amount),
      })),
    });
  }
  return rows;
}

/** Префикс ключа строк «Углы» (из спецификации потолков) в заказ-нарядах: `префикс::помещение`. */
const CEILINGS_CORNERS_LINE_KEY = 'ceilings-corners';

/** Помещение строк заказ-наряда без помещений сметы (как на фронтенде). */
const WORK_ORDER_NO_ROOMS_FALLBACK = 'Доп. работы';

/** Кол-во из строки «Доп.» спецификации («5», «5,5»); пусто/мусор/отрицательное — null. */
function parseCeilingsQty(raw: unknown): number | null {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : null;
  if (typeof raw !== 'string') return null;
  const normalized = raw.replace(/\s+/g, '').replace(',', '.');
  if (!normalized) return null;
  const n = Number(normalized);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

/**
 * Кол-во углов по каждому потолку спецификации (в порядке блоков, 0 — углов нет):
 * сумма qty строк «Углы» блока «Доп.» потолка — как `ceilingsCornersQtyByCeiling` на фронтенде.
 */
function ceilingsCornersQtyByCeiling(spec: CeilingsSpecificationForAccrual): number[] {
  if (!Array.isArray(spec?.ceilings)) return [];
  return spec.ceilings.map((ceiling) => {
    let sum = 0;
    for (const extra of Array.isArray(ceiling?.extras) ? ceiling.extras : []) {
      if (
        String(extra?.name ?? '')
          .trim()
          .toLowerCase() !== 'углы'
      )
        continue;
      const qty = parseCeilingsQty(extra?.qty);
      if (qty != null && qty > 0) sum += qty;
    }
    return sum;
  });
}

/**
 * Строки «Углы» заказ-наряда потолков по помещениям: i-й потолок спецификации ↔ i-е помещение
 * итоговой сметы (помещения — по алфавиту, как на фронтенде), лишние потолки — в последнее
 * помещение; без помещений — «Доп. работы». Цена настройки окончательная — без скидки и наценки.
 * Пусто: цена угла не задана или углов в спецификации нет.
 */
function buildCeilingsCornersRows(
  form: FormDataForAccrual,
  estimateRows: Array<{ roomName: string }>,
  cornerPrice: number | null | undefined,
): Array<{ key: string; quantity: number; amount: number }> {
  if (cornerPrice == null || !(cornerPrice > 0)) return [];
  const qtysByCeiling = ceilingsCornersQtyByCeiling(form.ceilingsSpecification ?? null);
  if (!qtysByCeiling.some((qty) => qty > 0)) return [];

  const roomNames = [...new Set(estimateRows.map((row) => row.roomName))].sort((a, b) =>
    a.localeCompare(b, 'ru'),
  );
  const names = roomNames.length > 0 ? roomNames : [WORK_ORDER_NO_ROOMS_FALLBACK];
  const qtyByRoom = new Map<string, number>();
  qtysByCeiling.forEach((qty, ceilingIdx) => {
    if (!(qty > 0)) return;
    const roomName = names[Math.min(ceilingIdx, names.length - 1)]!;
    qtyByRoom.set(roomName, (qtyByRoom.get(roomName) ?? 0) + qty);
  });
  return [...qtyByRoom.entries()].map(([roomName, quantity]) => ({
    key: `${CEILINGS_CORNERS_LINE_KEY}::${roomName}`,
    quantity,
    amount: quantity * cornerPrice,
  }));
}

/**
 * «Начислено» по мастерам для пакета: назначенные на строки сметы мастера
 * получают сумму строки с коэффициентами заказ-наряда своего направления.
 * Скидка — по источнику части строки (смета договора / Д/с со своей скидкой).
 */
export function computeInstallerAccrual(params: {
  kind: ContractDocumentPackageKind;
  formData: unknown;
  /** Наценка заказ-наряда товарного направления (из настроек направления). */
  productMarkupPercent?: number;
  /**
   * Стоимость одного угла в заказ-наряде потолков, ₽ (из настроек направления на момент
   * договора); не задана — строки «Углы» в начисление не попадают.
   */
  ceilingsCornerPrice?: number | null;
  /**
   * Разряды мастеров справочника для этого договора: id → разряд («5 разряд» и т.п.) —
   * на дату прикрепления мастера к заказ-наряду (собирает InstallerGradeResolver.gradesForContract).
   * Разряд, переопределённый для договора (formData.installerGradeOverrides), приоритетнее;
   * мастера нет в карте — разряд из поля заказ-наряда.
   */
  installerGradeById: Map<string, string>;
}): Map<string, AccruedInstallerTotal> {
  const form = (
    params.formData && typeof params.formData === 'object'
      ? (params.formData as FormDataForAccrual)
      : {}
  ) as FormDataForAccrual;

  const contractDiscountFactor = 1 - effectiveContractDiscountPercent(form) / 100;
  const slotDiscountFactors = [0, 1, 2, 3, 4].map(
    (i) => 1 - addendumSlotDiscountPercent(form, i) / 100,
  );
  const discountFactorFor = (source: 'main' | number): number =>
    source === 'main' ? contractDiscountFactor : (slotDiscountFactors[source] ?? 1);
  const assignments =
    form.finalEstimateInstallerAssignments &&
    typeof form.finalEstimateInstallerAssignments === 'object'
      ? form.finalEstimateInstallerAssignments
      : {};

  const product = isProductLikeKind(params.kind);
  const productMarkupFactor = 1 - normalizeProductMarkupPercent(params.productMarkupPercent) / 100;
  const taxFactor = 1 - parseWorkOrderPercent(form.workOrder?.taxPercent) / 100;
  const markupFactor = 1 - parseWorkOrderPercent(form.workOrder?.markupPercent) / 100;

  const result = new Map<string, AccruedInstallerTotal>();
  const rows = buildFinalEstimateRows(form);
  for (const row of rows) {
    const installerId = assignments[row.key]?.installerId;
    if (typeof installerId !== 'string' || !installerId.trim()) continue;
    const grade = rowGradePercent(form, installerId, params.installerGradeById);
    const amountAfterDiscount = row.sourceAmounts.reduce(
      (sum, part) => sum + part.amount * discountFactorFor(part.source),
      0,
    );
    const factor = product ? productMarkupFactor : taxFactor * markupFactor * (1 + grade / 100);
    const prev = result.get(installerId) ?? { installerId, total: 0, lineCount: 0 };
    prev.total += amountAfterDiscount * factor;
    prev.lineCount += 1;
    result.set(installerId, prev);
  }

  // Потолки: строки «Углы» — обычные позиции заказ-наряда с назначенным мастером;
  // цена настройки окончательная — без скидки, наценки и разряда (как на фронтенде).
  const cornersRows = product
    ? buildCeilingsCornersRows(form, rows, params.ceilingsCornerPrice)
    : [];
  for (const corners of cornersRows) {
    const installerId = assignments[corners.key]?.installerId;
    if (typeof installerId !== 'string' || !installerId.trim()) continue;
    const prev = result.get(installerId) ?? { installerId, total: 0, lineCount: 0 };
    prev.total += corners.amount;
    prev.lineCount += 1;
    result.set(installerId, prev);
  }
  return result;
}

/** Распределение позиций заказ-наряда по мастерам: 'full' — все, 'partial' — часть, null — ничего. */
export type PackageWorkOrderDistribution = 'full' | 'partial' | null;

export type PackageWorkOrderDistributionInfo = {
  status: PackageWorkOrderDistribution;
  totalRows: number;
  assignedRows: number;
};

/**
 * Распределение позиций заказ-наряда (строк итоговой сметы) по мастерам — для подсветки
 * иконки «Заказ-наряды» в списках договоров. Порт `getPackageWorkOrderDistributionInfo`
 * с фронтенда: без позиций или без назначений — null.
 */
export function computePackageWorkOrderDistribution(
  formData: unknown,
): PackageWorkOrderDistributionInfo {
  const form = (
    formData && typeof formData === 'object' ? (formData as FormDataForAccrual) : {}
  ) as FormDataForAccrual;
  const rows = buildFinalEstimateRows(form);
  const assignments =
    form.finalEstimateInstallerAssignments &&
    typeof form.finalEstimateInstallerAssignments === 'object'
      ? form.finalEstimateInstallerAssignments
      : {};
  const assignedRows = rows.filter((row) => {
    const installerId = assignments[row.key]?.installerId;
    return typeof installerId === 'string' && Boolean(installerId.trim());
  }).length;
  const status: PackageWorkOrderDistribution =
    rows.length === 0 || assignedRows === 0
      ? null
      : assignedRows === rows.length
        ? 'full'
        : 'partial';
  return { status, totalRows: rows.length, assignedRows };
}
