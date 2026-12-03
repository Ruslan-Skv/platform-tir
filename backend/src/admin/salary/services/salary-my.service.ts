import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { MATERIALS_LABEL, round2 } from '../salary.constants';
import { SalaryCalculationService } from './salary-calculation.service';
import type { SalaryFundPart } from './salary-calc-rows';

/** Сумма долей фонда (к выплате) по списку частей. */
function sumParts(parts: SalaryFundPart[]): number {
  return round2(parts.reduce((s, p) => s + p.amountNet, 0));
}

/**
 * Личный расчёт з/п сотрудника («Моя з/п»): его роли за период — менеджер, замерщик,
 * ведущий специалист направлений, бригадир — оклад и премии, и договоры, из которых
 * сложилась его з/п. Менеджеру начисления считаются без вычета налога, остальным — за вычетом
 * (фонд ВС «Материалов» — по чекбоксу налога в настройках). Получатель фонда берётся
 * на дату события, поэтому смена ведущего/бригадира не меняет прошлые начисления.
 */
@Injectable()
export class SalaryMyService {
  constructor(
    private prisma: PrismaService,
    private calculation: SalaryCalculationService,
  ) {}

  async calculateMy(userId: string, input: { dateFrom: string; dateTo: string }) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, firstName: true, lastName: true, email: true },
    });
    if (!user) throw new NotFoundException('Пользователь не найден');

    const full = await this.calculation.calculate(input);

    // Участники договора привязываются к пользователям системы; свободные имена из
    // импорта таблиц в личном расчёте не учитываются (могут быть неточными).
    // Получатель фонда берётся на дату события: сотруднику уходят только те доли фондов
    // (vsParts / brigadierParts), где получатель — он; смена ведущего/бригадира внутри
    // периода чужие доли не перетасовывает.
    const isBrigadier = full.brigadier.brigadiers.some((b) => b.userId === userId);
    const myVs = (r: { vsParts: SalaryFundPart[] }) =>
      sumParts(r.vsParts.filter((p) => p.userId === userId));
    const myBrigadier = (r: { brigadierParts: SalaryFundPart[] }) =>
      sumParts(r.brigadierParts.filter((p) => p.userId === userId));

    const myRows = full.rows.filter(
      (r) =>
        r.managerId === userId ||
        r.creditedManagers.some((c) => c.userId === userId) ||
        r.surveyorId === userId ||
        myVs(r) !== 0 ||
        myBrigadier(r) !== 0,
    );

    const manager = full.byManager.find((m) => m.managerId === userId) ?? null;
    const surveyor = full.bySurveyor.find((s) => s.surveyorId === userId) ?? null;
    // ВС: фонды направлений — суммы «к выплате» из разреза по получателям (тот же разрез,
    // что в расчёте админа: доли строк сведены с итогами направлений до копейки);
    // расшифровка по договорам ниже — по долям строк.
    const vsNet = round2(
      full.vsByCategory.reduce(
        (sum, v) =>
          sum + v.leads.reduce((s, lead) => s + (lead.userId === userId ? lead.amountNet : 0), 0),
        0,
      ),
    );
    const brigadierNet = isBrigadier
      ? round2(full.brigadier.brigadiers.find((b) => b.userId === userId)?.amountNet ?? 0)
      : 0;

    // Оплаты «Материалов» (журнал ДП): доля менеджера записи (в подмену — подменяющего)
    // и фонд ВС — ledUserId строки (ведущий по «Материалам» на дату оплаты).
    const materials = full.materials;
    const myMaterialsVs = (r: { leadUserId: string | null; vsAmountNet: number }) =>
      r.leadUserId === userId ? r.vsAmountNet : 0;
    const materialsVsNet = round2(materials.rows.reduce((s, r) => s + myMaterialsVs(r), 0));
    const materialsPayments = materials.rows
      .map((r) => {
        const parts: Array<{ role: string; amount: number; substitutedFor?: string | null }> = [];
        const managerCredit = r.creditedManagers.find((c) => c.userId === userId);
        if (managerCredit && managerCredit.amount !== 0) {
          parts.push({
            role: 'менеджер',
            amount: managerCredit.amount,
            substitutedFor: managerCredit.substitutedForManagerName ?? null,
          });
        }
        const vsPart = myMaterialsVs(r);
        if (vsPart !== 0) {
          parts.push({ role: 'ВС', amount: vsPart });
        }
        return {
          id: r.id,
          paymentDate: r.paymentDate,
          amount: r.amount,
          contractNumber: r.contractNumber,
          customerName: r.customerName,
          roles: parts.map((p) => p.role),
          parts,
          payout: round2(parts.reduce((s, p) => s + p.amount, 0)),
        };
      })
      .filter((p) => p.parts.length > 0);

    // Направления, по которым сотрудник получил фонд ВС за период (для подписи роли)
    const vsCategoryNames = [
      ...new Set(myRows.filter((r) => myVs(r) !== 0).map((r) => r.categoryName)),
    ];

    // Расшифровка по договорам: роль и итоговая сумма по ней. Доля менеджера —
    // из creditedManagers: в период подмены чужие договоры начисляются подменяющему.
    // Суммы «нет» — из строк расчёта (налог мог меняться внутри периода).
    const contracts = myRows
      .map((r) => {
        const parts: Array<{ role: string; amount: number; substitutedFor?: string | null }> = [];
        const managerCredit = r.creditedManagers
          .filter((c) => c.userId === userId)
          .reduce((s, c) => s + c.amount, 0);
        if (managerCredit !== 0) {
          const substitutedFor = r.creditedManagers.find(
            (c) => c.userId === userId && c.substitutedForManagerName,
          )?.substitutedForManagerName;
          parts.push({
            role: 'менеджер',
            amount: managerCredit,
            substitutedFor: substitutedFor ?? null,
          });
        }
        if (r.surveyorId === userId && r.surveyorAmount !== 0) {
          parts.push({ role: 'замерщик', amount: r.surveyorAmountNet });
        }
        const vsPart = myVs(r);
        if (vsPart !== 0) {
          parts.push({ role: 'ВС', amount: vsPart });
        }
        const brigadierPart = myBrigadier(r);
        if (brigadierPart !== 0) {
          parts.push({ role: 'бригадир', amount: brigadierPart });
        }
        return {
          id: r.id,
          number: r.number,
          categoryName: r.categoryName,
          officeName: r.officeName,
          signedAt: r.signedAt,
          closedAt: r.closedAt,
          customerName: r.customerName,
          baseAmount: r.baseAmount,
          roles: parts.map((p) => p.role),
          parts,
          payout: round2(parts.reduce((s, p) => s + p.amount, 0)),
        };
      })
      .filter((c) => c.parts.length > 0)
      .sort((a, b) => (a.signedAt ?? '').localeCompare(b.signedAt ?? ''));

    const managerAmount = manager?.amount ?? 0;
    const surveyorNetAmount = surveyor?.amountNet ?? 0;
    const salaryRow = full.salaries?.find((s) => s.userId === userId) ?? null;
    const salary = salaryRow?.amount ?? 0;
    const transport = full.transportAllowances?.find((t) => t.userId === userId)?.amount ?? 0;
    const sumMine = (list: Array<{ userId: string; amount: number }> = []) =>
      round2(list.reduce((sum, b) => (b.userId === userId ? sum + b.amount : sum), 0));
    const bonus = sumMine(full.salesBonuses);
    const planBonus = sumMine(full.salesPlanBonuses);
    const cashQrBonus = sumMine(full.cashQrBonuses);

    return {
      period: full.period,
      employee: {
        userId,
        userName: [user.lastName, user.firstName].filter(Boolean).join(' ').trim() || user.email,
      },
      payouts: {
        manager: managerAmount,
        managerContracts: manager?.contractsCount ?? 0,
        /** Оплаты «Материалов» (журнал ДП), входящие в сумму менеджера. */
        managerMaterialsPayments: manager?.materialsPaymentsCount ?? 0,
        surveyor: surveyorNetAmount,
        surveyorContracts: surveyor?.contractsCount ?? 0,
        // ВС: фонды направлений + фонд «Материалов» (без налога, если он там не удерживается)
        vs: round2(vsNet + materialsVsNet),
        vsCategories: [...vsCategoryNames, ...(materialsVsNet !== 0 ? [MATERIALS_LABEL] : [])],
        brigadier: brigadierNet,
        isBrigadier,
        salary,
        transport,
        bonus,
        planBonus,
        cashQrBonus,
        total: round2(
          managerAmount +
            surveyorNetAmount +
            vsNet +
            materialsVsNet +
            brigadierNet +
            salary +
            transport +
            bonus +
            planBonus +
            cashQrBonus,
        ),
      },
      contracts,
      /** Оплаты «Материалов» журнала ДП, по которым сотрудник получил начисление. */
      materialsPayments,
      /** Расшифровка удержаний из оклада (когда и за что). */
      deductions: salaryRow?.deductions ?? [],
      /** Способ деления оклада на дневные доли (по календарным / по рабочим дням графика); null — оклада нет. */
      salaryDayBasis: salaryRow?.dayBasis ?? null,
    };
  }
}
