import { stableStringify } from '@/shared/lib/effective-periods';

import type { PackageFormData } from '../form/types';

/** Поля блока contract, которые пересчитываются вместе с осн. сметой. */
const ESTIMATE_MONEY_CONTRACT_FIELDS: ReadonlyArray<keyof PackageFormData['contract']> = [
  'totalAmount',
  'totalAmountWords',
  'recommendedPrepayment',
  'discountType',
  'discountPercent',
  'discountAmount',
];

/** Осн. смета и суммы договора зафиксированы (договор подписан): не пересобираются из расчётов. */
export function isPackageEstimateFrozen(form: Pick<PackageFormData, 'estimateFrozenAt'>): boolean {
  return (form.estimateFrozenAt ?? '').trim() !== '';
}

/** Ставит маркер фиксации осн. сметы (`frozenAtIso` — момент фиксации). */
export function markPackageEstimateFrozen(
  form: PackageFormData,
  frozenAtIso: string
): PackageFormData {
  return { ...form, estimateFrozenAt: frozenAtIso };
}

/**
 * Пересчёт сметы из расчётов ничего не меняет в пакете: сама смета (состав расчётов, снимок,
 * примечание) и зависящие от неё суммы договора совпадают. Так проверяем, что фиксация старого
 * подписанного договора ничего в нём не меняет; сравнение не зависит от порядка ключей в JSON.
 */
export function packageEstimateRecomputeChangesNothing(
  before: PackageFormData,
  after: PackageFormData
): boolean {
  if (stableStringify(before.estimate) !== stableStringify(after.estimate)) return false;
  return ESTIMATE_MONEY_CONTRACT_FIELDS.every(
    (field) => (before.contract[field] ?? '') === (after.contract[field] ?? '')
  );
}
