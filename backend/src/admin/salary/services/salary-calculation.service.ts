import { BadRequestException, Injectable } from '@nestjs/common';
import {
  type ManagerSubstitutionPeriod,
  substitutionsOverlapping,
} from '../../../common/utils/manager-substitutions.helper';
import { PrismaService } from '../../../database/prisma.service';
import { SalaryBonusesService } from './salary-bonuses.service';
import { buildSalaryCalcRows, CONTRACT_CALC_INCLUDE } from './salary-calc-rows';
import {
  aggregateByOffice,
  aggregateByPeople,
  contractStats,
  netTotalOf,
} from './salary-calc-aggregates';
import { buildBrigadierSummary, buildVsByCategory } from './salary-fund-recipients';
import { buildLeadSpecialistTotals } from './salary-lead-specialists';
import { applySubstitutionCredits } from './salary-manager-credits';
import {
  buildSalaryMaterialsRows,
  MATERIALS_MOVEMENT_SELECT,
  materialsMovementsWhere,
  summarizeMaterialsRows,
} from './salary-materials-rows';
import { SalaryEmployeeSalariesService } from './salary-employee-salaries.service';
import { fromDateIso, round2, toDateIso, toNum } from '../salary.constants';
import { loadSalaryRateResolver } from './salary-rate-resolver';
import { loadPaidAmounts, loadPrepaidReachedDates } from './salary-prepaid.helper';
import { calculateTransportAllowances } from './salary-transport-allowances.helper';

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
 *    менеджеры получают начисления по своей ставке целиком;
 *  - «Материалы» — не направление договоров: з/п начисляется на оплаты журнала ДП с
 *    направлением «Материалы» (менеджеру — % от суммы оплаты, ведущему специалисту
 *    по «Материалам» — % от суммы; налог на фонд ВС «Материалов» — только если он
 *    включён в настройках).
 *
 * Сервис — оркестратор: собирает данные периода и строки расчёта (buildSalaryCalcRows),
 * агрегации строк и разрезы по получателям фондов считают чистые функции модулей
 * salary-calc-aggregates и salary-fund-recipients.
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
    // Все настройки (налог, ставки направлений, правила, оклады, планы, назначения) —
    // периодами; значения берутся на дату события через резолвер.
    const [resolver, categories] = await Promise.all([
      loadSalaryRateResolver(this.prisma, { employeeId: input.employeeId }),
      this.prisma.salaryCategory.findMany(),
    ]);
    // Направления, где сотрудник — ведущий специалист хотя бы на один день периода
    // (назначение датировано: в SQL это не выразить — берём из периодов резолвера).
    const ledCategoryIds = input.employeeId
      ? resolver.ledCategoryIds(input.employeeId, from, to)
      : [];
    const employeeFilter = input.employeeId
      ? [
          {
            OR: [
              { managerId: input.employeeId },
              { surveyorId: input.employeeId },
              ...(ledCategoryIds.length > 0 ? [{ categoryId: { in: ledCategoryIds } }] : []),
              ...(absentIdsForEmployee.length > 0
                ? [{ managerId: { in: absentIdsForEmployee } }]
                : []),
            ],
          },
        ]
      : [];
    const CONTRACT_INCLUDE = CONTRACT_CALC_INCLUDE;

    const contracts = await this.prisma.salaryContract.findMany({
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
    });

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

    // --- «Материалы»: оплаты журнала ДП с направлением «Материалы» (договоров у них нет).
    // З/п менеджера и фонд ВС — % от суммы оплаты по ставкам на дату оплаты. ---
    const materialsRows = buildSalaryMaterialsRows({
      movements: await this.prisma.moneyMovement.findMany({
        where: materialsMovementsWhere({
          from,
          to,
          employeeId: input.employeeId,
          // Ведущий по «Материалам» хотя бы на один день периода видит все оплаты
          isMaterialsLead:
            input.employeeId != null && resolver.isMaterialsLeadIn(input.employeeId, from, to),
          absentManagerIds: absentIdsForEmployee,
        }),
        select: MATERIALS_MOVEMENT_SELECT,
      }),
      resolver,
      from,
      to,
    });

    // --- Подмены менеджеров (отпуск/больничный): доля з/п отсутствующего менеджера
    // начисляется подменяющему — по договорам на дату события (заключение/закрытие/Д/с),
    // по оплатам «Материалов» на дату оплаты. ---
    applySubstitutionCredits({
      contractRows: rows,
      materialsRows,
      subPeriods,
      substitutions: allSubstitutions,
    });
    /** Итоги «Материалов» за период (ставки и получатель — на конец периода, справочно;
     * начисления по получателям — из leadUserId строк, на дату каждой оплаты). */
    const materials = summarizeMaterialsRows(
      materialsRows,
      resolver.globalParamsAt(to),
      resolver.materialsLeadAt(to),
    );
    /** Периоды подмен для переатрибуции продаж в премиях (без имён). */
    const bonusSubstitutions: ManagerSubstitutionPeriod[] = subPeriods;

    // --- Оклады (1/N за день, удержания за режим, автозакрытия и прогулы) и премии
    // (места по продажам, план продаж, «QR + Н») — выделенные сервисы;
    // доплата «транспортные» — по дням, как оклад. ---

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

    // --- Доплата «транспортные»: месячная сумма сотрудника по дням, как оклад (без удержаний). ---
    const { transportAllowances, transportAllowancesTotal } = calculateTransportAllowances({
      resolver,
      from,
      to,
      todayUtc,
    });

    // --- Агрегации строк: по людям, офисам и получателям фондов ---
    const netTotal = netTotalOf(rows);
    const { byManager, bySurveyor, managerPersonalTotal } = aggregateByPeople({
      rows,
      materialsRows,
      netTotal,
    });
    const activeCategories = categories
      .slice()
      .sort((a, b) => a.sortOrder - b.sortOrder || a.name.localeCompare(b.name));
    const byOffice = aggregateByOffice({ rows, categories: activeCategories, netTotal });
    // Получатель фонда — ведущий направления / бригадир на дату события: при смене внутри
    // периода фонд делится между прежним и новым, возвраты уменьшают итог того, кто вёл
    // на дату возврата.
    const vsByCategory = buildVsByCategory({
      rows,
      categories: activeCategories,
      resolver,
      netTotal,
      to,
    });
    // З/п ведущих специалистов — по получателям фондов ВС направлений и фонда ВС
    // «Материалов» (ведущий на дату каждой оплаты).
    const byLeadSpecialist = buildLeadSpecialistTotals(
      vsByCategory.flatMap((v) =>
        v.leads.map((lead) => ({ ...lead, categoryName: v.categoryName })),
      ),
      materialsRows,
    );
    const brigadier = buildBrigadierSummary({ rows, resolver, netTotal, to });

    const surveyorFund = round2(rows.reduce((s, r) => s + r.surveyorAmount, 0));
    const surveyorFundNet = netTotal(
      surveyorFund,
      rows.reduce((s, r) => s + r.surveyorAmountNet, 0),
    );
    const stats = contractStats(rows);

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
        // brigadierFund и brigadierTotal — один и тот же фонд (имя total оставлено
        // для совместимости со старыми зафиксированными ведомостями).
        brigadierFund: brigadier.total,
        brigadierTotal: brigadier.total,
        brigadierTotalNet: brigadier.totalNet,
        // Фонды ВС направлений + фонд ВС «Материалов»
        vsTotal: round2(vsByCategory.reduce((s, v) => s + v.gross, 0) + materials.vsAmount),
        salariesTotal,
        /** Сумма доплат «транспортные», начисленных за период. */
        transportAllowancesTotal,
        salesBonusesTotal,
        salesPlanBonusesTotal,
        cashQrBonusesTotal,
        stats,
      },
      brigadier,
      /** «Материалы»: оплаты журнала ДП с направлением «Материалы» — итоги и строки расчёта. */
      materials: { ...materials, rows: materialsRows },
      /** Оклады за период (начисляются целиком, без вычета налога из фондов). */
      salaries,
      /** Доплаты «транспортные» за период (индивидуальная месячная сумма по дням, без удержаний). */
      transportAllowances,
      /** Премии за места по итогам продаж за завершённые месяцы (журнал ДП). */
      salesBonuses,
      /** Премии за выполнение плана продаж (пороги объёма → % от з/п по договорам). */
      salesPlanBonuses,
      /** Премии «QR + Н» (терминал < 50% продаж → % от остальных продаж). */
      cashQrBonuses,
      /** Фонды ВС направлений с разрезом по получателям (leads) на дату события. */
      vsByCategory,
      byLeadSpecialist,
      byManager,
      bySurveyor,
      byOffice,
      rows,
    };
  }
}
