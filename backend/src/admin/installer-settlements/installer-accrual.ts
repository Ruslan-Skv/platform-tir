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

/** Сводка з/п мастерам по договору: полная начисленная и выданные авансы. */
export type InstallerSalarySummary = {
  /** Полная з/п (сумма начислений всех мастеров); null — мастера не назначены. */
  total: number | null;
  /** Выдано авансов по договору, ₽. */
  paid: number;
  /** Выдано от полной з/п, % (округлён до целого); null — полная з/п неизвестна. */
  paidPercent: number | null;
  /** Журнал авансов договора (подсказка колонки «З/п»); пусто — выплат не было. */
  advances: InstallerSalaryAdvanceRow[];
};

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

/** Строки итоговой сметы: смета договора + Д/с (включённые минус исключённые) с частями по источникам. */
function buildFinalEstimateRows(form: FormDataForAccrual): Array<{
  key: string;
  roomName: string;
  sourceAmounts: Array<{ source: 'main' | number; amount: number }>;
}> {
  type Agg = {
    roomName: string;
    includedAmount: number;
    excludedAmount: number;
    includedQty: number;
    excludedQty: number;
    sourceAmounts: Array<{ source: 'main' | number; amount: number }>;
  };
  const acc = new Map<string, Agg>();

  const addSnapshot = (
    snapshot: EstimateSnapshot,
    kind: 'included' | 'excluded',
    source: 'main' | number,
  ) => {
    if (!snapshot?.rooms?.length) return;
    for (const room of snapshot.rooms) {
      const roomName = String(room?.name ?? '').trim() || 'Помещение';
      for (const line of room.lines ?? []) {
        const workName = String(line?.name ?? '').trim();
        if (!workName) continue;
        const unit = String(line?.unit ?? '').trim();
        const key = `${roomName}::${workName}::${unit}`;
        const quantity = toFiniteNumber(line?.quantity);
        const amount = toFiniteNumber(line?.amount);
        const prev = acc.get(key) ?? {
          roomName,
          includedAmount: 0,
          excludedAmount: 0,
          includedQty: 0,
          excludedQty: 0,
          sourceAmounts: [],
        };
        if (kind === 'included') {
          prev.includedAmount += amount;
          prev.includedQty += quantity;
          const src = prev.sourceAmounts.find((x) => x.source === source);
          if (src) src.amount += amount;
          else prev.sourceAmounts.push({ source, amount });
        } else {
          prev.excludedAmount += amount;
          prev.excludedQty += quantity;
        }
        acc.set(key, prev);
      }
    }
  };

  addSnapshot(form.estimate?.snapshot ?? null, 'included', 'main');
  const slotCount = Math.min(5, Math.max(0, Math.trunc(toFiniteNumber(form.addendumSlotCount))));
  const slots = Array.isArray(form.addendumSlots) ? form.addendumSlots.slice(0, slotCount) : [];
  slots.forEach((slot, index) => {
    addSnapshot(slot?.snapshot ?? null, 'included', index);
    addSnapshot(slot?.excludedSnapshot ?? null, 'excluded', index);
  });

  const rows: Array<{
    key: string;
    roomName: string;
    sourceAmounts: Array<{ source: 'main' | number; amount: number }>;
  }> = [];
  for (const [key, item] of acc.entries()) {
    const quantity = Math.max(0, item.includedQty - item.excludedQty);
    const amount = Math.max(0, item.includedAmount - item.excludedAmount);
    if (quantity <= 0 && amount <= 0) continue;
    // Исключения вычитаем из частей по порядку (сначала смета договора, затем Д/с) —
    // как на фронтенде (finalEstimateSummary.ts).
    let remainingExcluded = item.excludedAmount;
    const sourceAmounts = item.sourceAmounts.map((src) => {
      const net = Math.max(0, src.amount - remainingExcluded);
      remainingExcluded -= src.amount - net;
      return { source: src.source, amount: net };
    });
    rows.push({ key, roomName: item.roomName, sourceAmounts });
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
