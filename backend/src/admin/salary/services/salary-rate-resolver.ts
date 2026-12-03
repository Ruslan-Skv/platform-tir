import { Prisma, SalaryAssignmentKind, SalaryDayBasis, SalaryRole } from '@prisma/client';
import { PrismaService } from '../../../database/prisma.service';
import {
  type EffectivePeriod,
  findPeriodOn,
  sortPeriods,
} from '../../../common/utils/effective-periods.helper';
import { DEFAULT_GLOBAL_PARAMS, round2, toNum } from '../salary.constants';

/**
 * Значения настроек расчёта з/п «на дату». Все периоды грузятся один раз за расчёт,
 * далее выбор по дате события — без обращений к БД.
 */

export type GlobalParamsValues = {
  taxPercent: number;
  /** Множитель «нет» для фондов: 1 − налог/100 (с округлением до 4 знаков). */
  netFactor: number;
  workModeEnforced: boolean;
  workModePenaltyRub: number;
  autoCloseEnforced: boolean;
  autoClosePenaltyRub: number;
  cashQrBonusEnforced: boolean;
  cashQrBonusPercent: number;
  truancyEnforced: boolean;
  salesBonusFirstPlace: number;
  salesBonusSecondPlace: number;
  salesBonusThirdPlace: number;
  salesBonusMinSales: number;
  /** «Материалы»: % менеджера и % ведущего специалиста от суммы оплаты журнала ДП. */
  materialsManagerPercent: number;
  materialsVsPercent: number;
  /** «Материалы»: удерживать налог из фонда ВС (по умолчанию налог не применяется). */
  materialsTaxEnforced: boolean;
};

export type CategoryRatesValues = {
  vsPercent: number;
  splitSign: number;
  splitClose: number;
  managerPercent: number;
  surveyorPercent: number;
  brigadierPercent: number;
  minPrepaidPercent: number;
};

/** Порог плана продаж: объём продаж за месяц → премия, % от з/п менеджера по договорам. */
export type PlanTier = { threshold: number; percent: number };

type ParamsRow = Prisma.SalaryGlobalParamsGetPayload<Record<string, never>>;
type RatesRow = Prisma.SalaryCategoryRatesGetPayload<Record<string, never>>;
type RuleRow = Prisma.SalaryRateRuleGetPayload<Record<string, never>>;
type SalaryRow = Prisma.SalaryEmployeeSalaryGetPayload<{
  select: {
    id: true;
    userId: true;
    dateFrom: true;
    dateTo: true;
    monthlySalary: true;
    dayBasis: true;
    user: { select: { id: true; firstName: true; lastName: true } };
  };
}>;
type PlanRow = Prisma.SalaryManagerSalesPlanGetPayload<Record<string, never>>;
type TransportRow = Prisma.SalaryEmployeeTransportGetPayload<{
  select: {
    id: true;
    userId: true;
    dateFrom: true;
    dateTo: true;
    monthlyAmount: true;
    user: { select: { id: true; firstName: true; lastName: true } };
  };
}>;

/** Поля значения: Decimal из Prisma либо число. */
type NumericFields<K extends string> = { [P in K]: Prisma.Decimal | number | string | null };

export function netFactorOf(taxPercent: number): number {
  return round2((1 - taxPercent / 100) * 10000) / 10000;
}

type GlobalParamsKey =
  | 'taxPercent'
  | 'workModePenaltyRub'
  | 'autoClosePenaltyRub'
  | 'cashQrBonusPercent'
  | 'salesBonusFirstPlace'
  | 'salesBonusSecondPlace'
  | 'salesBonusThirdPlace'
  | 'salesBonusMinSales'
  | 'materialsManagerPercent'
  | 'materialsVsPercent';

