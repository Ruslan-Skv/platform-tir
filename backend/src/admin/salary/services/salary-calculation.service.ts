import { BadRequestException, Injectable } from '@nestjs/common';
import {
  ManagerSubstitutionPeriod,
  substituteManagerIdAt,
  substitutionsOverlapping,
} from '../../../common/utils/manager-substitutions.helper';
import { PrismaService } from '../../../database/prisma.service';
import { SalaryBonusesService } from './salary-bonuses.service';
import { buildSalaryCalcRows, CONTRACT_CALC_INCLUDE } from './salary-calc-rows';
import { SalaryEmployeeSalariesService } from './salary-employee-salaries.service';
import { fromDateIso, round2, toDateIso, toNum } from '../salary.constants';
import { loadSalaryRateResolver } from './salary-rate-resolver';
import { loadPaidAmounts, loadPrepaidReachedDates } from './salary-prepaid.helper';

/** Данные пользователя (id + ФИО) для ответов расчёта. */
const PERSON_SELECT = { id: true, firstName: true, lastName: true } as const;

/**
 * Расчёт з/п за период — перенос логики Google-таблицы «Новая таблица 2025».
 *
 * Модель расчёта по договору (аналог листов «19о», «19-50/50» и т.п.):
 *  - стоимость договора = ст-ть изделий + ст-ть монтажа (для «о»-направлений) или стоимость
 *    договора (ремонт);
 *  - з/п менеджера = стоимость × %мен × доля_при_заключении (если дата заключения в периоде)
 *                  + стоимость × %мен × доля_при_закрытии (если дата закрытия в периоде)
 *                  + Σ(доп.согл. × %мен) за доп. соглашения с датой в периоде;
 *  - замерщик = з/п менеджера × %зам / %мен (пропорционально своей ставке);
 *    если замерщика у договора нет — з/п за замер не считается и никому не переходит;
 *  - ВС (ведущий специалист) = з/п менеджера × %ВС / %мен — фонд по направлению;
 *  - бригадир = з/п менеджера × %бриг / %мен (ремонтные направления, обычно 8.5%)
 *    и получает только свой фонд (общий пул упразднён);
 *  - налог из настроек удерживается из всех фондов, кроме з/п менеджеров:
 *    менеджеры получают начисления по своей ставке целиком.
 */
@Injectable()
export class SalaryCalculationService {
  constructor(
    private prisma: PrismaService,
    private employeeSalaries: SalaryEmployeeSalariesService,
    private bonuses: SalaryBonusesService,
  ) {}

