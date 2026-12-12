import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import { moscowDateIso, parseIsoDateOrNull } from '../../../common/utils/effective-periods.helper';
import { parseContractDateParts } from '../form/signing-date-rule';
import { PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT } from '../list-pipeline/package-list-pipeline-status';
import { DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT } from '../repair-contract-work-period';

/**
 * Настройки расчётов по договорам направления (наценка и налог заказ-наряда, цена угла, порог
 * оплаты Акта начала работ) с моментом начала действия — чистые функции выбора значения
 * «на момент» (чтение и запись — в contract-calc-settings.service.ts).
 *
 * Подписанный договор берёт значения на момент подписания, черновик — действующие сейчас.
 * Поэтому смена настроек не пересчитывает заключённые договоры, оплаты по ним и зарплаты.
 */

/** Значения периода «как хранятся»: null — не задано (действует значение по умолчанию). */
export type ContractCalcSettingsRawValues = {
  /** Наценка заказ-наряда товарного направления (Окна/Двери/Жалюзи/Потолки), %. */
  windowsWorkOrderMarkupPercent: number | null;
  /** Стоимость одного угла в заказ-наряде потолков, ₽ (CEILINGS). */
  ceilingsWorkOrderCornerPrice: number | null;
  /** Наценка заказ-наряда по ремонту, % (REPAIR). */
  repairWorkOrderMarkupPercent: number | null;
  /** Налог заказ-наряда по ремонту, % (REPAIR). */
  repairWorkOrderTaxPercent: number | null;
  /** Минимальная оплата для Акта начала работ по ремонту, % (REPAIR). */
  repairWorkStartMinPayPercent: number | null;
};

/** Значения периода с подставленными значениями по умолчанию (как считалось до истории настроек). */
export type ContractCalcSettings = {
  windowsWorkOrderMarkupPercent: number;
  ceilingsWorkOrderCornerPrice: number | null;
  repairWorkOrderMarkupPercent: number | null;
  repairWorkOrderTaxPercent: number | null;
  repairWorkStartMinPayPercent: number;
};

export type ContractCalcSettingsPeriodLike = ContractCalcSettingsRawValues & {
  kind: ContractDocumentPackageKind;
  /** Момент, с которого период действует; действует до начала следующего. */
  dateFrom: Date;
};

/** Строка истории настроек направления. */
export type ContractCalcSettingsHistoryItem = {
  id: string;
  /** Момент начала действия, ISO. */
  dateFrom: string;
  /** PAST — уже заменён следующим; ACTIVE — действует сейчас; FUTURE — запланирован и ещё не начался. */
  status: 'PAST' | 'ACTIVE' | 'FUTURE';
  /** Когда и кто сохранил период. */
  createdAt: string | null;
  changedByName: string | null;
} & ContractCalcSettings;

export const CONTRACT_CALC_SETTINGS_VALUE_KEYS = [
  'windowsWorkOrderMarkupPercent',
  'ceilingsWorkOrderCornerPrice',
  'repairWorkOrderMarkupPercent',
  'repairWorkOrderTaxPercent',
  'repairWorkStartMinPayPercent',
] as const satisfies ReadonlyArray<keyof ContractCalcSettingsRawValues>;

/** Начало учёта: с этого момента действует первый период («с начала учёта»). */
export const CONTRACT_CALC_SETTINGS_EPOCH = new Date(Date.UTC(1970, 0, 1, 0, 0, 0));

/** Москва (часовой пояс учёта) круглый год UTC+3. */
const MOSCOW_OFFSET_MS = 3 * 60 * 60 * 1000;

/** Целый процент 0…100; иначе — запасное значение. */
function clampPercent(raw: number | null | undefined, fallback: number): number {
  if (raw == null || !Number.isFinite(raw) || raw < 0 || raw > 100) return fallback;
  return Math.trunc(raw);
}

/** Неотрицательное целое (цена угла); иначе null. */
function nonNegativeIntOrNull(raw: number | null | undefined): number | null {
  if (raw == null || !Number.isFinite(raw) || raw < 0) return null;
  return Math.trunc(raw);
}

/** Порог оплаты Акта начала работ: 1–100; null/некорректное — 70 (как clampRepairWorkStartMinPayPct). */
function clampRepairWorkStartMinPayPct(raw: number | null | undefined): number {
  const pct = clampPercent(raw, PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT);
  return pct >= 1 ? pct : PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT;
}

