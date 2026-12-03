import { apiFetch } from '@/shared/lib/api-fetch';
import { currentPeriod, getMoscowTodayIso, sortPeriods } from '@/shared/lib/effective-periods';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

function getAdminAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('admin_token') || localStorage.getItem('user_token');
  const headers: HeadersInit = { 'Content-Type': 'application/json' };
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function request<T>(url: string, init?: RequestInit, errorMessage?: string): Promise<T> {
  const res = await apiFetch(url, { ...init, headers: getAdminAuthHeaders() });
  if (!res.ok) {
    let message = errorMessage ?? 'Ошибка запроса';
    try {
      const body = (await res.json()) as { message?: string };
      if (body?.message)
        message = Array.isArray(body.message) ? body.message.join('; ') : body.message;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  if (res.status === 204) return undefined as T;
  return res.json() as Promise<T>;
}

// ===== Типы =====

/** Границы периода: «ГГГГ-ММ-ДД» (включительно), null — без границы. */
export interface SalaryPeriodDates {
  id: string;
  dateFrom: string | null;
  dateTo: string | null;
}

/** Общие параметры на период (непрерывная шкала: периоды вплотную, последний бессрочный). */
export interface SalaryGlobalParamsValues {
  taxPercent: number;
  /** Контролировать режим работы (удержания из оклада). */
  workModeEnforced: boolean;
  /** Удержание из оклада за каждое опоздание/ранний уход, ₽. */
  workModePenaltyRub: number;
  /** Учитывать автозакрытия (удержания из оклада за автозакрытые дни). */
  autoCloseEnforced: boolean;
  /** Удержание из оклада за каждое автозакрытие рабочего дня, ₽. */
  autoClosePenaltyRub: number;
  /** Начислять премию «QR + Н» (терминал < 50% продаж месяца). */
  cashQrBonusEnforced: boolean;
  /** Премия «QR + Н»: процент от не терминальных продаж месяца, %. */
  cashQrBonusPercent: number;
  /** Учитывать прогулы (удержание дневной доли оклада за прогул). */
  truancyEnforced: boolean;
  /** Премии за места по итогам продаж месяца (журнал ДП), ₽. */
  salesBonusFirstPlace: number;
  salesBonusSecondPlace: number;
  salesBonusThirdPlace: number;
  /** Минимальный уровень продаж менеджера за месяц для права на премию, ₽. */
  salesBonusMinSales: number;
  /** «Материалы» (оплаты журнала ДП с направлением «Материалы»): % менеджера от суммы оплаты. */
  materialsManagerPercent: number;
  /** «Материалы»: % ведущего специалиста от суммы оплаты. */
  materialsVsPercent: number;
  /** «Материалы»: удерживать налог из фонда ВС (по умолчанию налог не применяется). */
  materialsTaxEnforced: boolean;
}

export type SalaryGlobalParamsPeriod = SalaryPeriodDates & SalaryGlobalParamsValues;

/** Период в запросе сохранения: без id создаётся новый период, границы обязательны. */
export type SalaryPeriodInputBase = Omit<SalaryPeriodDates, 'id'> & { id?: string };

export type SalaryGlobalParamsPeriodInput = SalaryPeriodInputBase & SalaryGlobalParamsValues;

export interface SalaryCategoryRatesValues {
  vsPercent: number;
  splitSign: number;
  splitClose: number;
  managerPercent: number;
  surveyorPercent: number;
  brigadierPercent: number;
  /** Минимальная предоплата по договору для начала расчёта з/п, % (0 — не требуется). */
  minPrepaidPercent: number;
}

export type SalaryCategoryRatesPeriod = SalaryPeriodDates & SalaryCategoryRatesValues;
export type SalaryCategoryRatesPeriodInput = SalaryPeriodInputBase & SalaryCategoryRatesValues;

/**
 * Способ деления оклада на дневные доли (свой у периода оклада):
 * CALENDAR_DAYS — оклад / дней в месяце за каждый день месяца;
 * WORK_DAYS — оклад / рабочих дней в месяце за каждый рабочий день по графику сотрудника
 * (из настроек рабочих дней; выходные и праздники не начисляются).
 */
export type SalaryDayBasis = 'CALENDAR_DAYS' | 'WORK_DAYS';

/** Период оклада сотрудника. */
export interface SalaryEmployeeSalaryPeriod extends SalaryPeriodDates {
  monthlySalary: number;
  /** Способ деления оклада на дневные доли. */
  dayBasis: SalaryDayBasis;
}
export type SalaryEmployeeSalaryPeriodInput = SalaryPeriodInputBase & {
  monthlySalary: number;
  dayBasis: SalaryDayBasis;
};

/** Оклад сотрудника: периоды действия (вне периодов оклада нет). */
export interface SalaryEmployeeSalaryEntry {
  userId: string;
  userName: string | null;
  periods: SalaryEmployeeSalaryPeriod[];
}

/** Период доплаты «транспортные» сотрудника. */
export interface SalaryEmployeeTransportPeriod extends SalaryPeriodDates {
  monthlyAmount: number;
}
export type SalaryEmployeeTransportPeriodInput = SalaryPeriodInputBase & { monthlyAmount: number };

/** Доплата «транспортные» сотрудника: периоды действия (вне периодов доплаты нет). */
export interface SalaryEmployeeTransportEntry {
  userId: string;
  userName: string | null;
  periods: SalaryEmployeeTransportPeriod[];
}

/** Индивидуальный план продаж менеджера: 3 порога объёма за месяц + премии за них. */
export interface SalarySalesPlanValues {
  threshold1: number;
  threshold2: number;
  threshold3: number;
  percent1: number;
  percent2: number;
  percent3: number;
}

export type SalarySalesPlanPeriod = SalaryPeriodDates & SalarySalesPlanValues;
export type SalarySalesPlanPeriodInput = SalaryPeriodInputBase & SalarySalesPlanValues;

export interface SalarySalesPlanEntry {
  userId: string;
  userName: string | null;
  periods: SalarySalesPlanPeriod[];
}

/** Период назначения получателя фонда: кто, с какой даты и по какую (null — без границы). */
export interface SalaryAssignmentPeriod extends SalaryPeriodDates {
  /** Сотрудник-получатель; null — не назначен. */
  userId: string | null;
  userName: string | null;
}

/** Период назначения в запросе сохранения. */
export type SalaryAssignmentPeriodInput = SalaryPeriodInputBase & { userId: string | null };

/** Вид назначения: ведущий направления (с categoryId), ведущий по «Материалам», бригадир. */
export type SalaryAssignmentKind = 'LEAD' | 'MATERIALS_LEAD' | 'BRIGADIER';

export interface SalaryGlobalSettings {
  /** Бригадир, действующий на сегодня (из brigadierPeriods); null — не назначен. */
  brigadierUserId: string | null;
  brigadierName: string | null;
  /** Ведущий специалист по «Материалам» на сегодня (из materialsLeadPeriods); null — не назначен. */
  materialsLeadSpecialistUserId: string | null;
  materialsLeadSpecialistName: string | null;
  /** История назначений по периодам (хронологически, непрерывная шкала). */
  brigadierPeriods: SalaryAssignmentPeriod[];
  materialsLeadPeriods: SalaryAssignmentPeriod[];
  updatedAt: string | null;
  /** Общие параметры по периодам (хронологически). */
  paramsPeriods: SalaryGlobalParamsPeriod[];
}

export interface SalaryRateRule {
  id: string;
  officeId: string | null;
  officeName: string | null;
  role: string;
  percent: number;
  isActive: boolean;
  dateFrom: string | null;
  dateTo: string | null;
}

export interface SalaryRateRuleInput {
  id?: string;
  officeId?: string | null;
  role?: string;
  percent: number;
  dateFrom?: string | null;
  dateTo?: string | null;
  isActive?: boolean;
}

export interface SalaryCategory {
  id: string;
  code: string;
  name: string;
  /** Ведущий специалист направления, действующий на сегодня (из leadPeriods); null — не назначен. */
  leadSpecialistUserId: string | null;
  leadSpecialistName: string | null;
  /** История назначений ведущего по периодам (хронологически, непрерывная шкала). */
  leadPeriods: SalaryAssignmentPeriod[];
  isActive: boolean;
  sortOrder: number;
  /** Ставки по периодам (непрерывная шкала, хронологически). */
  ratePeriods: SalaryCategoryRatesPeriod[];
  rateRules: SalaryRateRule[];
  /** Ставки, действующие на сегодня (из ratePeriods) — для отображения и форм. */
  vsPercent: number;
  splitSign: number;
  splitClose: number;
  managerPercent: number;
  surveyorPercent: number;
  brigadierPercent: number;
  minPrepaidPercent: number;
}

/** Создание направления: справочные поля + ставки первого периода (ведущий назначается отдельно — по периодам). */
export type SalaryCategoryCreateInput = { code: string; name: string } & Partial<
  SalaryCategoryRatesValues & {
    isActive: boolean;
    sortOrder: number;
  }
>;

/** Справочные поля направления (ставки и ведущий специалист меняются отдельно — по периодам). */
export type SalaryCategoryUpdateInput = Partial<
  Pick<SalaryCategory, 'code' | 'name' | 'isActive' | 'sortOrder'>
>;

export interface SalarySettings {
  global: SalaryGlobalSettings;
  employeeSalaries: SalaryEmployeeSalaryEntry[];
  employeeTransports: SalaryEmployeeTransportEntry[];
  managerSalesPlans: SalarySalesPlanEntry[];
  roles: Record<string, string>;
  categories: SalaryCategory[];
}

export interface SalaryExtraBillInput {
  id?: string;
  amount: number;
  date: string;
  note?: string | null;
}

export interface SalaryExtraBill extends SalaryExtraBillInput {
  id: string;
}

export interface SalaryContract {
  id: string;
  officeId: string;
  officeName: string;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  number: string;
  signedAt: string;
  closedAt: string | null;
  customerName: string | null;
  managerId: string | null;
  managerName: string | null;
  surveyorId: string | null;
  surveyorName: string | null;
  managerHandled: boolean;
  surveyorHandled: boolean;
  baseAmount: number;
  /** Дата внесения минимальной предоплаты (старт расчёта з/п); null — не внесена/не требуется. */
  prepaidReachedAt: string | null;
  managerPercentOverride: number | null;
  surveyorPercentOverride: number | null;
  vsPercentOverride: number | null;
  brigadierPercentOverride: number | null;
  /** id пакета договора, из которого запись создана синхронизацией (null — ручная). */
  sourcePackageId: string | null;
  source: string | null;
  note: string | null;
  extraBills: SalaryExtraBill[];
  createdAt: string;
  updatedAt: string;
}

export interface SalaryContractsList {
  total: number;
  page: number;
  limit: number;
  items: SalaryContract[];
}

export interface SalaryCalcRow {
  id: string;
  officeId: string;
  officeName: string;
  categoryId: string;
  categoryCode: string;
  categoryName: string;
  number: string;
  signedAt: string;
  closedAt: string | null;
  customerName: string | null;
  managerId: string | null;
  managerName: string | null;
  surveyorId: string | null;
  surveyorName: string | null;
  managerHandled: boolean;
  surveyorHandled: boolean;
  baseAmount: number;
  /** Оплачено деньгами по договору; null — ручная запись без пакета-источника. */
  paidAmount: number | null;
  /** Оплачено, % от полной стоимости (договор + доп. соглашения); null — нет данных. */
  paidPercent: number | null;
  /** Дата внесения минимальной предоплаты; null — не требуется или ещё не внесена. */
  prepaidReachedAt: string | null;
  /** Минимальная предоплата направления, % (0 — не требуется). */
  minPrepaidPercent: number;
  /** Минимальная предоплата требуется, но ещё не внесена — з/п по договору не считается. */
  awaitingPrepaid: boolean;
  /** Дата, к которой отнесена доля «при заключении» (с учётом сдвига на предоплату). */
  signDate: string | null;
  extraBillsAmount: number;
  /** Доп. соглашения, вошедшие в расчёт (дата в периоде); percent — ставка менеджера на дату ДС. */
  extraBills: Array<{ date: string; amount: number; percent?: number }>;
  percents: { manager: number; surveyor: number; vs: number; brigadier: number };
  split: { sign: number; close: number };
  parts: { sign: number; close: number; extra: number };
  /** Множитель «нет» договора (единый или средневзвешенный, если налог менялся). */
  netFactor?: number;
  /** Ставки частей договора: событие, его дата и ставка на эту дату. */
  rateParts?: Array<{
    kind: 'sign' | 'close' | 'extra';
    date: string;
    amount: number;
    percents: { manager: number; surveyor: number; vs: number; brigadier: number };
    split: { sign: number; close: number };
    netFactor: number;
    /** Доли фондов события и их получатели на дату события (в старых снапшотах нет). */
    vsAmount?: number;
    vsAmountNet?: number;
    brigadierAmount?: number;
    brigadierAmountNet?: number;
    lead?: SalaryFundRecipient;
    brigadierPerson?: SalaryFundRecipient;
  }>;
  /** На события периода действовали разные ставки или налог. */
  ratesChanged?: boolean;
  /** Фонд ВС строки по получателям — ведущим на дату каждого события (сумма = vsAmountNet);
   *  в старых снапшотах нет. */
  vsParts?: SalaryFundPart[];
  /** Бригадирский фонд строки по получателям — бригадирам на дату события. */
  brigadierParts?: SalaryFundPart[];
  /** Кому фактически начислена доля менеджера: совпадает с менеджером договора,
   *  кроме периода подмены (отпуск/больничный) — тогда часть уходит подменяющему. */
  creditedManagers?: Array<{
    userId: string | null;
    userName: string | null;
    amount: number;
    /** За кого начислено подменяющему (иначе null). */
    substitutedForManagerId: string | null;
    substitutedForManagerName: string | null;
  }>;
  /** Часть суммы строки ушла подменяющему за менеджера договора (бейдж «подмена»). */
  substitutionApplied?: boolean;
  managerAmount: number;
  surveyorAmount: number;
  vsAmount: number;
  brigadierAmount: number;
  /** К выплате (налог удержан на дату каждого события); в старых снапшотах нет. */
  surveyorAmountNet?: number;
  vsAmountNet?: number;
  brigadierAmountNet?: number;
  signedInPeriod: boolean;
  closedInPeriod: boolean;
  totalAmount: number;
}

/** Оплата «Материалы» журнала ДП (направление записи — «Материалы»), вошедшая в расчёт з/п. */
export interface SalaryMaterialsRow {
  /** Id записи журнала ДП. */
  id: string;
  /** Дата оплаты (YYYY-MM-DD). */
  paymentDate: string;
  /** Сумма оплаты со знаком: изъятие/возврат — отрицательная. */
  amount: number;
  contractNumber: string | null;
  customerName: string | null;
  /** Основание записи ДП. */
  basis: string | null;
  managerId: string | null;
  managerName: string | null;
  /** Ставки на дату оплаты, %. */
  percents: { manager: number; vs: number };
  /** Удерживается ли налог из фонда ВС на дату оплаты. */
  taxEnforced: boolean;
  /** З/п менеджера (без вычета налога). */
  managerAmount: number;
  /** Фонд ВС: начислено и к выплате. */
  vsAmount: number;
  vsAmountNet: number;
  /** Ведущий специалист по «Материалам» на дату оплаты — получатель фонда ВС строки
   *  (смена ведущего не пересчитывает прошлые оплаты); null — не назначен. В старых снапшотах нет. */
  leadUserId?: string | null;
  leadUserName?: string | null;
  /** Кому фактически начислена доля менеджера: менеджер записи, кроме периода подмены
   *  (отпуск/больничный) — тогда она уходит подменяющему. */
  creditedManagers?: Array<{
    userId: string | null;
    userName: string | null;
    amount: number;
    /** За кого начислено подменяющему (иначе null). */
    substitutedForManagerId: string | null;
    substitutedForManagerName: string | null;
  }>;
  /** Сумма ушла подменяющему за менеджера записи (бейдж «подмена»). */
  substitutionApplied?: boolean;
}

/** Получатель фонда на дату события; userId null — не назначен. */
export interface SalaryFundRecipient {
  userId: string | null;
  userName: string | null;
}

/** Доля фонда строки, начисленная получателю: начислено и к выплате. */
export interface SalaryFundPart {
  userId: string;
  userName: string | null;
  amount: number;
  amountNet: number;
}

/** Итоги «Материалов» за период расчёта. */
export interface SalaryMaterialsSummary {
  /** Ставки на конец периода расчёта — для справки. */
  managerPercent: number;
  vsPercent: number;
  taxEnforced: boolean;
  /** Ведущий специалист по «Материалам» на конец периода — для справки (как ставки);
   *  начисления по получателям — из leadUserId строк. null — не назначен. */
  leadSpecialistUserId: string | null;
  leadSpecialistName: string | null;
  /** Сумма оплат «Материалы», вошедших в период (со знаком). */
  paymentsAmount: number;
  /** Начислено менеджерам (без налога). */
  managerAmount: number;
  /** Фонд ВС: начислено и к выплате. */
  vsAmount: number;
  vsAmountNet: number;
}

export interface SalaryCalcResult {
  period: { from: string; to: string };
  settings: {
    taxPercent: number;
    netFactor: number;
    /** Премия «QR + Н»: процент от не терминальных продаж, %. */
    cashQrBonusPercent?: number;
  };
  totals: {
    contractsCount: number;
    managerPersonalTotal: number;
    managerPersonalNet: number;
    surveyorFund: number;
    surveyorFundNet: number;
    brigadierFund: number;
    brigadierTotal: number;
    brigadierTotalNet: number;
    vsTotal: number;
    /** Сумма окладов, начисленных за период. */
    salariesTotal?: number;
    /** Сумма доплат «транспортные», начисленных за период. */
    transportAllowancesTotal?: number;
    /** Сумма премий за места по итогам продаж. */
    salesBonusesTotal?: number;
    /** Сумма премий за выполнение плана продаж. */
    salesPlanBonusesTotal?: number;
    /** Сумма премий «QR + Н». */
    cashQrBonusesTotal?: number;
    stats: { signedCount: number; signedAmount: number; closedCount: number; closedAmount: number };
  };
  /** Оклады за период: за каждый день — дневная доля оклада, действующего на этот день
   * (оклад / делитель способа деления этого дня); при включённых контроле режима / учёте
   * автозакрытий / прогулов из оклада вычитаются соответствующие удержания. */
  salaries?: Array<{
    userId: string;
    userName: string | null;
    monthlySalary: number;
    /** Способ деления оклада на дневные доли, действующий на последний начисленный день
     * (в старых зафиксированных ведомостях нет — по календарным дням). */
    dayBasis?: SalaryDayBasis;
    days: number;
    violationsCount?: number;
    penalty?: number;
    autoCloseCount?: number;
    autoClosePenalty?: number;
    truancyDays?: number;
    truancyDeduction?: number;
    /** Расшифровка удержаний по событиям (дата, основание, минуты, сумма). */
    deductions?: MySalaryDeduction[];
    /** Начисление по периодам оклада (несколько, если оклад менялся внутри периода). */
    parts?: Array<{
      dateFrom: string;
      dateTo: string;
      monthlySalary: number;
      /** На сколько долей делится оклад: дней в месяце или рабочих дней месяца по графику. */
      divisor?: number;
      days: number;
      amount: number;
    }>;
    amount: number;
  }>;
  /** Доплаты «транспортные» за период: индивидуальная месячная сумма сотрудника начисляется
   * по календарным дням (1/N за каждый день), без удержаний; способ деления оклада не влияет. */
  transportAllowances?: Array<{
    userId: string;
    userName: string | null;
    /** Месячная сумма, действующая на последний начисленный день периода. */
    monthlyAmount: number;
    days: number;
    /** Начисление по периодам доплаты (несколько, если сумма менялась внутри периода). */
    parts?: Array<{
      dateFrom: string;
      dateTo: string;
      monthlyAmount: number;
      days: number;
      amount: number;
    }>;
    amount: number;
  }>;
  /** Премии за места по итогам продаж за завершённые месяцы (журнал ДП). */
  salesBonuses?: Array<{
    userId: string;
    userName: string | null;
    month: string;
    place: number;
    salesAmount: number;
    amount: number;
  }>;
  /** Премии за выполнение плана продаж (пороги → % от з/п по договорам). */
  salesPlanBonuses?: Array<{
    userId: string;
    userName: string | null;
    month: string;
    salesAmount: number;
    reachedTiers: number;
    percent: number;
    baseAmount: number;
    amount: number;
  }>;
  /** Премии «QR + Н»: терминал < 50% продаж → % от остальных продаж. */
  cashQrBonuses?: Array<{
    userId: string;
    userName: string | null;
    month: string;
    totalSales: number;
    terminalSales: number;
    otherSales: number;
    terminalShare: number;
    amount: number;
  }>;
  /** Кому начислен бригадирский фонд: бригадир на конец периода — для справки. */
  brigadier: {
    userId: string | null;
    userName: string | null;
    total: number;
    totalNet: number;
    /** Фонд по получателям — бригадирам на дату события (сумма = totalNet). В старых снапшотах нет. */
    brigadiers?: SalaryFundPart[];
  };
  vsByCategory: Array<{
    categoryId: string;
    categoryCode: string;
    categoryName: string;
    vsPercent: number;
    gross: number;
    net: number;
    /** Ведущий специалист на конец периода — для справки (как ставка); null — не назначен. */
    userId: string | null;
    userName: string | null;
    /** Фонд по получателям — ведущим на дату события (сумма = gross / net). В старых снапшотах нет. */
    leads?: SalaryFundPart[];
  }>;
  /** З/п ведущих специалистов — по получателям фондов на дату события. */
  byLeadSpecialist: Array<{
    userId: string;
    userName: string | null;
    categories: string[];
    amount: number;
    amountNet: number;
  }>;
  byManager: Array<{
    managerId: string | null;
    managerName: string;
    amount: number;
    contractsCount: number;
    /** Из начислений — оплаты «Материалов» журнала ДП (входят в сумму менеджера). */
    materialsPaymentsCount?: number;
  }>;
  bySurveyor: Array<{
    surveyorId: string | null;
    surveyorName: string;
    amount: number;
    /** К выплате (налог на дату события); в старых снапшотах нет. */
    amountNet?: number;
    contractsCount: number;
  }>;
  byOffice: Array<{
    officeId: string;
    officeName: string;
    byCategory: Array<{
      categoryId: string;
      categoryCode: string;
      categoryName: string;
      managerAmount: number;
      surveyorAmount: number;
      vsAmount: number;
      brigadierAmount: number;
      /** К выплате (налог на дату события); в старых снапшотах нет. */
      surveyorAmountNet?: number;
      vsAmountNet?: number;
      brigadierAmountNet?: number;
      signedCount: number;
      signedAmount: number;
      closedCount: number;
      closedAmount: number;
      contractsCount: number;
    }>;
    totals: {
      vsAmount: number;
      brigadierAmount: number;
      vsAmountNet?: number;
      brigadierAmountNet?: number;
    };
  }>;
  rows: SalaryCalcRow[];
  /** «Материалы» — оплаты журнала ДП с направлением «Материалы»: итоги и строки расчёта
   * (менеджеру — % от суммы оплаты, ведущему специалисту по «Материалам» — % от суммы;
   * налог на фонд ВС — только если включён в настройках). */
  materials?: SalaryMaterialsSummary & { rows: SalaryMaterialsRow[] };
}

export interface SalarySettlementListItem {
  id: string;
  dateFrom: string;
  dateTo: string;
  status: 'DRAFT' | 'CONFIRMED';
  createdAt: string;
  createdByName: string | null;
}

export interface SalarySettlement extends SalarySettlementListItem {
  snapshot: SalaryCalcResult;
}

// ===== Настройки =====

const RATE_KEYS = [
  'vsPercent',
  'splitSign',
  'splitClose',
  'managerPercent',
  'surveyorPercent',
  'brigadierPercent',
  'minPrepaidPercent',
] as const satisfies readonly (keyof SalaryCategoryRatesValues)[];

/** Ставки направления на сегодня (из периодов) — для отображения; нет периодов — нули. */
function currentRates(category: SalaryCategory): SalaryCategoryRatesValues {
  const period = currentPeriod(category.ratePeriods, getMoscowTodayIso());
  return Object.fromEntries(
    RATE_KEYS.map((key) => [key, period?.[key] ?? 0])
  ) as unknown as SalaryCategoryRatesValues;
}

/** Значения полей периода (без id и границ) — для отправки в API и сравнения. */
function pickValues<T, K extends readonly (keyof T)[]>(period: T, keys: K): Pick<T, K[number]> {
  const source = period as Record<string, unknown>;
  const out = {} as Record<string, unknown>;
  for (const key of keys) out[key as string] = source[key as string];
  return out as Pick<T, K[number]>;
}

const GLOBAL_PARAM_KEYS = [
  'taxPercent',
  'workModeEnforced',
  'workModePenaltyRub',
  'autoCloseEnforced',
  'autoClosePenaltyRub',
  'cashQrBonusEnforced',
  'cashQrBonusPercent',
  'truancyEnforced',
  'salesBonusFirstPlace',
  'salesBonusSecondPlace',
  'salesBonusThirdPlace',
  'salesBonusMinSales',
  'materialsManagerPercent',
  'materialsVsPercent',
  'materialsTaxEnforced',
] as const satisfies readonly (keyof SalaryGlobalParamsValues)[];

export const SALARY_GLOBAL_PARAM_KEYS = GLOBAL_PARAM_KEYS;
export const SALARY_CATEGORY_RATE_KEYS = RATE_KEYS;
export const SALARY_SALES_PLAN_KEYS = [
  'threshold1',
  'threshold2',
  'threshold3',
  'percent1',
  'percent2',
  'percent3',
] as const satisfies readonly (keyof SalarySalesPlanValues)[];

export function pickGlobalParamValues(period: SalaryGlobalParamsPeriodInput) {
  return pickValues(period, GLOBAL_PARAM_KEYS);
}

export function pickCategoryRateValues(period: SalaryCategoryRatesPeriodInput) {
  return pickValues(period, RATE_KEYS);
}

export function pickSalesPlanValues(period: SalarySalesPlanPeriodInput) {
  return pickValues(period, SALARY_SALES_PLAN_KEYS);
}

export function getSalarySettings(): Promise<SalarySettings> {
  return request<SalarySettings>(
    `${API_URL}/admin/salary/settings`,
    {},
    'Не удалось загрузить настройки расчёта з/п'
  ).then((settings) => ({
    ...settings,
    categories: settings.categories.map((category) => ({
      ...currentRates(category),
      id: category.id,
      code: category.code,
      name: category.name,
      leadSpecialistUserId: category.leadSpecialistUserId,
      leadSpecialistName: category.leadSpecialistName,
      leadPeriods: sortPeriods(category.leadPeriods),
      isActive: category.isActive,
      sortOrder: category.sortOrder,
      ratePeriods: sortPeriods(category.ratePeriods),
      rateRules: category.rateRules,
    })),
    global: {
      ...settings.global,
      paramsPeriods: sortPeriods(settings.global.paramsPeriods),
      brigadierPeriods: sortPeriods(settings.global.brigadierPeriods),
      materialsLeadPeriods: sortPeriods(settings.global.materialsLeadPeriods),
    },
  }));
}

/** Список периодов для запроса: только id (если есть), границы и значения. */
function toPeriodInputs<T extends SalaryPeriodInputBase, K extends readonly (keyof T)[]>(
  periods: T[],
  keys: K
): Array<SalaryPeriodInputBase & Pick<T, K[number]>> {
  return sortPeriods(periods).map((period) => {
    const values = pickValues(period, keys) as Record<string, unknown>;
    return {
      ...values,
      ...(period.id ? { id: period.id } : {}),
      dateFrom: period.dateFrom,
      dateTo: period.dateTo,
    } as unknown as SalaryPeriodInputBase & Pick<T, K[number]>;
  });
}

/** Общие параметры: полный список периодов (непрерывная шкала). */
export function saveSalaryGlobalParams(
  periods: SalaryGlobalParamsPeriodInput[]
): Promise<SalaryGlobalParamsPeriod[]> {
  return request(
    `${API_URL}/admin/salary/settings/global-params`,
    {
      method: 'PUT',
      body: JSON.stringify({ periods: toPeriodInputs(periods, GLOBAL_PARAM_KEYS) }),
    },
    'Не удалось сохранить параметры расчёта'
  );
}

/**
 * Назначение получателя фонда по периодам: полный список периодов (непрерывная шкала).
 * categoryId — только для ведущего направления (LEAD); пустой список — никогда не был назначен.
 */
export function saveSalaryAssignmentPeriods(
  kind: SalaryAssignmentKind,
  categoryId: string | null,
  periods: SalaryAssignmentPeriodInput[]
): Promise<SalaryAssignmentPeriod[]> {
  const base = `${API_URL}/admin/salary/settings/assignments/${kind}`;
  return request(
    categoryId ? `${base}/${categoryId}` : base,
    { method: 'PUT', body: JSON.stringify({ periods: toPeriodInputs(periods, ['userId']) }) },
    'Не удалось сохранить назначение'
  );
}

export function createSalaryCategory(dto: SalaryCategoryCreateInput): Promise<unknown> {
  return request(
    `${API_URL}/admin/salary/settings/categories`,
    { method: 'POST', body: JSON.stringify(dto) },
    'Не удалось создать направление'
  );
}

export function updateSalaryCategory(id: string, dto: SalaryCategoryUpdateInput): Promise<unknown> {
  return request(
    `${API_URL}/admin/salary/settings/categories/${id}`,
    { method: 'PATCH', body: JSON.stringify(dto) },
    'Не удалось сохранить направление'
  );
}

/** Ставки направления: полный список периодов (непрерывная шкала). */
export function saveSalaryCategoryRates(
  categoryId: string,
  periods: SalaryCategoryRatesPeriodInput[]
): Promise<SalaryCategoryRatesPeriod[]> {
  return request(
    `${API_URL}/admin/salary/settings/categories/${categoryId}/rates`,
    { method: 'PUT', body: JSON.stringify({ periods: toPeriodInputs(periods, RATE_KEYS) }) },
    'Не удалось сохранить ставки направления'
  );
}

export function deleteSalaryCategory(id: string): Promise<{ ok: boolean }> {
  return request(
    `${API_URL}/admin/salary/settings/categories/${id}`,
    { method: 'DELETE' },
    'Не удалось удалить направление'
  );
}

export function upsertSalaryRateRule(
  categoryId: string,
  dto: SalaryRateRuleInput
): Promise<{ id: string }> {
  return request(
    `${API_URL}/admin/salary/settings/categories/${categoryId}/rate-rules`,
    { method: 'PUT', body: JSON.stringify(dto) },
    'Не удалось сохранить правило ставок'
  );
}

export function deleteSalaryRateRule(categoryId: string, ruleId: string): Promise<{ ok: boolean }> {
  return request(
    `${API_URL}/admin/salary/settings/categories/${categoryId}/rate-rules/${ruleId}`,
    { method: 'DELETE' },
    'Не удалось удалить правило ставок'
  );
}

/** Оклад сотрудника: полный список периодов. */
export function saveSalaryEmployeePeriods(
  userId: string,
  periods: SalaryEmployeeSalaryPeriodInput[]
): Promise<SalaryEmployeeSalaryEntry> {
  return request(
    `${API_URL}/admin/salary/settings/employee-salaries/${userId}`,
    {
      method: 'PUT',
      body: JSON.stringify({
        periods: toPeriodInputs(periods, ['monthlySalary', 'dayBasis'] as const),
      }),
    },
    'Не удалось сохранить оклад'
  );
}

export function deleteSalaryEmployeePeriods(userId: string): Promise<{ ok: boolean }> {
  return request(
    `${API_URL}/admin/salary/settings/employee-salaries/${userId}`,
    { method: 'DELETE' },
    'Не удалось удалить оклад'
  );
}

/** Доплата «транспортные» сотрудника: полный список периодов. */
export function saveSalaryEmployeeTransportPeriods(
  userId: string,
  periods: SalaryEmployeeTransportPeriodInput[]
): Promise<SalaryEmployeeTransportEntry> {
  return request(
    `${API_URL}/admin/salary/settings/employee-transports/${userId}`,
    {
      method: 'PUT',
      body: JSON.stringify({ periods: toPeriodInputs(periods, ['monthlyAmount'] as const) }),
    },
    'Не удалось сохранить доплату «транспортные»'
  );
}

export function deleteSalaryEmployeeTransportPeriods(userId: string): Promise<{ ok: boolean }> {
  return request(
    `${API_URL}/admin/salary/settings/employee-transports/${userId}`,
    { method: 'DELETE' },
    'Не удалось удалить доплату «транспортные»'
  );
}

/** План продаж менеджера: полный список периодов. */
export function saveSalarySalesPlanPeriods(
  userId: string,
  periods: SalarySalesPlanPeriodInput[]
): Promise<SalarySalesPlanEntry> {
  return request(
    `${API_URL}/admin/salary/settings/sales-plans/${userId}`,
    {
      method: 'PUT',
      body: JSON.stringify({ periods: toPeriodInputs(periods, SALARY_SALES_PLAN_KEYS) }),
    },
    'Не удалось сохранить план продаж'
  );
}

export function deleteSalarySalesPlanPeriods(userId: string): Promise<{ ok: boolean }> {
  return request(
    `${API_URL}/admin/salary/settings/sales-plans/${userId}`,
    { method: 'DELETE' },
    'Не удалось удалить план продаж'
  );
}

/**
 * Сумма к выплате: из поля «нет» расчёта (налог мог меняться внутри периода),
 * а для старых зафиксированных ведомостей — умножением на множитель периода.
 */
export function netAmount(
  value: number,
  net: number | undefined,
  netFactor: number | undefined
): number {
  if (net !== undefined) return net;
  return Math.round(value * (netFactor ?? 1) * 100) / 100;
}

// ===== Договоры =====

export function getSalaryContracts(
  params: {
    officeId?: string;
    categoryId?: string;
    dateFrom?: string;
    dateTo?: string;
    search?: string;
    /** Тип записи: 'auto' — синхронизированы из договоров, 'manual' — внесены вручную. */
    entryKind?: 'auto' | 'manual';
    page?: number;
    limit?: number;
  } = {}
): Promise<SalaryContractsList> {
  const qs = new URLSearchParams();
  Object.entries(params).forEach(([key, value]) => {
    if (value !== undefined && value !== null && value !== '') qs.set(key, String(value));
  });
  return request(
    `${API_URL}/admin/salary/contracts?${qs.toString()}`,
    {},
    'Не удалось загрузить договоры'
  );
}

/** Payload создания/обновления договора расчёта з/п. */
export interface SalaryContractPayload {
  officeId: string;
  categoryId: string;
  number: string;
  signedAt: string | null;
  closedAt: string | null;
  customerName: string | null;
  managerId: string | null;
  managerName: string | null;
  surveyorId: string | null;
  surveyorName: string | null;
  surveyorHandled: boolean;
  baseAmount: number;
  managerPercentOverride: number | null;
  surveyorPercentOverride: number | null;
  vsPercentOverride: number | null;
  brigadierPercentOverride: number | null;
  /** Дата внесения минимальной предоплаты (старт расчёта з/п); null — не внесена/не требуется. */
  prepaidReachedAt: string | null;
  source: string | null;
  note: string | null;
  extraBills: Array<{ amount: number; date: string; note: string | null }>;
}

export function createSalaryContract(dto: SalaryContractPayload): Promise<SalaryContract> {
  return request(
    `${API_URL}/admin/salary/contracts`,
    { method: 'POST', body: JSON.stringify(dto) },
    'Не удалось создать договор'
  );
}

export function updateSalaryContract(
  id: string,
  dto: Partial<SalaryContractPayload>
): Promise<SalaryContract> {
  return request(
    `${API_URL}/admin/salary/contracts/${id}`,
    { method: 'PATCH', body: JSON.stringify(dto) },
    'Не удалось сохранить договор'
  );
}

export function deleteSalaryContract(id: string): Promise<{ ok: boolean }> {
  return request(
    `${API_URL}/admin/salary/contracts/${id}`,
    { method: 'DELETE' },
    'Не удалось удалить договор'
  );
}

/** Итог синхронизации реестра з/п с договорами раздела «Договоры». */
export interface SalaryContractsSyncReport {
  created: number;
  updated: number;
  /** Ручные записи, «усыновлённые» синхронизацией по совпадению «офис + №». */
  adopted: number;
  skipped: Array<{ number: string; reason: string }>;
}

export function syncSalaryContracts(): Promise<SalaryContractsSyncReport> {
  return request(
    `${API_URL}/admin/salary/contracts/sync`,
    { method: 'POST' },
    'Не удалось синхронизировать договоры'
  );
}

// ===== Расчёт =====

export function calculateSalary(params: {
  dateFrom: string;
  dateTo: string;
  officeId?: string;
  employeeId?: string;
}): Promise<SalaryCalcResult> {
  const qs = new URLSearchParams({ dateFrom: params.dateFrom, dateTo: params.dateTo });
  if (params.officeId) qs.set('officeId', params.officeId);
  if (params.employeeId) qs.set('employeeId', params.employeeId);
  return request(
    `${API_URL}/admin/salary/calculate?${qs.toString()}`,
    {},
    'Не удалось рассчитать з/п'
  );
}

// ===== Моя з/п =====

export interface MySalaryContractPart {
  role: string;
  amount: number;
  /** Для роли «менеджер»: за кого начислено, когда строка — подмена (отпуск/больничный). */
  substitutedFor?: string | null;
}

export interface MySalaryContract {
  id: string;
  number: string;
  categoryName: string;
  officeName: string;
  signedAt: string | null;
  closedAt: string | null;
  customerName: string | null;
  baseAmount: number;
  roles: string[];
  parts: MySalaryContractPart[];
  payout: number;
}

/** Личный расчёт текущего сотрудника: суммы по ролям (итоговые к выплате) и договоры. */
export interface MySalaryResult {
  period: { from: string; to: string };
  employee: { userId: string; userName: string };
  payouts: {
    manager: number;
    managerContracts: number;
    /** Оплаты «Материалов» журнала ДП — входят в сумму менеджера. */
    managerMaterialsPayments?: number;
    surveyor: number;
    surveyorContracts: number;
    vs: number;
    vsCategories: string[];
    brigadier: number;
    isBrigadier: boolean;
    /** Оклад за период (дневные доли оклада за дни периода — способ деления в salaryDayBasis). */
    salary?: number;
    /** Доплата «транспортные» за период (1/N месячной суммы за каждый день). */
    transport?: number;
    /** Премия за место по итогам продаж за прошедшие месяцы. */
    bonus?: number;
    /** Премия за выполнение плана продаж. */
    planBonus?: number;
    /** Премия «QR + Н». */
    cashQrBonus?: number;
    total: number;
  };
  contracts: MySalaryContract[];
  /** Оплаты «Материалов» журнала ДП, по которым сотрудник получил начисление. */
  materialsPayments?: MySalaryMaterialsPayment[];
  /** Расшифровка удержаний из оклада: дата, основание, минуты, сумма. */
  deductions?: MySalaryDeduction[];
  /** Способ деления оклада на дневные доли (по календарным / по рабочим дням графика);
   *  null — оклада нет. */
  salaryDayBasis?: SalaryDayBasis | null;
}

/** Оплата «Материалов» в личном расчёте: роль сотрудника и сумма по ней. */
export interface MySalaryMaterialsPayment {
  id: string;
  /** Дата оплаты (YYYY-MM-DD). */
  paymentDate: string;
  /** Сумма оплаты (со знаком). */
  amount: number;
  contractNumber: string | null;
  customerName: string | null;
  roles: string[];
  parts: MySalaryContractPart[];
  payout: number;
}

/** Одно удержание из оклада (контроль режима, автозакрытия, прогулы). */
export interface MySalaryDeduction {
  /** Дата события (YYYY-MM-DD). */
  date: string;
  /** Опоздание / ранний уход / автозакрытие дня / прогул. */
  kind: 'LATE' | 'EARLY_LEAVE' | 'AUTO_CLOSE' | 'TRUANCY';
  /** На сколько минут (для опоздания и раннего ухода). */
  minutes: number | null;
  amount: number;
}

export function getMySalary(params: { dateFrom: string; dateTo: string }): Promise<MySalaryResult> {
  const qs = new URLSearchParams({ dateFrom: params.dateFrom, dateTo: params.dateTo });
  return request(`${API_URL}/admin/salary/my?${qs.toString()}`, {}, 'Не удалось загрузить з/п');
}

export function getSalarySettlements(): Promise<SalarySettlementListItem[]> {
  return request(
    `${API_URL}/admin/salary/settlements`,
    {},
    'Не удалось загрузить зафиксированные расчёты'
  );
}

export function getSalarySettlement(id: string): Promise<SalarySettlement> {
  return request(`${API_URL}/admin/salary/settlements/${id}`, {}, 'Не удалось загрузить расчёт');
}

export function createSalarySettlement(dto: {
  dateFrom: string;
  dateTo: string;
}): Promise<{ id: string }> {
  return request(
    `${API_URL}/admin/salary/settlements`,
    { method: 'POST', body: JSON.stringify(dto) },
    'Не удалось зафиксировать расчёт'
  );
}

export function confirmSalarySettlement(id: string): Promise<{ id: string }> {
  return request(
    `${API_URL}/admin/salary/settlements/${id}/confirm`,
    { method: 'PUT' },
    'Не удалось подтвердить расчёт'
  );
}

export function deleteSalarySettlement(id: string): Promise<{ ok: boolean }> {
  return request(
    `${API_URL}/admin/salary/settlements/${id}`,
    { method: 'DELETE' },
    'Не удалось удалить расчёт'
  );
}

// ===== Подмены менеджеров (отпуск / длительный больничный) =====

export interface ManagerSubstitution {
  id: string;
  absentManagerId: string;
  substituteManagerId: string;
  dateFrom: string;
  dateTo: string;
  comment: string | null;
  createdAt: string;
  updatedAt: string;
  absentManager: { id: string; name: string };
  substituteManager: { id: string; name: string };
  /** 'active' — идёт сейчас, 'upcoming' — предстоит, 'past' — закончилась. */
  status: 'active' | 'upcoming' | 'past';
}

export interface ManagerSubstitutionPayload {
  absentManagerId: string;
  substituteManagerId: string;
  dateFrom: string;
  dateTo: string;
  comment?: string | null;
}

/** Все подмены (вкладка «Настройки» раздела «ЗП»). */
export function getManagerSubstitutions(): Promise<ManagerSubstitution[]> {
  return request(
    `${API_URL}/admin/salary/manager-substitutions`,
    {},
    'Не удалось загрузить подмены менеджеров'
  );
}

/** Активные и предстоящие подмены менеджера (баннер в хабе договора). */
export function getActiveManagerSubstitutions(managerId: string): Promise<ManagerSubstitution[]> {
  return request(
    `${API_URL}/admin/salary/manager-substitutions/active?managerId=${encodeURIComponent(managerId)}`,
    {},
    'Не удалось загрузить подмены менеджера'
  );
}

/** Создать подмену — только супер-админ. */
export function createManagerSubstitution(
  dto: ManagerSubstitutionPayload
): Promise<ManagerSubstitution> {
  return request(
    `${API_URL}/admin/salary/manager-substitutions`,
    { method: 'POST', body: JSON.stringify(dto) },
    'Не удалось создать подмену'
  );
}

/** Изменить подмену — только супер-админ. */
export function updateManagerSubstitution(
  id: string,
  dto: Partial<ManagerSubstitutionPayload>
): Promise<ManagerSubstitution> {
  return request(
    `${API_URL}/admin/salary/manager-substitutions/${id}`,
    { method: 'PATCH', body: JSON.stringify(dto) },
    'Не удалось изменить подмену'
  );
}

/** Удалить подмену — только супер-админ. */
export function deleteManagerSubstitution(id: string): Promise<{ ok: boolean }> {
  return request(
    `${API_URL}/admin/salary/manager-substitutions/${id}`,
    { method: 'DELETE' },
    'Не удалось удалить подмену'
  );
}