  async calculate(input: {
    dateFrom: string;
    dateTo: string;
    officeId?: string;
    employeeId?: string;
  }) {
    const from = fromDateIso(input.dateFrom);
    const to = fromDateIso(input.dateTo);
    if (from.getTime() > to.getTime()) {
      throw new BadRequestException('Начало периода не может быть позже конца');
    }

    // Подмены менеджеров периода (отпуск/больничный): з/п по договорам
    // отсутствующего менеджера начисляется подменяющему.
    const allSubstitutions = await this.prisma.managerSubstitution.findMany({
      include: {
        absentManager: { select: { id: true, email: true, firstName: true, lastName: true } },
        substituteManager: { select: { id: true, email: true, firstName: true, lastName: true } },
      },
    });
    const subPeriods = substitutionsOverlapping(
      allSubstitutions.map((s) => ({
        absentManagerId: s.absentManagerId,
        substituteManagerId: s.substituteManagerId,
        dateFrom: s.dateFrom,
        dateTo: s.dateTo,
      })),
      from,
      to,
    );
    // Фильтр по сотруднику — договоры, где он менеджер, замерщик или ведущий
    // специалист направления (как «Менеджер» в ДП). Подменяющий видит и договоры
    // отсутствующего менеджера: их з/п в период подмены — ему.
    const absentIdsForEmployee = input.employeeId
      ? [
          ...new Set(
            subPeriods
              .filter((s) => s.substituteManagerId === input.employeeId)
              .map((s) => s.absentManagerId),
          ),
        ]
      : [];
    const employeeFilter = input.employeeId
      ? [
          {
            OR: [
              { managerId: input.employeeId },
              { surveyorId: input.employeeId },
              { category: { leadSpecialistUserId: input.employeeId } },
              ...(absentIdsForEmployee.length > 0
                ? [{ managerId: { in: absentIdsForEmployee } }]
                : []),
            ],
          },
        ]
      : [];
    const CONTRACT_INCLUDE = CONTRACT_CALC_INCLUDE;

    // Все настройки (налог, ставки направлений, правила, оклады, планы) — периодами;
    // значения берутся на дату события через резолвер.
    const [resolver, categories, contracts] = await Promise.all([
      loadSalaryRateResolver(this.prisma, { employeeId: input.employeeId }),
      this.prisma.salaryCategory.findMany({
        include: { leadSpecialist: { select: PERSON_SELECT } },
      }),
      this.prisma.salaryContract.findMany({
        where: {
          officeId: input.officeId,
          AND: [
            {
              OR: [
                { signedAt: { gte: from, lte: to } },
                { closedAt: { gte: from, lte: to } },
                { extraBills: { some: { date: { gte: from, lte: to } } } },
                // Договор, заключённый раньше, но набравший минимальную предоплату
                // в периоде — з/п стартует с этой даты.
                { prepaidReachedAt: { gte: from, lte: to } },
              ],
            },
            ...employeeFilter,
          ],
        },
        include: CONTRACT_INCLUDE,
        orderBy: [{ signedAt: 'asc' }, { createdAt: 'asc' }],
      }),
    ]);

    // Авто-договоры, набравшие минимальную предоплату в периоде: актуальная дата
    // живёт в оплатах пакета, поэтому выборка по датам записи могла их не взять.
    const paidInPeriod = await this.prisma.contractDocumentPackagePayment.findMany({
      where: { paymentDate: { gte: from, lte: to } },
      select: { packageId: true },
      distinct: ['packageId'],
    });
    if (paidInPeriod.length > 0) {
      const fetchedIds = contracts.map((c) => c.id);
      const extra = await this.prisma.salaryContract.findMany({
        where: {
          id: { notIn: fetchedIds },
          officeId: input.officeId,
          sourcePackageId: { in: paidInPeriod.map((p) => p.packageId) },
          AND: employeeFilter,
        },
        include: CONTRACT_INCLUDE,
      });
      contracts.push(
        ...extra.sort(
          (a, b) =>
            (a.signedAt?.getTime() ?? 0) - (b.signedAt?.getTime() ?? 0) ||
            a.createdAt.getTime() - b.createdAt.getTime(),
        ),
      );
    }

    // Дата набора минимальной предоплаты для авто-договоров считается «на лету»
    // по первичным оплатам пакета («Оплаты и Управление договором») — не по
    // сохранённому при синхронизации полю, чтобы расчёт не зависел от её
    // актуальности. Ручные договоры используют дату из записи (задаётся вручную).
    // Порог предоплаты — ставка направления на дату заключения договора.
    const prepaidEntries = contracts
      .filter((c) => c.sourcePackageId != null)
      .map((c) => ({
        packageId: c.sourcePackageId as string,
        baseAmount: toNum(c.baseAmount),
        minPrepaidPercent: resolver.categoryRatesAt(c.categoryId, c.signedAt ?? c.createdAt)
          .minPrepaidPercent,
      }));
    const prepaidByPackage = await loadPrepaidReachedDates(this.prisma, prepaidEntries);
    // Сколько реально оплачено по авто-договорам (для колонки «Оплачено»).
    const paidByPackage = await loadPaidAmounts(
      this.prisma,
      contracts.filter((c) => c.sourcePackageId != null).map((c) => c.sourcePackageId as string),
    );

    const rows = buildSalaryCalcRows({
      contracts,
      resolver,
      from,
      to,
      prepaidByPackage,
      paidByPackage,
    });

    // --- Подмены менеджеров (отпуск/больничный): в период подмены з/п по договорам
    // отсутствующего менеджера начисляется подменяющему. Атрибуция — по датам
    // событий (заключение/закрытие/Д/с): часть события в периоде подмены уходит
    // подменяющему, вне периода — остаётся менеджеру договора. ---

    const substitutionNameById = new Map<string, string>();
    for (const s of allSubstitutions) {
      substitutionNameById.set(
        s.absentManagerId,
        [s.absentManager.lastName, s.absentManager.firstName].filter(Boolean).join(' ').trim() ||
          s.absentManager.email,
      );
      substitutionNameById.set(
        s.substituteManagerId,
        [s.substituteManager.lastName, s.substituteManager.firstName]
          .filter(Boolean)
          .join(' ')
          .trim() || s.substituteManager.email,
      );
    }
    /** Кому уходит сумма события (доля з/п менеджера) на указанную дату. */
    const creditTargetAt = (
      managerId: string | null,
      dateIso: string | null,
    ): { userId: string | null; substitutedForId: string | null } => {
      const date = dateIso ? new Date(dateIso) : null;
      const subId = date ? substituteManagerIdAt(subPeriods, managerId, date) : null;
      return subId
        ? { userId: subId, substitutedForId: managerId }
        : { userId: managerId, substitutedForId: null };
    };
    for (const row of rows) {
      const credits = new Map<
        string,
        { userId: string | null; substitutedForId: string | null; amount: number }
      >();
      const addCredit = (dateIso: string | null, amount: number) => {
        if (amount === 0) return;
        const target = creditTargetAt(row.managerId, dateIso);
        const key = `${target.userId ?? 'null'}|${target.substitutedForId ?? ''}`;
        const agg = credits.get(key) ?? { ...target, amount: 0 };
        agg.amount = round2(agg.amount + amount);
        credits.set(key, agg);
      };
      addCredit(row.signDate, row.parts.sign);
      addCredit(row.closedAt, row.parts.close);
      for (const bill of row.extraBills) {
        addCredit(bill.date, round2(bill.amount * (bill.percent / 100)));
      }
      row.creditedManagers = [...credits.values()].map((c) => ({
        userId: c.userId,
        userName:
          c.substitutedForId || (c.userId !== row.managerId && c.userId != null)
            ? (substitutionNameById.get(c.userId ?? '') ?? row.managerName)
            : row.managerName,
        amount: c.amount,
        /** Договор подменного менеджера: за кого начислена сумма. */
        substitutedForManagerId: c.substitutedForId,
        substitutedForManagerName: c.substitutedForId
          ? (substitutionNameById.get(c.substitutedForId) ?? null)
          : null,
      }));
      row.substitutionApplied = row.creditedManagers.some((c) => c.substitutedForManagerId);
    }
    /** Периоды подмен для переатрибуции продаж в премиях (без имён). */
    const bonusSubstitutions: ManagerSubstitutionPeriod[] = subPeriods;

    // --- Оклады (1/N за день, удержания за режим, автозакрытия и прогулы) и премии
    // (места по продажам, план продаж, «QR + Н») — выделенные сервисы. ---

    const today = new Date();
    const todayUtc = Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate());
    const [{ salaries, salariesTotal }, bonuses] = await Promise.all([
      this.employeeSalaries.calculate({ resolver, from, to, todayUtc }),
      this.bonuses.calculate({
        resolver,
        from,
        to,
        todayUtc,
        rows,
        employeeId: input.employeeId,
        substitutions: bonusSubstitutions,
      }),
    ]);
    const {
      salesBonuses,
      salesBonusesTotal,
      salesPlanBonuses,
      salesPlanBonusesTotal,
      cashQrBonuses,
      cashQrBonusesTotal,
    } = bonuses;

