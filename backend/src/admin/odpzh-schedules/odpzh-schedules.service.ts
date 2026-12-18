import { Injectable } from '@nestjs/common';
import { ContractDocumentPackageStatus, InstallationScheduleStatus, Prisma } from '@prisma/client';
import { PrismaService } from '../../database/prisma.service';
import { normalizeSearchText } from '../../common/utils/search-text.util';
import {
  explainPackageListPipelineStatus,
  packageMatchesListSearch,
  packagePaidPercentFromExplain,
  type PackageListPaymentRow,
} from '../contract-document-packages/list-pipeline/package-list-pipeline-status';
import { loadContractCalcSettingsResolver } from '../contract-document-packages/calc-settings/contract-calc-settings.service';
import {
  type InstallerSalarySummary,
  computePackageWorkOrderDistribution,
  installerSalaryOverpaid,
  type PackageWorkOrderDistributionInfo,
} from '../installer-settlements/installer-accrual';
import { InstallerSalarySummariesService } from '../installer-settlements/installer-salary-summaries.service';
import {
  asFormDataRecord,
  selectedInstallerIds,
} from '../installation-schedules/installation-schedule.shared';
import { addWorkingDaysExcludingWeekends } from '../repair-schedules/repair-schedule.shared';
import {
  ODPZH_SCHEDULE_KINDS,
  buildOdpzhDeadlineWarning,
  type OdpzhDeadlineWarningLevel,
  type OdpzhScheduleKind,
  type OdpzhScheduleStatus,
} from './odpzh-schedule.shared';

/** Мастер, прикреплённый к договору в модалке «Заказ-наряды» (из справочника монтажников). */
export type OdpzhAttachedInstaller = {
  id: string;
  fullName: string;
  /** Разряд справочника — подсказка при выборе мастера для ведомости авансов. */
  grade: string;
};

export type OdpzhScheduleRow = {
  id: string;
  contractNumber: string | null;
  kind: OdpzhScheduleKind;
  status: OdpzhScheduleStatus;
  customerName: string | null;
  customerAddress: string | null;
  customerPhone: string | null;
  /** «Описание работ» из карточки договора (formData.object.objectDescription). */
  objectDescription: string | null;
  /** «Примечание» менеджера из карточки договора (formData.object.managerNote). */
  managerNote: string | null;
  contractSum: number | null;
  /** Сколько процентов договора оплачено (журнал оплат / всё к оплате); null — суммы нет. */
  paidPercent: number | null;
  /** Дата договора (formData.contract.date, DD.MM.YYYY → ISO). */
  contractDate: string | null;
  /** Срок договора в рабочих днях (formData.contract.workPeriod). */
  workPeriodDays: number | null;
  /** Контрольная дата окончания договора: дата договора + срок (рабочие дни). */
  contractEndDate: string | null;
  /** Календарных дней до срока; < 0 — просрочен. */
  deadlineDaysLeft: number | null;
  deadlineWarning: OdpzhDeadlineWarningLevel | null;
  installerNames: string[];
  /** Мастера, прикреплённые в модалке «Заказ-наряды» — выбор мастера для ведомости авансов. */
  attachedInstallers: OdpzhAttachedInstaller[];
  /** Распределение позиций заказ-наряда по мастерам — подсветка иконки «Заказ-наряды». */
  workOrderDistribution: PackageWorkOrderDistributionInfo;
  /** Ближайший запланированный монтаж (сегодня или позже). */
  nearestInstallationDate: string | null;
  /** Дата последнего монтажа по графику (dateEnd либо date). */
  lastInstallationDate: string | null;
  /** Сколько монтажей выполнено / всего. */
  installationsDoneCount: number;
  installationsTotalCount: number;
  /** Все монтажи графика выполнены (но договор ещё не закрыт по конвейеру). */
  allInstallationsDone: boolean;
  /** Дата последнего выполненного монтажа (completedAt ?? dateEnd ?? date). */
  lastCompletedInstallationDate: string | null;
  /**
   * З/п мастеров по договору (итог заказ-нарядов + выданные авансы) — колонка
   * «З/п». null/отсутствует — мастера не назначены или з/п скрыта ролью монтажника.
   */
  salary?: InstallerSalarySummary | null;
  /**
   * Дата закрытия договора: дата акта сдачи либо (без отметки акта) дата
   * последней оплаты — закрытие = полная оплата + акт, берём более позднюю.
   */
  closedAt: string | null;
  entriesCount: number;
  /** Записи графика монтажей пакета (для таймлайна). */
  entries: OdpzhScheduleEntryRow[];
  createdAt: Date;
  updatedAt: Date;
};

