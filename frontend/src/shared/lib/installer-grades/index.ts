/**
 * Разряд мастера в договоре — «значение на дату», как ставки в расчёте з/п.
 *
 * Заказ-наряд договора считает разряд, действовавший на дату прикрепления мастера к договору
 * в заказ-наряде (`installerAttachedAt`). Для старых назначений, где дата прикрепления не
 * записана, — на дату создания самой ранней ведомости мастера по этому договору, а если
 * ведомостей не было — на дату договора. Поэтому смена разряда в справочнике не пересчитывает
 * ранее прикреплённых мастеров. Для отдельного договора разряд можно переопределить
 * (`installerGradeOverrides`) — переопределение приоритетнее справочника.
 * Изменения — синхронно с бэкендом (installer-settlements/installer-grade-resolver.ts).
 */
import {
  type EffectivePeriod,
  findPeriodOn,
  getMoscowTodayIso,
  sortPeriods,
} from '../effective-periods';

export type InstallerGradePeriod = EffectivePeriod & { id: string; grade: string };

/** Откуда в договоре взят разряд мастера. */
export type InstallerGradeSource = 'override' | 'attached' | 'sheet' | 'contract';

/** Данные договора, по которым берётся разряд мастера (часть PackageFormData). */
export type InstallerGradeFormData = {
  contract?: { date?: string | null } | null;
  contractConcludedAt?: string | null;
  /** Даты прикрепления мастеров к заказ-наряду: id мастера → «ГГГГ-ММ-ДД». */
  installerAttachedAt?: Record<string, string> | null;
  /** Разряд мастеров, переопределённый для договора: id мастера → разряд. */
  installerGradeOverrides?: Record<string, string> | null;
};

export type ResolvedInstallerGrade = {
  /** Разряд («5 разряд») — из переопределения или справочника. */
  grade: string;
  source: InstallerGradeSource;
  /** Дата справочника, на которой взят разряд (для переопределения — дата прикрепления). */
  anchorDate: string;
};

type GradeCarrier = { id: string; gradePeriods?: InstallerGradePeriod[] | null };

/** Разряды, которые можно установить мастеру для отдельного договора. */
export const INSTALLER_GRADE_OVERRIDE_OPTIONS: ReadonlyArray<{ value: string; label: string }> = [
  { value: '4 разряд', label: '4 разряд' },
  { value: '5 разряд', label: '5 разряд' },
  { value: '6 разряд', label: '6 разряд' },
];

const ISO_DATE = /^\d{4}-\d{2}-\d{2}$/;

/** «дд.мм.гггг», «дд-мм-гггг», ISO-префикс → «ГГГГ-ММ-ДД»; по частям даты, без сдвига пояса. */
export function parseContractDateIso(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const text = raw.trim();
  if (!text) return null;
  const iso = /^(\d{4})-(\d{2})-(\d{2})(?:T|\s|$)/.exec(text);
  const dmyDot = /^(\d{2})\.(\d{2})\.(\d{4})$/.exec(text);
  const dmyDash = /^(\d{2})-(\d{2})-(\d{4})$/.exec(text);
  const match = iso ?? dmyDot ?? dmyDash;
  if (!match) return null;
  const [, a, b, c] = match;
  const [year, month, day] = iso ? [a, b, c] : [c, b, a];
  if (Number(month) < 1 || Number(month) > 12 || Number(day) < 1 || Number(day) > 31) {
    return null;
  }
  return `${year}-${month}-${day}`;
}

/** Запасная дата: дата договора → дата подписания → сегодня (Москва). */
export function contractGradeAnchorIso(form: InstallerGradeFormData): string {
  return (
    parseContractDateIso(form.contract?.date) ??
    parseContractDateIso(form.contractConcludedAt) ??
    getMoscowTodayIso()
  );
}

/** Разряд справочника на дату: непрерывная шкала — до первого периода первый, после последнего последний. */
export function installerGradeOn(
  periods: InstallerGradePeriod[] | null | undefined,
  isoDate: string
): string | null {
  const sorted = sortPeriods(periods ?? []);
  const first = sorted[0];
  if (!first) return null;
  const exact = findPeriodOn(sorted, isoDate);
  if (exact) return exact.grade;
  const last = sorted[sorted.length - 1];
  return first.dateFrom !== null && first.dateFrom > isoDate ? first.grade : (last?.grade ?? null);
}

function dateMap(raw: unknown): Record<string, string> {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, string>)
    : {};
}

function isIsoDate(value: unknown): value is string {
  return typeof value === 'string' && ISO_DATE.test(value);
}

/** Дата, на которой договор берёт разряд мастера: прикрепление → самая ранняя ведомость → дата договора. */
export function installerGradeAnchor(
  form: InstallerGradeFormData,
  installerId: string,
  /** Даты самых ранних ведомостей мастеров по договору (id мастера → «ГГГГ-ММ-ДД»). */
  sheetDates?: Record<string, string> | null
): { date: string; source: Exclude<InstallerGradeSource, 'override'> } {
  const attachedOn = dateMap(form.installerAttachedAt)[installerId];
  if (isIsoDate(attachedOn)) return { date: attachedOn, source: 'attached' };
  const sheetDate = dateMap(sheetDates)[installerId];
  if (isIsoDate(sheetDate)) return { date: sheetDate, source: 'sheet' };
  return { date: contractGradeAnchorIso(form), source: 'contract' };
}

/**
 * Разряд мастера в этом договоре: переопределение для договора, иначе разряд справочника
 * на дату прикрепления. null — у мастера нет истории разряда и переопределения
 * (строки считаются по разряду из поля заказ-наряда).
 */
export function resolveInstallerGrade(params: {
  installer: GradeCarrier;
  form: InstallerGradeFormData;
  sheetDates?: Record<string, string> | null;
}): ResolvedInstallerGrade | null {
  const { installer, form } = params;
  const anchor = installerGradeAnchor(form, installer.id, params.sheetDates);
  const override = dateMap(form.installerGradeOverrides)[installer.id];
  if (typeof override === 'string' && override.trim()) {
    return { grade: override.trim(), source: 'override', anchorDate: anchor.date };
  }
  const grade = installerGradeOn(installer.gradePeriods, anchor.date);
  return grade ? { grade, source: anchor.source, anchorDate: anchor.date } : null;
}

/**
 * Мастер справочника таким, каким он считается в договоре: `grade` — разряд на дату
 * прикрепления (или переопределённый для договора). Без истории разряда — как в справочнике
 * (у товарных направлений разряд не используется).
 */
export function installerForContract<T extends GradeCarrier & { grade: string }>(
  installer: T,
  form: InstallerGradeFormData,
  sheetDates?: Record<string, string> | null
): T {
  const resolved = resolveInstallerGrade({ installer, form, sheetDates });
  return resolved ? { ...installer, grade: resolved.grade } : installer;
}

/** Разряд, действующий на сегодня, — для колонки «Разряд» справочника. */
export function currentInstallerGrade(
  periods: InstallerGradePeriod[] | null | undefined,
  todayIso: string = getMoscowTodayIso()
): string | null {
  return installerGradeOn(periods, todayIso);
}

/** Ближайшее будущее изменение разряда: период с датой начала в будущем. */
export function upcomingInstallerGrade(
  periods: InstallerGradePeriod[] | null | undefined,
  todayIso: string = getMoscowTodayIso()
): InstallerGradePeriod | null {
  return sortPeriods(periods ?? []).find((period) => (period.dateFrom ?? '') > todayIso) ?? null;
}
