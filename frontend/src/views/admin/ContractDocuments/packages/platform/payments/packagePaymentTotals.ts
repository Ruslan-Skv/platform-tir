import type { ContractDocumentPackageKind } from '@/shared/api/admin-contract-document-packages';

import { isFurnitureLikePackageKind } from '../../config';
import { isProductDirectionPackageKind } from '../../config/productDirectionPackageKind';
import {
  FURNITURE_LEG_LABEL,
  type FurniturePackageLegId,
} from '../../directions/furniture/furnitureLegs';
import {
  computeWindowsAddendumTotals,
  windowsAddendumSlotHasAnyPrintContent,
} from '../../families/product-like/addendum/addendumSpecification';
import { computeProductContractCostBreakdown } from '../../families/product-like/cost/productContractCostBreakdown';
import { roundMoneyToWholeRubles } from '../form/moneyWhole';
import {
  applyPackageContractDiscountToAmount,
  resolveAddendumSlotDiscount,
} from '../form/packageContractDiscount';
import { type PackageFormData, clampPackageAddendumSlotCount } from '../form/packageForm';

/** Парсит сумму из полей договора (пробелы, «руб.», запятая как десятичный разделитель). */
export function parseRubAmountString(raw: string | undefined | null): number | null {
  if (raw == null) return null;
  const s = raw
    .trim()
    .replace(/\s+/g, '')
    .replace(/руб\.?/gi, '')
    .replace(',', '.');
  if (!s) return null;
  const n = Number.parseFloat(s);
  if (!Number.isFinite(n) || n < 0) return null;
  return n;
}

export type PackageFurnitureLegPayable = {
  legId: FurniturePackageLegId;
  label: string;
  totalRub: number | null;
  recommendedPrepaymentRub: number | null;
};

export interface PackagePayableBreakdown {
  /** Сумма по основному договору (поле «Стоимость дог.»). */
  mainContractRub: number | null;
  /**
   * Суммы по Д/с №1… (доп. работы за вычетом непроводимых, целыми рублями —
   * как «Итого» в печати Д/с).
   */
  addendumTotalsRub: Array<{ slotIndex1: number; totalRub: number | null }>;
  /** Стоимость договора + суммы по Д/с, где в пакете уже заполнена смета (см. комментарий в расчёте). */
  grandTotalRub: number | null;
  /** Мебель: включённые ноги с суммами (для сводки и оснований ПКО). */
  furnitureLegs?: PackageFurnitureLegPayable[];
}

/**
 * Чистый итог слота Д/с без скидки: доп. работы − непроводимые
 * (как «Итого по смете» в печати Д/с). null — в слоте нет ни одного расчёта.
 * Отрицательный итог — исключений больше, чем добавлений («уменьшение договора»).
 */
function resolveAddendumSlotNetTotalRub(
  slot: PackageFormData['addendumSlots'][number] | undefined
): number | null {
  const additional = slot?.snapshot?.total;
  const excluded = slot?.excludedSnapshot?.total;
  const hasAdditional = typeof additional === 'number' && Number.isFinite(additional);
  const hasExcluded = typeof excluded === 'number' && Number.isFinite(excluded);
  if (!hasAdditional && !hasExcluded) return null;
  return (hasAdditional ? (additional as number) : 0) - (hasExcluded ? (excluded as number) : 0);
}

/** Целые рубли; «−0» — это 0 (иначе итог 0 показывается как отрицательный). */
function toWholeRubles(value: number): number {
  const rounded = roundMoneyToWholeRubles(value);
  return rounded === 0 ? 0 : rounded;
}

/**
 * Итог слота Д/с «Ремонта»/«Мебели»: (доп. работы − непроводимые) со скидкой —
 * целыми рублями, как «Итого по смете» в печати Д/с. Скидка — только к доплате
 * (net > 0), «уменьшение договора» (net < 0) проходит как есть.
 *
 * Копейки не остаются в модели оплат: клиент платит сумму из подписанного Д/с
 * (целые рубли), и остаток сходится в ровно 0 — иначе Д/с «1 153,50» в печати
 * равно 1 154 ₽, и ни 1153, ни 1154 не закрывают его. null — расчётов в слоте нет.
 */
function resolveRepairLikeAddendumSlotTotalRub(
  form: PackageFormData,
  slotIndex0: number
): number | null {
  const rawTotal = resolveAddendumSlotNetTotalRub(form.addendumSlots[slotIndex0]);
  if (rawTotal == null) return null;
  if (rawTotal < 0) return toWholeRubles(rawTotal);
  // Скидка Д/с замещает договорную (INHERIT → договорная).
  const slotDiscountPct = resolveAddendumSlotDiscount(form, slotIndex0).percent;
  return toWholeRubles(applyPackageContractDiscountToAmount(rawTotal, slotDiscountPct));
}

/**
 * Итог слота Д/с продуктовых направлений: строки «Изменений в Спецификации» +
 * счёт-заказ за вычетом исключённого (со скидкой) — целыми рублями, как «Итого
 * по дополнительному соглашению» в печати. Считаем и без прикреплённых расчётов —
 * Д/с может состоять только из вручную заполненной спецификации.
 */
function resolveProductAddendumSlotTotalRub(
  form: PackageFormData,
  slotIndex0: number
): number | null {
  const slot = form.addendumSlots[slotIndex0];
  if (!slot || !windowsAddendumSlotHasAnyPrintContent(slot)) return null;
  const grand = computeWindowsAddendumTotals({
    slot,
    accountAdditionalTotal: slot.snapshot?.total ?? 0,
    accountExcludedTotal: slot.excludedSnapshot?.total ?? 0,
    contractDiscountPercent: form.contract.discountPercent,
  }).grandTotal;
  return Number.isFinite(grand) ? toWholeRubles(grand) : null;
}

