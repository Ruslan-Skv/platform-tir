import { PrismaService } from '../../database/prisma.service';
import {
  type EffectivePeriod,
  continuousPeriodOn,
  moscowDateIso,
  sortPeriods,
} from '../../common/utils/effective-periods.helper';
import { parseContractDateParts } from '../contract-document-packages/form/signing-date-rule';

/**
 * Разряд мастера «на дату» — как ставки в расчёте з/п: периоды разряда грузятся один раз,
 * далее выбор по дате без обращений к БД.
 *
 * Заказ-наряд договора считает разряд, действовавший на дату прикрепления мастера к договору
 * в заказ-наряде (formData.installerAttachedAt). Для старых назначений, где дата прикрепления
 * не записана, — на дату создания самой ранней ведомости мастера по этому договору, а если
 * ведомостей не было — на дату договора. Поэтому смена разряда в справочнике не пересчитывает
 * ранее прикреплённых мастеров. Для отдельного договора разряд мастера можно переопределить
 * (formData.installerGradeOverrides) — переопределение приоритетнее справочника.
 * Изменения — синхронно с фронтендом (shared/lib/installer-grades).
 */

/** Ключ formData пакета: даты прикрепления мастеров к заказ-наряду (id мастера → «ГГГГ-ММ-ДД»). */
export const INSTALLER_ATTACHED_AT_KEY = 'installerAttachedAt';

/** Ключ formData пакета: разряд мастеров, установленный для этого договора (id мастера → разряд). */
export const INSTALLER_GRADE_OVERRIDES_KEY = 'installerGradeOverrides';

export type InstallerGradePeriodRow = EffectivePeriod & { installerId: string; grade: string };

/** Откуда взята дата, на которую договор берёт разряд мастера. */
export type InstallerGradeAnchorSource = 'attached' | 'sheet' | 'contract';

/** «ГГГГ-ММ-ДД» → UTC-полночь (в таком виде Prisma отдаёт колонки DATE); null — дата кривая. */
function utcDateOf(isoDate: string): Date | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(isoDate)) return null;
  const date = new Date(`${isoDate}T00:00:00.000Z`);
  return Number.isNaN(date.getTime()) ? null : date;
}