export type OdpzhScheduleEntryRow = {
  id: string;
  date: string;
  dateEnd: string | null;
  direction: string;
  status: 'PLANNED' | 'DONE' | 'FAILED';
  installerName: string | null;
  workOrderKey: string | null;
  completedAt: string | null;
};

/** Пакеты ОДПЖ со всем, что нужно для строк план-графика. */
export const ODPZH_PACKAGE_SELECT = {
  id: true,
  kind: true,
  status: true,
  formData: true,
  createdAt: true,
  updatedAt: true,
  payments: {
    select: { amount: true, paymentType: true, addendumNumber: true, paymentDate: true },
  },
  installationSchedules: {
    where: { deletedAt: null },
    select: {
      id: true,
      date: true,
      dateEnd: true,
      direction: true,
      status: true,
      installerName: true,
      installerIds: true,
      workOrderKey: true,
      completedAt: true,
    },
    orderBy: { date: 'asc' as const },
  },
} satisfies Prisma.ContractDocumentPackageSelect;

/** Запись пакета в форме селекта ODPZH_PACKAGE_SELECT. */
export type OdpzhPackageRecord = Prisma.ContractDocumentPackageGetPayload<{
  select: typeof ODPZH_PACKAGE_SELECT;
}>;

/**
 * Мастера пакетов план-графика — из записей графика монтажей и заказ-нарядов пакетов
 * (selectedRepairInstallerIds): id → мастер справочника. Одним запросом на выборку.
 */
export async function loadOdpzhScheduleInstallers(
  prisma: PrismaService,
  packages: Pick<OdpzhPackageRecord, 'formData' | 'installationSchedules'>[],
): Promise<Map<string, OdpzhAttachedInstaller>> {
  const installerIds = new Set<string>();
  for (const pkg of packages) {
    for (const entry of pkg.installationSchedules) {
      for (const id of entry.installerIds) installerIds.add(id);
    }
    for (const id of selectedInstallerIds(asFormDataRecord(pkg.formData))) {
      installerIds.add(id);
    }
  }
  const installersById = new Map<string, OdpzhAttachedInstaller>();
  if (installerIds.size > 0) {
    const masters = await prisma.installerMaster.findMany({
      where: { id: { in: [...installerIds] } },
      select: { id: true, fullName: true, grade: true },
    });
    for (const master of masters) installersById.set(master.id, master);
  }
  return installersById;
}

/**
 * Строка план-графика ОДПЖ по одному пакету (чистая функция — используется и списком
 * план-графика, и диагностической выгрузкой пакета, чтобы обе стороны видели одинаково).
 */