export function toGlobalParamsValues(
  row: NumericFields<GlobalParamsKey> & {
    workModeEnforced: boolean;
    autoCloseEnforced: boolean;
    cashQrBonusEnforced: boolean;
    truancyEnforced: boolean;
    materialsTaxEnforced: boolean;
  },
): GlobalParamsValues {
  const taxPercent = toNum(row.taxPercent);
  return {
    taxPercent,
    netFactor: netFactorOf(taxPercent),
    workModeEnforced: row.workModeEnforced,
    workModePenaltyRub: toNum(row.workModePenaltyRub),
    autoCloseEnforced: row.autoCloseEnforced,
    autoClosePenaltyRub: toNum(row.autoClosePenaltyRub),
    cashQrBonusEnforced: row.cashQrBonusEnforced,
    cashQrBonusPercent: toNum(row.cashQrBonusPercent),
    truancyEnforced: row.truancyEnforced,
    salesBonusFirstPlace: toNum(row.salesBonusFirstPlace),
    salesBonusSecondPlace: toNum(row.salesBonusSecondPlace),
    salesBonusThirdPlace: toNum(row.salesBonusThirdPlace),
    salesBonusMinSales: toNum(row.salesBonusMinSales),
    materialsManagerPercent: toNum(row.materialsManagerPercent),
    materialsVsPercent: toNum(row.materialsVsPercent),
    materialsTaxEnforced: row.materialsTaxEnforced,
  };
}

type CategoryRatesKey = keyof CategoryRatesValues;

export function toCategoryRatesValues(row: NumericFields<CategoryRatesKey>): CategoryRatesValues {
  return {
    vsPercent: toNum(row.vsPercent),
    splitSign: toNum(row.splitSign),
    splitClose: toNum(row.splitClose),
    managerPercent: toNum(row.managerPercent),
    surveyorPercent: toNum(row.surveyorPercent),
    brigadierPercent: toNum(row.brigadierPercent),
    minPrepaidPercent: toNum(row.minPrepaidPercent),
  };
}

export function planTiersOf(
  plan: NumericFields<
    'threshold1' | 'threshold2' | 'threshold3' | 'percent1' | 'percent2' | 'percent3'
  >,
): PlanTier[] {
  return [
    { threshold: toNum(plan.threshold1), percent: toNum(plan.percent1) },
    { threshold: toNum(plan.threshold2), percent: toNum(plan.percent2) },
    { threshold: toNum(plan.threshold3), percent: toNum(plan.percent3) },
  ].filter((tier) => tier.threshold > 0 && tier.percent > 0);
}

/**
 * «Непрерывная» шкала (общие параметры, ставки направления): на дату — период даты;
 * до первого периода — первый, после последнего — последний (запасной случай).
 */
function continuousAt<T extends EffectivePeriod>(sorted: T[], date: Date): T | null {
  const first = sorted[0];
  if (!first) return null;
  const exact = findPeriodOn(sorted, date);
  if (exact) return exact;
  return first.dateFrom !== null && first.dateFrom > date ? first : sorted[sorted.length - 1]!;
}

type SettingsPerson = { id: string; firstName: string | null; lastName: string | null } | null;

/** Строка периода назначения получателя фонда (ведущий направления / ведущий по «Материалам» / бригадир). */
export type AssignmentRow = EffectivePeriod & {
  kind: SalaryAssignmentKind;
  categoryId: string | null;
  userId: string | null;
  user: { id: string; firstName: string | null; lastName: string | null } | null;
};

export class SalaryRateResolver {
  private paramsSorted: ParamsRow[];
  private ratesByCategory = new Map<string, RatesRow[]>();
  private rulesByKey = new Map<string, RuleRow[]>();
  private salariesByUser = new Map<string, SalaryRow[]>();
  private transportsByUser = new Map<string, TransportRow[]>();
  private plansByUser = new Map<string, PlanRow[]>();
  /** Назначения по связкам «вид | направление»: списки в хронологическом порядке. */
  private assignmentsByKey = new Map<string, AssignmentRow[]>();