function formRecord(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

function partsToIso(parts: { year: number; month: number; day: number }): string {
  return [
    String(parts.year).padStart(4, '0'),
    String(parts.month).padStart(2, '0'),
    String(parts.day).padStart(2, '0'),
  ].join('-');
}

/** Дата прикрепления мастера к заказ-наряду договора; null — не записана (старые договоры). */
export function installerAttachedOnIso(formData: unknown, installerId: string): string | null {
  const raw = formRecord(formRecord(formData)[INSTALLER_ATTACHED_AT_KEY])[installerId];
  return typeof raw === 'string' && utcDateOf(raw) ? raw : null;
}

/**
 * Дата договора (дд.мм.гггг или ISO), иначе дата подписания (contractConcludedAt), иначе
 * сегодня — последний запасной вариант, когда нет ни прикрепления, ни ведомости.
 */
export function contractGradeAnchorIso(formData: unknown): string {
  const form = formRecord(formData);
  const contractParts = parseContractDateParts(formRecord(form.contract).date);
  if (contractParts) return partsToIso(contractParts);
  const concludedParts = parseContractDateParts(form.contractConcludedAt);
  if (concludedParts) return partsToIso(concludedParts);
  return moscowDateIso(new Date());
}

function sheetDateKey(installerId: string, packageId: string): string {
  return `${installerId}|${packageId}`;
}

/**
 * Самые ранние ведомости мастеров по договорам: «installerId|packageId» → дата создания
 * («ГГГГ-ММ-ДД», Москва). Берутся только ведомости по указанным договорам — иначе расчёт
 * списка тянул бы все ведомости базы. Удалённые ошибочные ведомости не считаются.
 */
export async function loadInstallerSheetDates(
  prisma: PrismaService,
  packageIds?: readonly string[],
): Promise<Map<string, string>> {
  const wanted = packageIds ? new Set(packageIds) : null;
  const sheets = await prisma.installerAdvanceSheet.findMany({
    where: {
      deletedAt: null,
      ...(packageIds ? { items: { some: { packageId: { in: [...packageIds] } } } } : {}),
    },
    select: { installerId: true, createdAt: true, items: { select: { packageId: true } } },
  });
  const result = new Map<string, string>();
  for (const sheet of sheets) {
    const createdAt = moscowDateIso(sheet.createdAt);
    for (const item of sheet.items) {
      if (!item.packageId || (wanted && !wanted.has(item.packageId))) continue;
      const key = sheetDateKey(sheet.installerId, item.packageId);
      const earliest = result.get(key);
      if (earliest === undefined || createdAt < earliest) result.set(key, createdAt);
    }
  }
  return result;
}

/** Даты ведомостей по одному договору: id мастера → дата (для ответа модалке «Заказ-наряды»). */
export function sheetDatesByInstaller(
  dates: ReadonlyMap<string, string>,
  packageId: string,
): Record<string, string> {
  const suffix = `|${packageId}`;
  return Object.fromEntries(
    [...dates]
      .filter(([key]) => key.endsWith(suffix))
      .map(([key, date]) => [key.slice(0, -suffix.length), date]),
  );
}

export class InstallerGradeResolver {
  private readonly periodsByInstaller = new Map<string, InstallerGradePeriodRow[]>();

  constructor(
    periods: InstallerGradePeriodRow[],
    /** «installerId|packageId» → дата создания самой ранней ведомости мастера по договору. */
    private readonly sheetDates: ReadonlyMap<string, string> = new Map(),
  ) {
    const byInstaller = new Map<string, InstallerGradePeriodRow[]>();
    for (const row of periods) {
      const list = byInstaller.get(row.installerId) ?? [];
      list.push(row);
      byInstaller.set(row.installerId, list);
    }
    for (const [installerId, list] of byInstaller) {
      this.periodsByInstaller.set(installerId, sortPeriods(list));
    }
  }

  /** Разряд мастера на дату («ГГГГ-ММ-ДД»); null — у мастера нет периодов разряда. */
  gradeOn(installerId: string, isoDate: string): string | null {
    const date = utcDateOf(isoDate);
    if (!date) return null;
    return continuousPeriodOn(this.periodsByInstaller.get(installerId) ?? [], date)?.grade ?? null;
  }

  /**
   * Дата, на которую договор берёт разряд мастера: прикрепление к заказ-наряду → самая ранняя
   * ведомость мастера по договору → дата договора.
   */
  anchorDateFor(
    formData: unknown,
    installerId: string,
    packageId?: string | null,
  ): { date: string; source: InstallerGradeAnchorSource } {
    const attachedOn = installerAttachedOnIso(formData, installerId);
    if (attachedOn) return { date: attachedOn, source: 'attached' };
    const sheetDate = packageId
      ? this.sheetDates.get(sheetDateKey(installerId, packageId))
      : undefined;
    if (sheetDate) return { date: sheetDate, source: 'sheet' };
    return { date: contractGradeAnchorIso(formData), source: 'contract' };
  }

  /** Разряды мастеров справочника для расчёта заказ-нарядов договора — на дату прикрепления каждого. */
  gradesForContract(formData: unknown, packageId?: string | null): Map<string, string> {
    const result = new Map<string, string>();
    for (const installerId of this.periodsByInstaller.keys()) {
      const grade = this.gradeOn(
        installerId,
        this.anchorDateFor(formData, installerId, packageId).date,
      );
      if (grade !== null) result.set(installerId, grade);
    }
    return result;
  }
}

/** Загрузка периодов разряда всех мастеров и ведомостей по договорам расчёта. */
export async function loadInstallerGradeResolver(
  prisma: PrismaService,
  options: { packageIds?: readonly string[] } = {},
): Promise<InstallerGradeResolver> {
  const [periods, sheetDates] = await Promise.all([
    prisma.installerMasterGrade.findMany({
      select: { installerId: true, grade: true, dateFrom: true, dateTo: true },
    }),
    loadInstallerSheetDates(prisma, options.packageIds),
  ]);
  return new InstallerGradeResolver(periods, sheetDates);
}