/** Итог слота Д/с для сводки оплат и списка договоров (по виду пакета); null — данных в слоте нет. */
export function computePackageAddendumSlotTotalRub(
  form: PackageFormData,
  slotIndex0: number,
  packageKind: ContractDocumentPackageKind = 'REPAIR'
): number | null {
  return isProductDirectionPackageKind(packageKind)
    ? resolveProductAddendumSlotTotalRub(form, slotIndex0)
    : resolveRepairLikeAddendumSlotTotalRub(form, slotIndex0);
}

/**
 * Оценка «сколько всего должны заплатить» по ремонтоподобной форме:
 * основной договор + сметы доп. соглашений по открытым слотам.
 */
function computeRepairLikePayableBreakdown(form: PackageFormData): PackagePayableBreakdown {
  const mainContractRub = parseRubAmountString(form.contract.totalAmount);
  const addendumTotalsRub: PackagePayableBreakdown['addendumTotalsRub'] = [];
  const count = clampPackageAddendumSlotCount(form.addendumSlotCount);
  let addendumSumKnown = 0;
  for (let i = 0; i < count; i++) {
    const totalRub = resolveRepairLikeAddendumSlotTotalRub(form, i);
    addendumTotalsRub.push({ slotIndex1: i + 1, totalRub });
    if (totalRub != null) {
      addendumSumKnown += totalRub;
    }
  }
  /** Итого: стоимость основного договора + суммы по Д/с, где в пакете уже есть смета (остальные слоты не увеличивают итог). */
  const grandTotalRub = mainContractRub != null ? mainContractRub + addendumSumKnown : null;
  return { mainContractRub, addendumTotalsRub, grandTotalRub };
}

/** Сводка к оплате для пакета «Окна»: изделия + работы + доп. соглашения с расчётами. */
export function computeProductPayableBreakdown(form: PackageFormData): PackagePayableBreakdown {
  const breakdown = computeProductContractCostBreakdown(form);
  const mainContractRub = breakdown.totalAmount > 0 ? breakdown.totalAmount : null;
  const addendumTotalsRub: PackagePayableBreakdown['addendumTotalsRub'] = [];
  const count = clampPackageAddendumSlotCount(form.addendumSlotCount);
  let addendumSumKnown = 0;
  for (let i = 0; i < count; i++) {
    // Итог Д/с «Окна» = строки «Изменений в Спецификации» + счёт-заказ за вычетом
    // исключённого (со скидкой договора), целыми рублями — как в печати.
    const totalRub = resolveProductAddendumSlotTotalRub(form, i);
    addendumTotalsRub.push({ slotIndex1: i + 1, totalRub });
    if (totalRub != null) {
      addendumSumKnown += totalRub;
    }
  }
  const grandTotalRub = mainContractRub != null ? mainContractRub + addendumSumKnown : null;
  return { mainContractRub, addendumTotalsRub, grandTotalRub };
}

/** К оплате по пакету «Мебель»: сумма включённых ног + Д/с. */
export function computeFurniturePayableBreakdown(form: PackageFormData): PackagePayableBreakdown {
  const furniture = form.furniture;
  const furnitureLegs: PackageFurnitureLegPayable[] = [];
  let legsSum = 0;
  let hasAnyLegTotal = false;

  const pushLeg = (legId: FurniturePackageLegId, enabled: boolean) => {
    if (!enabled || !furniture) return;
    const leg = furniture[legId];
    const totalRub = parseRubAmountString(leg.contract.totalAmount);
    const recommendedPrepaymentRub = parseRubAmountString(leg.contract.recommendedPrepayment);
    furnitureLegs.push({
      legId,
      label: FURNITURE_LEG_LABEL[legId],
      totalRub,
      recommendedPrepaymentRub,
    });
    if (totalRub != null) {
      legsSum += totalRub;
      hasAnyLegTotal = true;
    }
  };

  pushLeg('manufacture', true);
  pushLeg('montage', furniture?.montage?.enabled === true);
  pushLeg('appliances', furniture?.appliances?.enabled === true);

  const mainContractRub = hasAnyLegTotal ? legsSum : null;
  const addendumTotalsRub: PackagePayableBreakdown['addendumTotalsRub'] = [];
  const count = clampPackageAddendumSlotCount(form.addendumSlotCount);
  let addendumSumKnown = 0;
  for (let i = 0; i < count; i++) {
    const totalRub = resolveRepairLikeAddendumSlotTotalRub(form, i);
    addendumTotalsRub.push({ slotIndex1: i + 1, totalRub });
    if (totalRub != null) {
      addendumSumKnown += totalRub;
    }
  }
  const grandTotalRub = mainContractRub != null ? mainContractRub + addendumSumKnown : null;
  return { mainContractRub, addendumTotalsRub, grandTotalRub, furnitureLegs };
}

export function computePackagePayableBreakdown(
  form: PackageFormData,
  packageKind: ContractDocumentPackageKind = 'REPAIR'
): PackagePayableBreakdown {
  if (isFurnitureLikePackageKind(packageKind)) {
    return computeFurniturePayableBreakdown(form);
  }
  if (isProductDirectionPackageKind(packageKind)) {
    return computeProductPayableBreakdown(form);
  }
  return computeRepairLikePayableBreakdown(form);
}