export function buildOdpzhScheduleRow(
  pkg: OdpzhPackageRecord,
  installersById: Map<string, OdpzhAttachedInstaller>,
  workStartMinPayPct?: number | null,
): OdpzhScheduleRow {
  const formData = asFormDataRecord(pkg.formData);

  const payments: PackageListPaymentRow[] = pkg.payments.map((p) => ({
    amount: p.amount.toString(),
    paymentType: p.paymentType,
    addendumNumber: p.addendumNumber,
    paymentDate: p.paymentDate,
  }));
  const explain = explainPackageListPipelineStatus({
    kind: pkg.kind,
    status: pkg.status,
    formData: pkg.formData,
    payments,
    workStartMinPayPct,
  });
  const pipeline = explain.status;

  const entries = pkg.installationSchedules;
  /*
   * В продуктовых направлениях нет акта начала работ: «В работе» = есть записи
   * в графике монтажей. Все монтажи выполнены — отдельный раздел до закрытия
   * договора по конвейеру (акт сдачи + полная оплата).
   */
  const status: OdpzhScheduleStatus =
    pipeline === 'CLOSED'
      ? 'CLOSED'
      : entries.length > 0 && entries.every((e) => e.status === InstallationScheduleStatus.DONE)
        ? 'INSTALLATIONS_DONE'
        : entries.length > 0
          ? 'IN_PROGRESS'
          : 'NEW';

  const today = todayIsoDay();
  let nearestInstallationDate: string | null = null;
  let lastInstallationDate: string | null = null;
  let installationsDoneCount = 0;
  let lastCompletedInstallationDate: string | null = null;
  const installerNames = new Set<string>();
  for (const entry of entries) {
    if (entry.status === InstallationScheduleStatus.DONE) {
      installationsDoneCount++;
      const completedDay = toIsoDay(entry.completedAt ?? entry.dateEnd ?? entry.date);
      if (!lastCompletedInstallationDate || completedDay > lastCompletedInstallationDate) {
        lastCompletedInstallationDate = completedDay;
      }
    }
    if (
      entry.status === InstallationScheduleStatus.PLANNED &&
      toIsoDay(entry.date) >= today &&
      !nearestInstallationDate
    ) {
      nearestInstallationDate = toIsoDay(entry.date);
    }
    const lastDay = toIsoDay(entry.dateEnd ?? entry.date);
    if (!lastInstallationDate || lastDay > lastInstallationDate) {
      lastInstallationDate = lastDay;
    }
    for (const part of (entry.installerName ?? '').split(',')) {
      const name = part.trim();
      if (name) installerNames.add(name);
    }
    for (const id of entry.installerIds) {
      const name = installersById.get(id)?.fullName;
      if (name) installerNames.add(name);
    }
  }
  if (installerNames.size === 0) {
    for (const id of selectedInstallerIds(formData)) {
      const name = installersById.get(id)?.fullName;
      if (name) installerNames.add(name);
    }
  }

  const snapshot = odpzhPackageSnapshot(formData);
  // Контрольная дата: дата договора + срок в рабочих днях (как «Срок дог.» в договорах).
  const contractEndDate =
    snapshot.contractDate && snapshot.workPeriodDays != null
      ? addWorkingDaysExcludingWeekends(snapshot.contractDate, snapshot.workPeriodDays)
      : null;
  const { deadlineDaysLeft, deadlineWarning } = buildOdpzhDeadlineWarning({
    contractEndDate,
    status,
  });

  return {
    id: pkg.id,
    contractNumber: snapshot.contractNumber,
    kind: pkg.kind as OdpzhScheduleKind,
    status,
    customerName: snapshot.customerName,
    customerAddress: snapshot.customerAddress,
    customerPhone: snapshot.customerPhone,
    objectDescription: snapshot.objectDescription,
    managerNote: snapshot.managerNote,
    contractSum: snapshot.contractSum,
    paidPercent: packagePaidPercentFromExplain(explain),
    contractDate: snapshot.contractDate,
    workPeriodDays: snapshot.workPeriodDays,
    contractEndDate,
    deadlineDaysLeft,
    deadlineWarning,
    installerNames: [...installerNames],
    attachedInstallers: [...new Set(selectedInstallerIds(formData))]
      .map((id) => installersById.get(id))
      .filter((installer): installer is OdpzhAttachedInstaller => Boolean(installer)),
    workOrderDistribution: computePackageWorkOrderDistribution(formData),
    nearestInstallationDate,
    lastInstallationDate,
    installationsDoneCount,
    installationsTotalCount: entries.length,
    allInstallationsDone:
      entries.length > 0 && entries.every((e) => e.status === InstallationScheduleStatus.DONE),
    lastCompletedInstallationDate,
    closedAt: status === 'CLOSED' ? closedAtIsoDay(formData, pkg.payments) : null,
    entriesCount: entries.length,
    entries: entries.map((entry) => ({
      id: entry.id,
      date: toIsoDay(entry.date),
      dateEnd: entry.dateEnd ? toIsoDay(entry.dateEnd) : null,
      direction: entry.direction,
      status: entry.status,
      installerName: entry.installerName,
      workOrderKey: entry.workOrderKey,
      completedAt: entry.completedAt ? entry.completedAt.toISOString() : null,
    })),
    createdAt: pkg.createdAt,
    updatedAt: pkg.updatedAt,
  };
}