    // --- Агрегации ---

    const byManager = new Map<
      string,
      { managerId: string | null; managerName: string; amount: number; contractsCount: number }
    >();
    const bySurveyor = new Map<
      string,
      {
        surveyorId: string | null;
        surveyorName: string;
        amount: number;
        /** К выплате (налог удержан на дату каждого события). */
        amountNet: number;
        contractsCount: number;
      }
    >();
    const byOffice = new Map<
      string,
      {
        officeId: string;
        officeName: string;
        byCategory: Map<
          string,
          {
            categoryId: string;
            categoryCode: string;
            categoryName: string;
            managerAmount: number;
            surveyorAmount: number;
            surveyorAmountNet: number;
            vsAmount: number;
            vsAmountNet: number;
            brigadierAmount: number;
            brigadierAmountNet: number;
            signedCount: number;
            signedAmount: number;
            closedCount: number;
            closedAmount: number;
            contractsCount: number;
          }
        >;
      }
    >();

    // Налог на события периода: если он не менялся, суммы «нет» считаются как раньше —
    // умножением округлённого итога на множитель; если менялся внутри периода —
    // суммой нет-сумм строк (у каждой свой налог на дату события).
    const periodNetFactor = rows[0]?.netFactor;
    const uniformTax =
      periodNetFactor !== undefined && rows.every((r) => r.netFactor === periodNetFactor);
    const netTotal = (gross: number, netSum: number) =>
      round2(uniformTax ? gross * (periodNetFactor as number) : netSum);

