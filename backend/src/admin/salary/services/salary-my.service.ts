import { Injectable, NotFoundException } from '@nestjs/common';
import { PrismaService } from '../../../database/prisma.service';
import { MATERIALS_LABEL, round2 } from '../salary.constants';
import { SalaryCalculationService } from './salary-calculation.service';

/**
 * Личный расчёт з/п сотрудника («Моя з/п»): его роли за период — менеджер, замерщик,
 * ведущий специалист направлений, бригадир — оклад и премии, и договоры, из которых
 * сложилась его з/п. Менеджеру начисления считаются без вычета налога, остальным — за вычетом
 * (фонд ВС «Материалов» — по чекбоксу налога в настройках).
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
    const ledCategories = full.vsByCategory.filter((v) => v.userId === userId);
    const ledCategoryIds = new Set(ledCategories.map((v) => v.categoryId));
    const isBrigadier = full.brigadier?.userId === userId;

    const myRows = full.rows.filter(
      (r) =>
        r.managerId === userId ||
        r.creditedManagers.some((c) => c.userId === userId) ||
        r.surveyorId === userId ||
        ledCategoryIds.has(r.categoryId) ||
        (isBrigadier && r.brigadierAmount > 0),
    );

    const manager = full.byManager.find((m) => m.managerId === userId) ?? null;
    const surveyor = full.bySurveyor.find((s) => s.surveyorId === userId) ?? null;
    const vsNet = round2(ledCategories.reduce((s, v) => s + v.net, 0));
    const brigadierNet = isBrigadier ? (full.brigadier?.totalNet ?? 0) : 0;

    // Оплаты «Материалов» (журнал ДП): доля менеджера записи (в подмену — подменяющего)
    // и фонд ВС ведущего специалиста по «Материалам».
    const materials = full.materials;
    const isMaterialsLead = materials.leadSpecialistUserId === userId;
    const materialsVsNet = isMaterialsLead ? materials.vsAmountNet : 0;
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
        if (isMaterialsLead && r.vsAmountNet !== 0) {
          parts.push({ role: 'ВС', amount: r.vsAmountNet });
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
        if (ledCategoryIds.has(r.categoryId) && r.vsAmount !== 0) {
          parts.push({ role: 'ВС', amount: r.vsAmountNet });
        }
        if (isBrigadier && r.brigadierAmount !== 0) {
          parts.push({ role: 'бригадир', amount: r.brigadierAmountNet });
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
        vsCategories: [
          ...ledCategories.filter((v) => v.gross > 0).map((v) => v.categoryName),
          ...(materialsVsNet > 0 ? [MATERIALS_LABEL] : []),
        ],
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
    };
  }
}