  constructor(data: {
    params: ParamsRow[];
    rates: RatesRow[];
    rules: RuleRow[];
    salaries: SalaryRow[];
    transports: TransportRow[];
    plans: PlanRow[];
    assignments: AssignmentRow[];
  }) {
    this.paramsSorted = sortPeriods(data.params);
    for (const row of data.rates) {
      const list = this.ratesByCategory.get(row.categoryId) ?? [];
      list.push(row);
      this.ratesByCategory.set(row.categoryId, list);
    }
    for (const row of data.rules) {
      const key = ruleKey(row.categoryId, row.officeId, row.role);
      const list = this.rulesByKey.get(key) ?? [];
      list.push(row);
      this.rulesByKey.set(key, list);
    }
    for (const row of data.salaries) {
      const list = this.salariesByUser.get(row.userId) ?? [];
      list.push(row);
      this.salariesByUser.set(row.userId, list);
    }
    for (const row of data.transports) {
      const list = this.transportsByUser.get(row.userId) ?? [];
      list.push(row);
      this.transportsByUser.set(row.userId, list);
    }
    for (const row of data.plans) {
      const list = this.plansByUser.get(row.userId) ?? [];
      list.push(row);
      this.plansByUser.set(row.userId, list);
    }
    for (const row of data.assignments) {
      const key = assignmentKey(row.kind, row.categoryId);
      const list = this.assignmentsByKey.get(key) ?? [];
      list.push(row);
      this.assignmentsByKey.set(key, list);
    }
    // Сортировка возвращает новый массив — раскладываем обратно
    this.ratesByCategory = new Map([...this.ratesByCategory].map(([k, v]) => [k, sortPeriods(v)]));
    this.rulesByKey = new Map([...this.rulesByKey].map(([k, v]) => [k, sortPeriods(v)]));
    this.salariesByUser = new Map([...this.salariesByUser].map(([k, v]) => [k, sortPeriods(v)]));
    this.transportsByUser = new Map(
      [...this.transportsByUser].map(([k, v]) => [k, sortPeriods(v)]),
    );
    this.plansByUser = new Map([...this.plansByUser].map(([k, v]) => [k, sortPeriods(v)]));
    this.assignmentsByKey = new Map(
      [...this.assignmentsByKey].map(([k, v]) => [k, sortPeriods(v)]),
    );
  }

  /** Общие параметры на дату; если периодов нет — значения по умолчанию. */
  globalParamsAt(date: Date): GlobalParamsValues {
    const row = continuousAt(this.paramsSorted, date);
    return row
      ? toGlobalParamsValues(row)
      : { ...DEFAULT_GLOBAL_PARAMS, netFactor: netFactorOf(DEFAULT_GLOBAL_PARAMS.taxPercent) };
  }

  /** Ставки направления на дату; если у направления нет периодов — нулевые ставки. */
  categoryRatesAt(categoryId: string, date: Date): CategoryRatesValues {
    const row = continuousAt(this.ratesByCategory.get(categoryId) ?? [], date);
    return row ? toCategoryRatesValues(row) : toCategoryRatesValues(ZERO_RATES);
  }

  /** Процент правила (направление + офис / все офисы + должность) на дату; null — правила нет. */
  rulePercentAt(categoryId: string, officeId: string, role: SalaryRole, date: Date): number | null {
    const list = this.rulesByKey.get(ruleKey(categoryId, officeId, role));
    if (!list) return null;
    const row = findPeriodOn(list, date);
    return row ? toNum(row.percent) : null;
  }

  /** Оклад сотрудника на день; 0 — оклада на эту дату нет. */
  salaryAt(userId: string, date: Date): number {
    const row = findPeriodOn(this.salariesByUser.get(userId) ?? [], date);
    return row ? toNum(row.monthlySalary) : 0;
  }

  /** Способ деления оклада на дневные доли на день (календарные / рабочие дни); вне периода оклада — календарные. */
  salaryDayBasisAt(userId: string, date: Date): SalaryDayBasis {
    const row = findPeriodOn(this.salariesByUser.get(userId) ?? [], date);
    return row?.dayBasis ?? SalaryDayBasis.CALENDAR_DAYS;
  }

