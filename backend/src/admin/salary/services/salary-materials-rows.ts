import type { Prisma } from '@prisma/client';
import { DP_MANUAL_DIRECTION_MATERIALS } from '../../../common/config/package-direction-registry.config';
import { round2, toDateIso, toNum } from '../salary.constants';
import { type GlobalParamsValues, type SalaryRateResolver } from './salary-rate-resolver';
import type { SalaryCreditManager } from './salary-calc-rows';

/**
 * «Материалы» — оплаты журнала ДП с направлением «Материалы». Договоров у них нет, поэтому
 * это не направление договоров: ставки (% менеджера и % ВС) и чекбокс налога живут в общих
 * параметрах и берутся на дату оплаты. З/п менеджера налогом не облагается (как по договорам);
 * фонд ВС — без налога, пока в настройках не включено его удержание.
 */

/** Поля записи журнала ДП, нужные для расчёта з/п по оплатам «Материалы». */
export const MATERIALS_MOVEMENT_SELECT = {
  id: true,
  paymentDate: true,
  amount: true,
  basis: true,
  contractNumber: true,
  customerName: true,
  managerId: true,
  manager: { select: { id: true, firstName: true, lastName: true } },
} as const;

export type SalaryMaterialsMovement = Prisma.MoneyMovementGetPayload<{
  select: typeof MATERIALS_MOVEMENT_SELECT;
}>;

/** Оплата «Материалы», вошедшая в расчёт з/п за период. */
export type SalaryMaterialsRow = {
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
  /** Фонд ВС: начислено и к выплате (к выплате = начислено, если налог не удерживается). */
  vsAmount: number;
  vsAmountNet: number;
  /** Ведущий специалист по «Материалам» на дату оплаты — получатель фонда ВС строки; null — не назначен. */
  leadUserId: string | null;
  leadUserName: string | null;
  /** Кому фактически начислена доля менеджера (заполняет расчёт после подмен). */
  creditedManagers: SalaryCreditManager[];
  /** Сумма ушла подменяющему за менеджера записи (подмена на дату оплаты). */
  substitutionApplied: boolean;
};

/**
 * Отбор оплат «Материалы» периода: действующие записи ДП (не в корзине) с направлением
 * «Материалы» и датой оплаты в периоде. При фильтре по сотруднику — только его оплаты
 * (или подмена: оплаты отсутствующего менеджера в период подмены — подменяющему);
 * ведущий специалист по «Материалам» видит все оплаты.
 */
export function materialsMovementsWhere(input: {
  from: Date;
  to: Date;
  employeeId?: string;
  /** Сотрудник — ведущий специалист по «Материалам»: фильтр по менеджеру не нужен. */
  isMaterialsLead?: boolean;
  /** Менеджеры, которых сотрудник подменяет в периоде (их оплаты — ему). */
  absentManagerIds?: string[];
}): Prisma.MoneyMovementWhereInput {
  const where: Prisma.MoneyMovementWhereInput = {
    deletedAt: null,
    direction: DP_MANUAL_DIRECTION_MATERIALS,
    paymentDate: { gte: input.from, lte: input.to },
  };
  if (input.employeeId && !input.isMaterialsLead) {
    where.OR = [
      { managerId: input.employeeId },
      ...(input.absentManagerIds?.length ? [{ managerId: { in: input.absentManagerIds } }] : []),
    ];
  }
  return where;
}

/**
 * Строки расчёта по оплатам «Материалы»: ставки и признак налога — на дату оплаты
 * (менеджеру — % от суммы, фонд ВС — % от суммы; отрицательные суммы уменьшают начисления).
 */
export function buildSalaryMaterialsRows(input: {
  movements: SalaryMaterialsMovement[];
  resolver: SalaryRateResolver;
  from: Date;
  to: Date;
}): SalaryMaterialsRow[] {
  const { movements, resolver } = input;
  const from = input.from.getTime();
  const to = input.to.getTime();
  return movements
    .filter((m) => {
      const time = m.paymentDate.getTime();
      return time >= from && time <= to;
    })
    .sort((a, b) => a.paymentDate.getTime() - b.paymentDate.getTime() || a.id.localeCompare(b.id))
    .map((movement) => {
      const params = resolver.globalParamsAt(movement.paymentDate);
      const amount = round2(toNum(movement.amount));
      const managerAmount = round2((amount * params.materialsManagerPercent) / 100);
      const vsAmount = round2((amount * params.materialsVsPercent) / 100);
      // Получатель фонда ВС — ведущий по «Материалам» на дату оплаты (смена не пересчитывает прошлое)
      const lead = resolver.materialsLeadAt(movement.paymentDate);
      return {
        id: movement.id,
        paymentDate: toDateIso(movement.paymentDate) ?? '',
        amount,
        contractNumber: movement.contractNumber,
        customerName: movement.customerName,
        basis: movement.basis,
        managerId: movement.managerId,
        managerName:
          [movement.manager?.lastName, movement.manager?.firstName]
            .filter(Boolean)
            .join(' ')
            .trim() || null,
        percents: {
          manager: params.materialsManagerPercent,
          vs: params.materialsVsPercent,
        },
        taxEnforced: params.materialsTaxEnforced,
        managerAmount,
        vsAmount,
        vsAmountNet: params.materialsTaxEnforced ? round2(vsAmount * params.netFactor) : vsAmount,
        leadUserId: lead?.id ?? null,
        leadUserName: [lead?.lastName, lead?.firstName].filter(Boolean).join(' ').trim() || null,
        creditedManagers: [] as SalaryCreditManager[],
        substitutionApplied: false,
      };
    });
}

/** Итоги оплат «Материалов» за период расчёта. */
export type SalaryMaterialsSummary = {
  /** Ставки на конец периода расчёта — для справки (как проценты направлений). */
  managerPercent: number;
  vsPercent: number;
  taxEnforced: boolean;
  /** Ведущий специалист по «Материалам» на конец периода — для справки (как ставки);
   * начисления по получателям — из leadUserId строк (на дату каждой оплаты). */
  leadSpecialistUserId: string | null;
  leadSpecialistName: string | null;
  /** Сумма оплат «Материалы», вошедших в период (со знаком). */
  paymentsAmount: number;
  /** Начислено менеджерам (без налога — как з/п менеджеров). */
  managerAmount: number;
  /** Фонд ВС: начислено и к выплате (к выплате равно начисленному, пока налог не удерживается). */
  vsAmount: number;
  vsAmountNet: number;
};

/** Итоги оплат «Материалов» периода: суммы строк, ставки на конец периода и получатель фонда ВС. */
export function summarizeMaterialsRows(
  rows: SalaryMaterialsRow[],
  params: GlobalParamsValues,
  lead: { id: string; firstName: string | null; lastName: string | null } | null,
): SalaryMaterialsSummary {
  const sum = (value: (row: SalaryMaterialsRow) => number) =>
    round2(rows.reduce((s, r) => s + value(r), 0));
  return {
    managerPercent: params.materialsManagerPercent,
    vsPercent: params.materialsVsPercent,
    taxEnforced: params.materialsTaxEnforced,
    leadSpecialistUserId: lead?.id ?? null,
    leadSpecialistName: [lead?.lastName, lead?.firstName].filter(Boolean).join(' ').trim() || null,
    paymentsAmount: sum((r) => r.amount),
    managerAmount: sum((r) => r.managerAmount),
    vsAmount: sum((r) => r.vsAmount),
    vsAmountNet: sum((r) => r.vsAmountNet),
  };
}