function toIsoDay(date: Date): string {
  return date.toISOString().slice(0, 10);
}

/** Дата закрытия: акт сдачи и оплаты — договор закрыт, когда есть оба, берём позднюю. */
function closedAtIsoDay(
  formData: Record<string, unknown>,
  payments: Array<{ paymentDate: Date | null }>,
): string | null {
  const days = [parseFlexibleDateOnly(formData.repairContractCloseActSignedAt)];
  for (const p of payments) {
    if (p.paymentDate) days.push(toIsoDay(p.paymentDate));
  }
  let max: string | null = null;
  for (const day of days) {
    if (day && (!max || day > max)) max = day;
  }
  return max;
}

function todayIsoDay(): string {
  return new Date().toISOString().slice(0, 10);
}

function asObj(v: unknown): Record<string, unknown> | null {
  return v && typeof v === 'object' && !Array.isArray(v) ? (v as Record<string, unknown>) : null;
}

function str(value: unknown): string | null {
  return typeof value === 'string' && value.trim() ? value.trim() : null;
}

function num(raw: unknown): number | null {
  if (typeof raw === 'number' && Number.isFinite(raw) && raw >= 0) return raw;
  if (typeof raw === 'string' && raw.trim()) {
    const n = Number.parseFloat(raw.replace(/\s+/g, '').replace(',', '.'));
    if (Number.isFinite(n) && n >= 0) return n;
  }
  return null;
}

/** DD.MM.YYYY либо ISO → YYYY-MM-DD. */
function parseFlexibleDateOnly(value: unknown): string | null {
  if (typeof value !== 'string') return null;
  const t = value.trim();
  const iso = /^(\d{4})-(\d{2})-(\d{2})/.exec(t);
  if (iso) return `${iso[1]}-${iso[2]}-${iso[3]}`;
  const ru = /^(\d{2})\.(\d{2})\.(\d{4})/.exec(t);
  if (ru) return `${ru[3]}-${ru[2]}-${ru[1]}`;
  return null;
}

/**
 * Данные договора/клиента из formData пакетов продуктовых направлений
 * (окна / двери / потолки / жалюзи): блоки contract / customer / object.
 */
function odpzhPackageSnapshot(formData: Record<string, unknown>): {
  contractNumber: string | null;
  contractDate: string | null;
  workPeriodDays: number | null;
  contractSum: number | null;
  customerName: string | null;
  customerAddress: string | null;
  customerPhone: string | null;
  objectDescription: string | null;
  managerNote: string | null;
} {
  const contract = asObj(formData.contract);
  const customer = asObj(formData.customer);
  const object = asObj(formData.object);

  const customerType = customer?.type;
  const customerName =
    customerType === 'COMPANY' || customerType === 'ENTREPRENEUR'
      ? str(customer?.organizationName)
      : str(customer?.fullName);
  const phone = str(customer?.phone) ?? firstPhone(customer?.phones);
  const address = str(customer?.address) ?? str(object?.objectAddress) ?? str(object?.address);

  const workPeriodRaw = contract?.workPeriod;
  const workPeriodDays =
    typeof workPeriodRaw === 'number' && Number.isFinite(workPeriodRaw)
      ? Math.trunc(workPeriodRaw)
      : typeof workPeriodRaw === 'string' && /^\d+$/.test(workPeriodRaw.trim())
        ? parseInt(workPeriodRaw.trim(), 10)
        : null;

  return {
    contractNumber: str(contract?.number),
    contractDate: parseFlexibleDateOnly(contract?.date),
    workPeriodDays: workPeriodDays != null && workPeriodDays >= 1 ? workPeriodDays : null,
    contractSum:
      num(contract?.totalAmount) ??
      num(asObj(formData.estimate)?.total) ??
      num(asObj(asObj(formData.estimate)?.snapshot)?.total) ??
      num(formData.productSpecificationAmount),
    customerName,
    customerAddress: address,
    customerPhone: phone,
    objectDescription: str(object?.objectDescription),
    managerNote: str(object?.managerNote),
  };
}

