/**
 * Скидки договора и Д/с — порт фронтендового `platform/form/packageContractDiscount.ts`
 * (`resolveContractDiscount`, `resolveAddendumSlotDiscount`, `applyPackageContractDiscountToAmount`).
 * Единственный расчёт для списка договоров, конвейера оплат и начислений мастерам:
 * раньше три копии (две на бэке) расходились в базе рублёвой скидки.
 * Изменения формул — синхронно с фронтендом; паритет закреплён фикстурами
 * `parity-fixtures/contract-discount.json` (тесты на обеих сторонах).
 */

type DiscountFields = {
  discountPercent?: unknown;
  discountType?: unknown;
  discountAmount?: unknown;
};

type SnapshotLike = { total?: unknown } | null | undefined;

/** База рублёвой скидки — итог сметы без скидки; только положительное конечное число, иначе null. */
export function discountBaseTotal(snapshot: SnapshotLike): number | null {
  const raw = snapshot?.total;
  return typeof raw === 'number' && Number.isFinite(raw) && raw > 0 ? raw : null;
}

/** Неотрицательное число из поля формы («5», «5,5», «1 000»); пусто/мусор/отрицательное → 0. */
export function parseNonNegativeNumber(raw: unknown): number {
  if (typeof raw === 'number') return Number.isFinite(raw) && raw >= 0 ? raw : 0;
  if (typeof raw !== 'string') return 0;
  const normalized = raw.trim().replace(/\s+/g, '').replace(',', '.');
  if (!normalized) return 0;
  const parsed = Number(normalized);
  if (!Number.isFinite(parsed) || parsed < 0) return 0;
  return parsed;
}

/** Процент скидки из поля формы: 0…100, пусто и нечисло → 0. */
export function parseContractDiscountPercent(raw: unknown): number {
  return Math.min(100, parseNonNegativeNumber(raw));
}

/** Сумма скидки в рублях из поля формы: ≥ 0; пусто/мусор → 0. */
export function parseDiscountAmountRub(raw: unknown): number {
  return parseNonNegativeNumber(raw);
}

/** Эффективный % из рублёвой скидки и базы: рубли ≥ базы → 100; пустая база → 0. */
export function deriveDiscountPercentFromAmount(
  amountRub: number,
  baseTotal: number | null,
): number {
  if (!Number.isFinite(amountRub) || amountRub <= 0) return 0;
  if (baseTotal == null || !Number.isFinite(baseTotal) || baseTotal <= 0) return 0;
  return Math.min(100, (amountRub / baseTotal) * 100);
}

/** Денежный фактор скидки: 0…1, процент за пределами 0…100 обрезается. */
export function contractDiscountMoneyFactor(discountPercent: number): number {
  const p = Math.min(100, Math.max(0, discountPercent));
  return Math.max(0, 1 - p / 100);
}

/** Сумма со скидкой; отрицательная база → 0. */
export function applyContractDiscountToAmount(amount: number, discountPercent: number): number {
  if (!Number.isFinite(amount) || amount < 0) return 0;
  return amount * contractDiscountMoneyFactor(discountPercent);
}

/**
 * Эффективная скидка договора, %: режим «рубли» пересчитывается от итога сметы
 * (база — только `snapshot.total`, как на фронте), иначе поле %.
 */
export function resolveContractDiscountPercent(
  contract: DiscountFields | null | undefined,
  estimateSnapshot: SnapshotLike,
): number {
  if (contract?.discountType === 'AMOUNT') {
    return deriveDiscountPercentFromAmount(
      parseDiscountAmountRub(contract.discountAmount),
      discountBaseTotal(estimateSnapshot),
    );
  }
  return parseContractDiscountPercent(contract?.discountPercent);
}

/** Эффективная скидка договора из formData (блок `contract` + итог сметы `estimate.snapshot.total`). */
export function resolveContractDiscountPercentFromForm(formData: Record<string, unknown>): number {
  const contract =
    formData.contract && typeof formData.contract === 'object'
      ? (formData.contract as DiscountFields)
      : null;
  const estimate =
    formData.estimate && typeof formData.estimate === 'object'
      ? (formData.estimate as { snapshot?: SnapshotLike })
      : null;
  return resolveContractDiscountPercent(contract, estimate?.snapshot);
}

/**
 * Скидка Д/с, %: своя (рубли — от итога работ Д/с, процент — поле) замещает договорную,
 * иначе (INHERIT / Д/с нет) — договорная.
 */
export function resolveAddendumSlotDiscountPercent(
  slot: (DiscountFields & { snapshot?: SnapshotLike }) | null | undefined,
  contractDiscountPct: number,
): number {
  if (!slot) return contractDiscountPct;
  if (slot.discountType === 'AMOUNT') {
    return deriveDiscountPercentFromAmount(
      parseDiscountAmountRub(slot.discountAmount),
      discountBaseTotal(slot.snapshot),
    );
  }
  if (slot.discountType === 'PERCENT') {
    return parseContractDiscountPercent(slot.discountPercent);
  }
  return contractDiscountPct;
}