    for (const row of rows) {
      // Личная з/п менеджера — по договорам с известным менеджером. В период
      // подмены доли отсутствующего начисляются подменяющему (creditedManagers).
      const creditParts =
        row.creditedManagers.length > 0
          ? row.creditedManagers
          : [{ userId: row.managerId, userName: row.managerName, amount: row.managerAmount }];
      for (const credit of creditParts) {
        if (!credit.userName) continue;
        const key = credit.userId ?? `name:${credit.userName}`;
        const agg = byManager.get(key) ?? {
          managerId: credit.userId,
          managerName: credit.userName,
          amount: 0,
          contractsCount: 0,
        };
        agg.amount = round2(agg.amount + credit.amount);
        agg.contractsCount += 1;
        byManager.set(key, agg);
      }
      // Личная з/п замерщика — только где замерщик известен (amount уже 0 без замера);
      // отрицательные суммы (возвраты по доп. соглашениям) уменьшают итог.
      if (row.surveyorName && row.surveyorAmount !== 0) {
        const key = row.surveyorId ?? `name:${row.surveyorName}`;
        const agg = bySurveyor.get(key) ?? {
          surveyorId: row.surveyorId,
          surveyorName: row.surveyorName,
          amount: 0,
          amountNet: 0,
          contractsCount: 0,
        };
        agg.amount = round2(agg.amount + row.surveyorAmount);
        agg.amountNet = round2(agg.amountNet + row.surveyorAmountNet);
        agg.contractsCount += 1;
        bySurveyor.set(key, agg);
      }

      const office = byOffice.get(row.officeId) ?? {
        officeId: row.officeId,
        officeName: row.officeName,
        byCategory: new Map(),
      };
      const cat = office.byCategory.get(row.categoryId) ?? {
        categoryId: row.categoryId,
        categoryCode: row.categoryCode,
        categoryName: row.categoryName,
        managerAmount: 0,
        surveyorAmount: 0,
        surveyorAmountNet: 0,
        vsAmount: 0,
        vsAmountNet: 0,
        brigadierAmount: 0,
        brigadierAmountNet: 0,
        signedCount: 0,
        signedAmount: 0,
        closedCount: 0,
        closedAmount: 0,
        contractsCount: 0,
      };
      cat.managerAmount = round2(cat.managerAmount + row.managerAmount);
      cat.surveyorAmount = round2(cat.surveyorAmount + row.surveyorAmount);
      cat.surveyorAmountNet = round2(cat.surveyorAmountNet + row.surveyorAmountNet);
      cat.vsAmount = round2(cat.vsAmount + row.vsAmount);
      cat.vsAmountNet = round2(cat.vsAmountNet + row.vsAmountNet);
      cat.brigadierAmount = round2(cat.brigadierAmount + row.brigadierAmount);
      cat.brigadierAmountNet = round2(cat.brigadierAmountNet + row.brigadierAmountNet);
      cat.contractsCount += 1;
      if (row.signedInPeriod) {
        cat.signedCount += 1;
        cat.signedAmount = round2(cat.signedAmount + row.baseAmount);
      }
      if (row.closedInPeriod) {
        cat.closedCount += 1;
        cat.closedAmount = round2(cat.closedAmount + row.baseAmount + row.extraBillsAmount);
      }
      office.byCategory.set(row.categoryId, cat);
      byOffice.set(row.officeId, office);
    }