  /** Есть ли в периоде оклад, делимый по рабочим дням графика, хотя бы на один день —
   *  иначе календари графиков за период можно не запрашивать. */
  hasWorkDaysBasisIn(from: Date, to: Date): boolean {
    return [...this.salariesByUser.values()].some((list) =>
      list.some(
        (row) =>
          row.dayBasis === SalaryDayBasis.WORK_DAYS &&
          (row.dateFrom === null || row.dateFrom <= to) &&
          (row.dateTo === null || row.dateTo >= from),
      ),
    );
  }

  /** Сотрудники с окладом (периоды загружены с именами для выплат). */
  salaryUsers(): SalaryPerson[] {
    return usersWithPeriods(this.salariesByUser.values());
  }

  /** Доплата «транспортные» сотрудника на день; 0 — доплаты на эту дату нет. */
  transportAt(userId: string, date: Date): number {
    const row = findPeriodOn(this.transportsByUser.get(userId) ?? [], date);
    return row ? toNum(row.monthlyAmount) : 0;
  }

  /** Сотрудники с доплатой «транспортные» (периоды загружены с именами для выплат). */
  transportUsers(): SalaryPerson[] {
    return usersWithPeriods(this.transportsByUser.values());
  }

  /** Пороги плана продаж менеджера на дату; null — плана на эту дату нет. */
  planTiersAt(userId: string, date: Date): PlanTier[] | null {
    const row = findPeriodOn(this.plansByUser.get(userId) ?? [], date);
    return row ? planTiersOf(row) : null;
  }

  // --- Назначения получателей фондов: на дату события, как ставки и налог ---

  /** Ведущий специалист направления на дату; null — не назначен. */
  leadAt(categoryId: string, date: Date): SettingsPerson {
    return personOf(this.assignmentOn(SalaryAssignmentKind.LEAD, categoryId, date));
  }

  /** Ведущий специалист по «Материалам» на дату оплаты; null — не назначен. */
  materialsLeadAt(date: Date): SettingsPerson {
    return personOf(this.assignmentOn(SalaryAssignmentKind.MATERIALS_LEAD, null, date));
  }

  /** Бригадир на дату события; null — не назначен. */
  brigadierAt(date: Date): SettingsPerson {
    return personOf(this.assignmentOn(SalaryAssignmentKind.BRIGADIER, null, date));
  }

  /** Направления, где сотрудник — ведущий специалист хотя бы на один день периода. */
  ledCategoryIds(userId: string, from: Date, to: Date): string[] {
    return this.assignedRows(SalaryAssignmentKind.LEAD, userId, from, to)
      .map((row) => row.categoryId)
      .filter((id): id is string => id !== null);
  }

  /** Был ли сотрудник ведущим по «Материалам» хотя бы на один день периода. */
  isMaterialsLeadIn(userId: string, from: Date, to: Date): boolean {
    return this.assignedRows(SalaryAssignmentKind.MATERIALS_LEAD, userId, from, to).length > 0;
  }

  /** Действующий на дату период назначения связки («вид | направление»). */
  private assignmentOn(kind: SalaryAssignmentKind, categoryId: string | null, date: Date) {
    return continuousAt(this.assignmentsByKey.get(assignmentKey(kind, categoryId)) ?? [], date);
  }

  /** Периоды вида назначения, где сотрудник — получатель хотя бы на один день периода расчёта. */
  private assignedRows(
    kind: SalaryAssignmentKind,
    userId: string,
    from: Date,
    to: Date,
  ): AssignmentRow[] {
    const found: AssignmentRow[] = [];
    for (const list of this.assignmentsByKey.values()) {
      for (const row of list) {
        if (
          row.kind === kind &&
          row.userId === userId &&
          (row.dateFrom === null || row.dateFrom <= to) &&
          (row.dateTo === null || row.dateTo >= from)
        ) {
          found.push(row);
        }
      }
    }
    return found;
  }