/** Значения периода с подставленными значениями по умолчанию; периода нет — все значения по умолчанию. */
export function normalizeContractCalcSettings(
  raw: Partial<ContractCalcSettingsRawValues> | null | undefined,
): ContractCalcSettings {
  return {
    windowsWorkOrderMarkupPercent: clampPercent(
      raw?.windowsWorkOrderMarkupPercent,
      DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT,
    ),
    ceilingsWorkOrderCornerPrice: nonNegativeIntOrNull(raw?.ceilingsWorkOrderCornerPrice),
    repairWorkOrderMarkupPercent: nonNegativeIntOrNull(raw?.repairWorkOrderMarkupPercent),
    repairWorkOrderTaxPercent: nonNegativeIntOrNull(raw?.repairWorkOrderTaxPercent),
    repairWorkStartMinPayPercent: clampRepairWorkStartMinPayPct(raw?.repairWorkStartMinPayPercent),
  };
}

/** Значения периода (без момента начала) — как хранятся. */
export function contractCalcSettingsValuesOf(
  period: Partial<ContractCalcSettingsRawValues> | null | undefined,
): ContractCalcSettingsRawValues {
  const numberOrNull = (raw: unknown): number | null =>
    typeof raw === 'number' && Number.isFinite(raw) ? raw : null;
  return {
    windowsWorkOrderMarkupPercent: numberOrNull(period?.windowsWorkOrderMarkupPercent),
    ceilingsWorkOrderCornerPrice: numberOrNull(period?.ceilingsWorkOrderCornerPrice),
    repairWorkOrderMarkupPercent: numberOrNull(period?.repairWorkOrderMarkupPercent),
    repairWorkOrderTaxPercent: numberOrNull(period?.repairWorkOrderTaxPercent),
    repairWorkStartMinPayPercent: numberOrNull(period?.repairWorkStartMinPayPercent),
  };
}

/** Значения нового периода: переданные в patch поля поверх base, остальные — как в base. */
export function mergeContractCalcSettingsValues(
  base: Partial<ContractCalcSettingsRawValues> | null | undefined,
  patch: Partial<ContractCalcSettingsRawValues>,
): ContractCalcSettingsRawValues {
  const values = contractCalcSettingsValuesOf(base);
  for (const key of CONTRACT_CALC_SETTINGS_VALUE_KEYS) {
    const patchValue = patch[key];
    if (patchValue !== undefined) values[key] = patchValue;
  }
  return values;
}

/** Периоды направления по времени начала. */
export function sortContractCalcSettingsPeriods<T extends { dateFrom: Date }>(periods: T[]): T[] {
  return [...periods].sort((a, b) => a.dateFrom.getTime() - b.dateFrom.getTime());
}

/** Период, действующий на момент: последний из начавшихся не позже момента (до первого — нет периода). */
export function contractCalcSettingsPeriodAt<T extends { dateFrom: Date }>(
  sortedPeriods: T[],
  at: Date,
): T | null {
  let found: T | null = null;
  for (const period of sortedPeriods) {
    if (period.dateFrom.getTime() > at.getTime()) break;
    found = period;
  }
  return found;
}

/** Настройки направления на момент (периоды — по времени начала). */
export function resolveContractCalcSettingsAt(
  sortedPeriods: ContractCalcSettingsPeriodLike[],
  at: Date,
): ContractCalcSettings {
  return normalizeContractCalcSettings(contractCalcSettingsPeriodAt(sortedPeriods, at));
}

/** Момент подписания договора из formData (ISO); нет или некорректен — null. */
function contractConcludedMoment(formData: Record<string, unknown> | null): Date | null {
  const raw = formData?.contractConcludedAt;
  if (typeof raw !== 'string' || !raw.trim()) return null;
  const at = new Date(raw.trim());
  return Number.isFinite(at.getTime()) ? at : null;
}

function plainObject(value: unknown): Record<string, unknown> | null {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : null;
}

/** Начало дня по Москве. */
function moscowDayStart(parts: { year: number; month: number; day: number }): Date {
  return new Date(Date.UTC(parts.year, parts.month - 1, parts.day) - MOSCOW_OFFSET_MS);
}

/** Данные договора, по которым выбирается момент настроек. */
export type ContractCalcSettingsPackageLike = {
  kind: ContractDocumentPackageKind;
  status: ContractDocumentPackageStatus | null | undefined;
  formData: unknown;
  createdAt: Date | null;
};

/**
 * Момент, на который договор берёт настройки расчётов: подписанный — момент подписания
 * (`contractConcludedAt`; у старых договоров без метки — дата договора, затем дата создания пакета),
 * черновик и отказ — сейчас.
 */