    const activeCategories = categories
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));

    // Суммы «нет» фондов — из строк: налог мог меняться внутри периода.
    const vsByCategory = activeCategories.map((c) => {
      const categoryRows = rows.filter((r) => r.categoryId === c.id);
      const gross = round2(categoryRows.reduce((s, r) => s + r.vsAmount, 0));
      return {
        categoryId: c.id,
        categoryCode: c.code,
        categoryName: c.name,
        // Процент ВС для справки — ставка направления на конец периода расчёта
        vsPercent: resolver.categoryRatesAt(c.id, to).vsPercent,
        gross,
        net: netTotal(
          gross,
          categoryRows.reduce((s, r) => s + r.vsAmountNet, 0),
        ),
        // Получатель фонда ВС направления — из привязки в настройках направлений.
        userId: c.leadSpecialistUserId ?? null,
        userName:
          c.leadSpecialist != null
            ? [c.leadSpecialist.lastName, c.leadSpecialist.firstName]
                .filter(Boolean)
                .join(' ')
                .trim() || null
            : null,
      };
    });

    // З/п ведущих специалистов — по получателям из привязок направлений
    // (один сотрудник может вести несколько направлений).
    const byLeadSpecialistMap = new Map<
      string,
      {
        userId: string;
        userName: string | null;
        categories: string[];
        amount: number;
        amountNet: number;
      }
    >();
    for (const v of vsByCategory) {
      if (!v.userId || v.gross <= 0) continue;
      const agg = byLeadSpecialistMap.get(v.userId) ?? {
        userId: v.userId,
        userName: v.userName,
        categories: [],
        amount: 0,
        amountNet: 0,
      };
      agg.categories.push(v.categoryName);
      agg.amount = round2(agg.amount + v.gross);
      agg.amountNet = round2(agg.amountNet + v.net);
      byLeadSpecialistMap.set(v.userId, agg);
    }
    const byLeadSpecialist = Array.from(byLeadSpecialistMap.values())
      .sort((a, b) => b.amount - a.amount)
      .map((e) => ({ ...e, amountNet: netTotal(e.amount, e.amountNet) }));

    const brigadierFund = round2(rows.reduce((s, r) => s + r.brigadierAmount, 0));
    const brigadierFundNetSum = rows.reduce((s, r) => s + r.brigadierAmountNet, 0);
    // brigadierTotal — синоним фонда (общий пул упразднён; имя оставлено для совместимости
    // со старыми зафиксированными ведомостями).
    const brigadierTotal = brigadierFund;
    const brigadierTotalNet = netTotal(brigadierTotal, brigadierFundNetSum);
    // Бригадирский фонд закреплён за пользователем из настроек (может совмещать
    // роль замерщика — тогда з/п складывается из обеих частей).
    const brigadierUserName =
      resolver.brigadier != null
        ? [resolver.brigadier.lastName, resolver.brigadier.firstName]
            .filter(Boolean)
            .join(' ')
            .trim() || null
        : null;
    const managerPersonalTotal = round2(
      Array.from(byManager.values()).reduce((s, m) => s + m.amount, 0),
    );
    const surveyorFund = round2(rows.reduce((s, r) => s + r.surveyorAmount, 0));
    const surveyorFundNet = netTotal(
      surveyorFund,
      rows.reduce((s, r) => s + r.surveyorAmountNet, 0),
    );

    const stats = {
      signedCount: rows.filter((r) => r.signedInPeriod).length,
      signedAmount: round2(
        rows.filter((r) => r.signedInPeriod).reduce((s, r) => s + r.baseAmount, 0),
      ),
      closedCount: rows.filter((r) => r.closedInPeriod).length,
      closedAmount: round2(
        rows
          .filter((r) => r.closedInPeriod)
          .reduce((s, r) => s + r.baseAmount + r.extraBillsAmount, 0),
      ),
    };

    // Общие параметры для справки — действующие на конец периода расчёта
    const periodEndParams = resolver.globalParamsAt(to);

    return {
      period: { from: toDateIso(from), to: toDateIso(to) },
      settings: {
        taxPercent: periodEndParams.taxPercent,
        netFactor: periodEndParams.netFactor,
        workModeEnforced: periodEndParams.workModeEnforced,
        autoCloseEnforced: periodEndParams.autoCloseEnforced,
        truancyEnforced: periodEndParams.truancyEnforced,
        cashQrBonusEnforced: periodEndParams.cashQrBonusEnforced,
        cashQrBonusPercent: periodEndParams.cashQrBonusPercent,
      },
      totals: {
        contractsCount: rows.length,
        managerPersonalTotal,
        // Налог с менеджеров не удерживается — з/п выдаётся по ставке целиком.
        managerPersonalNet: managerPersonalTotal,
        surveyorFund,
        surveyorFundNet,
        brigadierFund,
        brigadierTotal,
        brigadierTotalNet,
        vsTotal: round2(vsByCategory.reduce((s, v) => s + v.gross, 0)),
        salariesTotal,
        salesBonusesTotal,
        salesPlanBonusesTotal,
        cashQrBonusesTotal,
        stats,
      },
      brigadier: {
        userId: resolver.brigadier?.id ?? null,
        userName: brigadierUserName,
        total: brigadierTotal,
        totalNet: brigadierTotalNet,
      },
      /** Оклады за период (начисляются целиком, без вычета налога из фондов). */
      salaries,
      /** Премии за места по итогам продаж за завершённые месяцы (журнал ДП). */
      salesBonuses,
      /** Премии за выполнение плана продаж (пороги объёма → % от з/п по договорам). */
      salesPlanBonuses,
      /** Премии «QR + Н» (терминал < 50% продаж → % от остальных продаж). */
      cashQrBonuses,
      vsByCategory,
      byLeadSpecialist,
      byManager: Array.from(byManager.values()).sort((a, b) => b.amount - a.amount),
      bySurveyor: Array.from(bySurveyor.values())
        .sort((a, b) => b.amount - a.amount)
        .map((s) => ({ ...s, amountNet: netTotal(s.amount, s.amountNet) })),
      byOffice: Array.from(byOffice.values())
        .map((o) => {
          const cats = Array.from(o.byCategory.values());
          return {
            officeId: o.officeId,
            officeName: o.officeName,
            byCategory: activeCategories
              .map((c) => o.byCategory.get(c.id))
              .filter((c): c is NonNullable<typeof c> => !!c)
              .map((c) => ({
                ...c,
                surveyorAmountNet: netTotal(c.surveyorAmount, c.surveyorAmountNet),
                vsAmountNet: netTotal(c.vsAmount, c.vsAmountNet),
                brigadierAmountNet: netTotal(c.brigadierAmount, c.brigadierAmountNet),
              })),
            totals: {
              vsAmount: round2(cats.reduce((s, c) => s + c.vsAmount, 0)),
              vsAmountNet: netTotal(
                round2(cats.reduce((s, c) => s + c.vsAmount, 0)),
                cats.reduce((s, c) => s + c.vsAmountNet, 0),
              ),
              brigadierAmount: round2(cats.reduce((s, c) => s + c.brigadierAmount, 0)),
              brigadierAmountNet: netTotal(
                round2(cats.reduce((s, c) => s + c.brigadierAmount, 0)),
                cats.reduce((s, c) => s + c.brigadierAmountNet, 0),
              ),
            },
          };
        })
        .sort((a, b) => a.officeName.localeCompare(b.officeName)),
      rows,
    };
  }
}