  /** Включён ли контроль (режим / автозакрытия / прогулы) хотя бы на один день периода —
   *  иначе запросы событий за период можно пропустить. */
  enforcedIn(
    flag: 'workModeEnforced' | 'autoCloseEnforced' | 'truancyEnforced',
    from: Date,
    to: Date,
  ): boolean {
    if (this.paramsSorted.length === 0) return DEFAULT_GLOBAL_PARAMS[flag];
    return this.paramsSorted.some((row) => {
      if (!row[flag]) return false;
      const start = row.dateFrom ?? from;
      const end = row.dateTo ?? to;
      return start <= to && end >= from;
    });
  }
}

const ZERO_RATES = {
  vsPercent: 0,
  splitSign: 0,
  splitClose: 0,
  managerPercent: 0,
  surveyorPercent: 0,
  brigadierPercent: 0,
  minPrepaidPercent: 0,
} as const;

function ruleKey(categoryId: string, officeId: string | null, role: SalaryRole): string {
  return `${categoryId}|${officeId ?? '*'}|${role}`;
}

/** Сотрудник с датированными начислениями (оклад, доплата): id + ФИО. */
type SalaryPerson = { userId: string; firstName: string | null; lastName: string | null };

/** Сотрудники, у которых есть периоды, без повторов — для списков начислений. */
function usersWithPeriods(
  groups: Iterable<
    Array<{ userId: string; user: { firstName: string | null; lastName: string | null } }>
  >,
): SalaryPerson[] {
  const seen = new Map<string, SalaryPerson>();
  for (const list of groups) {
    for (const row of list) {
      if (!seen.has(row.userId)) {
        seen.set(row.userId, {
          userId: row.userId,
          firstName: row.user.firstName,
          lastName: row.user.lastName,
        });
      }
    }
  }
  return [...seen.values()];
}

/** Загрузка всех периодов настроек для расчёта (оклады и доплаты можно ограничить сотрудником). */
export async function loadSalaryRateResolver(
  prisma: PrismaService,
  options: { employeeId?: string } = {},
): Promise<SalaryRateResolver> {
  const [params, rates, rules, salaries, transports, plans, assignments] = await Promise.all([
    prisma.salaryGlobalParams.findMany(),
    prisma.salaryCategoryRates.findMany(),
    prisma.salaryRateRule.findMany({ where: { isActive: true } }),
    prisma.salaryEmployeeSalary.findMany({
      where: {
        monthlySalary: { gt: 0 },
        ...(options.employeeId ? { userId: options.employeeId } : {}),
      },
      select: {
        id: true,
        userId: true,
        dateFrom: true,
        dateTo: true,
        monthlySalary: true,
        dayBasis: true,
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
    prisma.salaryEmployeeTransport.findMany({
      where: {
        monthlyAmount: { gt: 0 },
        ...(options.employeeId ? { userId: options.employeeId } : {}),
      },
      select: {
        id: true,
        userId: true,
        dateFrom: true,
        dateTo: true,
        monthlyAmount: true,
        user: { select: { id: true, firstName: true, lastName: true } },
      },
    }),
    prisma.salaryManagerSalesPlan.findMany(),
    // Назначения получателей фондов: получатель берётся на дату события
    prisma.salaryPersonAssignment.findMany({
      include: { user: { select: { id: true, firstName: true, lastName: true } } },
    }),
  ]);
  return new SalaryRateResolver({
    params,
    rates,
    rules,
    salaries,
    transports,
    plans,
    assignments,
  });
}

/** Ключ связки назначений: вид + направление (у глобальных видов — null). */
function assignmentKey(kind: SalaryAssignmentKind, categoryId: string | null): string {
  return categoryId === null ? kind : `${kind}|${categoryId}`;
}

/** Получатель периода назначения как «id + ФИО»; null — период «не назначен» или периодов нет. */
function personOf(
  row: {
    userId: string | null;
    user: { id: string; firstName: string | null; lastName: string | null } | null;
  } | null,
): SettingsPerson {
  if (!row?.userId || !row.user) return null;
  return row.user;
}