function firstPhone(raw: unknown): string | null {
  if (Array.isArray(raw)) {
    for (const item of raw) {
      const s = str(item);
      if (s) return s;
    }
    return null;
  }
  return str(raw);
}

/**
 * План-график ОДПЖ: договоры направлений «Окна / Двери / Потолки / Жалюзи»
 * со статусом «Договор подписан», сгруппированные по стадии работы с графиком монтажей.
 * Ничего не хранит — статус считается на лету по пакету и записям графика монтажей.
 */
@Injectable()
export class OdpzhSchedulesService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly salarySummaries: InstallerSalarySummariesService,
  ) {}

  async findAll(
    params: {
      status?: OdpzhScheduleStatus;
      direction?: OdpzhScheduleKind;
      search?: string;
    },
    /** Роль запросившего: монтажнику (INSTALLER) своды з/п не отдаём. */
    viewerRole?: string,
  ): Promise<OdpzhScheduleRow[]> {
    const searchNorm = normalizeSearchText(params.search);

    const packages = await this.prisma.contractDocumentPackage.findMany({
      where: {
        kind: { in: [...ODPZH_SCHEDULE_KINDS] },
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        deletedAt: null,
      },
      select: ODPZH_PACKAGE_SELECT,
      orderBy: { createdAt: 'asc' },
    });

    // Мастера из записей графика и заказ-нарядов пакетов: имена монтажников в строке,
    // прикреплённые к договору мастера — для ведомостей авансов.
    const installersById = await loadOdpzhScheduleInstallers(this.prisma, packages);

    const rows: OdpzhScheduleRow[] = [];
    // Порог оплаты «В работе» — на момент подписания договора: смена настройки не меняет
    // статусы заключённых договоров в план-графике.
    const calcSettings = await loadContractCalcSettingsResolver(this.prisma);
    for (const pkg of packages) {
      if (searchNorm && !packageMatchesListSearch(pkg.formData, searchNorm)) continue;
      const row = buildOdpzhScheduleRow(
        pkg,
        installersById,
        calcSettings.forPackage(pkg).repairWorkStartMinPayPercent,
      );
      if (params.status && params.status !== row.status) continue;
      if (params.direction && params.direction !== row.kind) continue;
      rows.push(row);
    }

    // Колонка «З/п»: своды по договорам выборки; монтажнику з/п не показываем.
    const rowIds = new Set(rows.map((row) => row.id));
    const salaryByPackage =
      viewerRole === 'INSTALLER'
        ? new Map<string, InstallerSalarySummary>()
        : await this.salarySummaries.byPackages(
            packages
              .filter((pkg) => rowIds.has(pkg.id))
              .map((pkg) => ({
                id: pkg.id,
                kind: pkg.kind,
                status: pkg.status,
                formData: pkg.formData,
                createdAt: pkg.createdAt,
              })),
          );
    const rowsWithSalary: OdpzhScheduleRow[] = rows.map((row) => ({
      ...row,
      salary: salaryByPackage.get(row.id) ?? null,
    }));

    rowsWithSalary.sort((a, b) => {
      if (a.status !== b.status) {
        const rank = { NEW: 0, IN_PROGRESS: 1, INSTALLATIONS_DONE: 2, CLOSED: 3 } as const;
        return rank[a.status] - rank[b.status];
      }
      if (a.status === 'CLOSED') {
        // Закрытые с переплатой по з/п — в самом верху раздела, затем позднее закрытые.
        const rank = (row: OdpzhScheduleRow) => (installerSalaryOverpaid(row.salary) ? 0 : 1);
        if (rank(a) !== rank(b)) return rank(a) - rank(b);
        return b.updatedAt.getTime() - a.updatedAt.getTime();
      }
      const da = a.nearestInstallationDate ?? a.createdAt.toISOString();
      const db = b.nearestInstallationDate ?? b.createdAt.toISOString();
      return da.localeCompare(db);
    });

    return rowsWithSalary;
  }
}
