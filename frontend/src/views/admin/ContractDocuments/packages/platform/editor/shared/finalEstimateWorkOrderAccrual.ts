import {
  type FinalEstimateRowSource,
  type FinalEstimateSummaryRow,
  type InstallerGradePercent,
  applyFinalEstimateDiscountToRowAmount,
  normalizeWorkOrderGrade,
  parseInstallerGradePercent,
  parsePercentForWorkOrder,
} from './finalEstimateSummary';

/**
 * Чистый расчёт «Начислено по заказ-наряду» мастера — та же математика, что на бэкенде
 * (`admin/installer-settlements/installer-accrual.ts`, `computeInstallerAccrual`):
 * строки итоговой сметы × коэффициенты скидки / налога / наценки / разряда, для товарных
 * направлений — ещё строки «Углы» из спецификации потолков по окончательной цене.
 * Паритет закреплён фикстурой `parity-fixtures/installer-accrual.json` (тесты на обеих сторонах).
 */

/** Коэффициенты заказ-наряда: у товарных направлений только наценка, у «Ремонта» налог, наценка и разряд. */
export type FinalWorkOrderAccrualCoefficients = {
  isProductDirectionPackage: boolean;
  /** Наценка заказ-наряда товарного направления, 0…100 (уже нормализованная). */
  productMarkupPercent: number;
  taxPercent: number;
  markupPercent: number;
  /** Разряд из поля заказ-наряда — для мастера без истории разряда. */
  fallbackGradeIncreasePercent: InstallerGradePercent;
};

export function resolveFinalWorkOrderCoefficients(input: {
  /** Поля заказ-наряда «Ремонта» (у товарных направлений не используются). */
  taxPercent: string;
  markupPercent: string;
  gradeIncreasePercent: unknown;
  isProductDirectionPackage: boolean;
  productMarkupPercent: number;
}): FinalWorkOrderAccrualCoefficients {
  const product = input.isProductDirectionPackage;
  return {
    isProductDirectionPackage: product,
    productMarkupPercent: product ? input.productMarkupPercent : 0,
    taxPercent: product ? 0 : parsePercentForWorkOrder(input.taxPercent),
    markupPercent: product ? 0 : parsePercentForWorkOrder(input.markupPercent),
    fallbackGradeIncreasePercent: product ? 0 : normalizeWorkOrderGrade(input.gradeIncreasePercent),
  };
}

/** Разряд строки: у прикреплённого мастера с историей разряда — его разряд, иначе из поля заказ-наряда. */
export function resolveFinalWorkOrderLineGrade(input: {
  coefficients: FinalWorkOrderAccrualCoefficients;
  /** Разряд мастера в этом договоре (переопределение или справочник на дату прикрепления); null — нет истории. */
  resolvedGrade: string | null;
}): InstallerGradePercent {
  if (input.coefficients.isProductDirectionPackage) return 0;
  return input.resolvedGrade
    ? parseInstallerGradePercent(input.resolvedGrade)
    : input.coefficients.fallbackGradeIncreasePercent;
}

/** Сумма строки с коэффициентами заказ-наряда: скидка по источникам, затем налог, наценка, разряд. */
export function computeFinalWorkOrderLineAccrual(params: {
  line: Pick<FinalEstimateSummaryRow, 'quantity' | 'sourceAmounts'>;
  factorFor: (source: FinalEstimateRowSource) => number;
  coefficients: FinalWorkOrderAccrualCoefficients;
  gradeIncreasePercent: InstallerGradePercent;
}): { adjustedAmount: number; adjustedPrice: number } {
  const { coefficients } = params;
  // Скидка — по источнику каждой части строки (смета договора / Д/с со своей скидкой).
  const amountAfterDiscount = applyFinalEstimateDiscountToRowAmount(params.line, params.factorFor);
  const product = coefficients.isProductDirectionPackage;
  const windowsMarkupFactor = 1 - coefficients.productMarkupPercent / 100;
  const gradeFactor = product ? 1 : 1 + params.gradeIncreasePercent / 100;
  const priceFactor = product
    ? windowsMarkupFactor
    : (1 - coefficients.taxPercent / 100) * (1 - coefficients.markupPercent / 100) * gradeFactor;
  const adjustedAmount = amountAfterDiscount * priceFactor;
  return {
    adjustedAmount,
    adjustedPrice: params.line.quantity > 0 ? adjustedAmount / params.line.quantity : 0,
  };
}

/** Строка «Углы» заказ-наряда потолков по помещению. */
export type CeilingsCornersWorkOrderLine = {
  roomName: string;
  key: string;
  quantity: number;
  price: number;
  amount: number;
};

/**
 * Потолки: строки «Углы» по помещениям заказ-наряда — кол-во из спецификации
 * (блок «Доп.»), i-й потолок спецификации ↔ i-е помещение сметы (лишние потолки —
 * в последнее помещение; без помещений — блок «Доп. работы»).
 * Цена за штуку из настроек наценок; цена окончательная (без наценки/скидки).
 */
export function buildCeilingsCornersWorkOrderLines(input: {
  isProductDirectionPackage: boolean;
  cornerPrice: number | null | undefined;
  quantitiesByCeiling: number[];
  /** Помещения итоговой сметы в порядке заказ-наряда (по алфавиту). */
  roomNames: string[];
  lineKeyPrefix: string;
}): CeilingsCornersWorkOrderLine[] {
  if (!input.isProductDirectionPackage) return [];
  const cornerPrice = input.cornerPrice;
  if (cornerPrice == null || cornerPrice <= 0) return [];
  if (!input.quantitiesByCeiling.some((qty) => qty > 0)) return [];
  const roomNames = input.roomNames.length > 0 ? input.roomNames : ['Доп. работы'];
  const qtyByRoom = new Map<string, number>();
  input.quantitiesByCeiling.forEach((qty, ceilingIdx) => {
    if (!(qty > 0)) return;
    const roomName = roomNames[Math.min(ceilingIdx, roomNames.length - 1)]!;
    qtyByRoom.set(roomName, (qtyByRoom.get(roomName) ?? 0) + qty);
  });
  return [...qtyByRoom.entries()].map(([roomName, quantity]) => ({
    roomName,
    key: `${input.lineKeyPrefix}::${roomName}`,
    quantity,
    price: cornerPrice,
    amount: quantity * cornerPrice,
  }));
}
