/**
 * Фиксация осн. сметы подписанного договора: с момента подписания осн. смета и суммы договора
 * не пересобираются из расчётов — смена расчёта не меняет подписанный договор, оплаты и зарплаты.
 * Маркер `estimateFrozenAt` в formData; при загрузке пакета его читает редактор
 * (зеркало — `platform/form/estimateFreeze.ts` на фронтенде).
 */

export const ESTIMATE_FROZEN_AT_KEY = 'estimateFrozenAt';

/** Ставит момент фиксации, если его ещё нет. */
export function withFrozenPackageEstimate<T extends Record<string, unknown>>(
  formData: T,
  frozenAt: Date = new Date(),
): T {
  const current = formData[ESTIMATE_FROZEN_AT_KEY];
  if (typeof current === 'string' && current.trim()) return formData;
  return { ...formData, [ESTIMATE_FROZEN_AT_KEY]: frozenAt.toISOString() };
}