export function contractCalcSettingsAnchor(
  pkg: Pick<ContractCalcSettingsPackageLike, 'status' | 'formData'> & {
    createdAt?: Date | null;
  },
  now: Date = new Date(),
): Date {
  if (pkg.status !== ContractDocumentPackageStatus.CONTRACT_CONCLUDED) return now;
  const formData = plainObject(pkg.formData);
  const concludedAt = contractConcludedMoment(formData);
  if (concludedAt) return concludedAt;
  const contractDate = parseContractDateParts(plainObject(formData?.contract)?.date);
  if (contractDate) return moscowDayStart(contractDate);
  return pkg.createdAt ?? now;
}

/**
 * Момент начала действия сохраняемых значений: дата не задана или сегодняшняя — сейчас
 * (договоры, подписанные сегодня до сохранения, остаются по прежним значениям); будущая дата —
 * её начало по Москве. Прошедшая дата — ошибка: настройки задним числом не меняются.
 */
export function resolveContractCalcSettingsApplyMoment(
  applyFromDate: string | null | undefined,
  now: Date = new Date(),
): Date {
  const date = parseIsoDateOrNull(applyFromDate ?? undefined);
  if (!date) return now;
  const dateIso = moscowDateIso(date);
  const todayIso = moscowDateIso(now);
  if (dateIso < todayIso) {
    throw new Error(
      'Прошедшую дату выбрать нельзя: настройки не меняются задним числом — договоры, подписанные раньше, считаются по прежним значениям.',
    );
  }
  if (dateIso === todayIso) return now;
  return moscowDayStart({
    year: date.getUTCFullYear(),
    month: date.getUTCMonth() + 1,
    day: date.getUTCDate(),
  });
}

/**
 * История направления — от новых к старым: значения периода, момент начала
 * и статус относительно now (действующий — ровно один, первый из начавшихся).
 */
export function contractCalcSettingsHistory(
  periods: Array<
    ContractCalcSettingsPeriodLike & {
      id: string;
      createdAt?: Date | null;
      changedBy?: { firstName: string | null; lastName: string | null } | null;
    }
  >,
  now: Date = new Date(),
): ContractCalcSettingsHistoryItem[] {
  let activeFound = false;
  return sortContractCalcSettingsPeriods(periods)
    .reverse()
    .map((period) => {
      const status = period.dateFrom.getTime() > now.getTime() ? 'FUTURE' : 'ACTIVE';
      const item: ContractCalcSettingsHistoryItem = {
        id: period.id,
        dateFrom: period.dateFrom.toISOString(),
        status,
        createdAt: period.createdAt?.toISOString() ?? null,
        changedByName:
          [period.changedBy?.lastName, period.changedBy?.firstName]
            .filter((part) => typeof part === 'string' && part.trim())
            .join(' ') || null,
        ...normalizeContractCalcSettings(period),
      };
      if (status === 'ACTIVE') {
        if (activeFound) item.status = 'PAST';
        activeFound = true;
      }
      return item;
    });
}

/** Настройки расчётов по направлениям: значения «на момент» по истории периодов. */
export class ContractCalcSettingsResolver {
  private readonly periodsByKind = new Map<
    ContractDocumentPackageKind,
    ContractCalcSettingsPeriodLike[]
  >();

  constructor(periods: ContractCalcSettingsPeriodLike[]) {
    for (const period of periods) {
      const list = this.periodsByKind.get(period.kind);
      if (list) list.push(period);
      else this.periodsByKind.set(period.kind, [period]);
    }
    for (const [kind, list] of this.periodsByKind) {
      this.periodsByKind.set(kind, sortContractCalcSettingsPeriods(list));
    }
  }

  /** История направления по времени начала. */
  history(kind: ContractDocumentPackageKind): ContractCalcSettingsPeriodLike[] {
    return this.periodsByKind.get(kind) ?? [];
  }

  /** Значения направления на момент. */
  at(kind: ContractDocumentPackageKind, moment: Date): ContractCalcSettings {
    return resolveContractCalcSettingsAt(this.history(kind), moment);
  }

  /** Значения для договора: подписанный — на момент подписания, черновик — действующие сейчас. */
  forPackage(pkg: ContractCalcSettingsPackageLike, now: Date = new Date()): ContractCalcSettings {
    return this.at(pkg.kind, contractCalcSettingsAnchor(pkg, now));
  }
}
