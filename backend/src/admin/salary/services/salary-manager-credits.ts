import {
  type ManagerSubstitutionPeriod,
  substituteManagerIdAt,
} from '../../../common/utils/manager-substitutions.helper';
import { round2 } from '../salary.constants';
import type { SalaryCreditManager } from './salary-calc-rows';
import type { SalaryMaterialsRow } from './salary-materials-rows';

/** Участник подмены — отсутствующий или подменяющий менеджер. */
export type SubstitutionPerson = {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
};

/** Строка расчёта по договору — поля, по которым начисляется доля менеджера. */
export type CreditableContractRow = {
  managerId: string | null;
  managerName: string | null;
  /** Дата, к которой отнесена доля «при заключении». */
  signDate: string | null;
  closedAt: string | null;
  parts: { sign: number; close: number };
  extraBills: Array<{ date: string | null; amount: number; percent: number }>;
  /** Кому фактически начислена доля менеджера (заполняет эта функция). */
  creditedManagers: SalaryCreditManager[];
  /** Часть суммы ушла подменяющему за менеджера договора (бейдж «подмена»). */
  substitutionApplied: boolean;
};

type CreditTarget = { userId: string | null; substitutedForId: string | null };

/**
 * Подмены менеджеров (отпуск/больничный): в период подмены доля з/п отсутствующего
 * менеджера начисляется подменяющему. Заполняет creditedManagers / substitutionApplied строк.
 *  - по договорам атрибуция — по датам событий (заключение / закрытие / доп. соглашение):
 *    часть события в периоде подмены уходит подменяющему, вне периода — менеджеру договора;
 *  - по оплатам «Материалов» событие одно — дата оплаты.
 */
export function applySubstitutionCredits(input: {
  contractRows: CreditableContractRow[];
  materialsRows: SalaryMaterialsRow[];
  /** Периоды подмен, пересекающиеся с периодом расчёта. */
  subPeriods: ManagerSubstitutionPeriod[];
  /** Все подмены — источник имён отсутствующих и подменяющих менеджеров. */
  substitutions: Array<{
    absentManager: SubstitutionPerson;
    substituteManager: SubstitutionPerson;
  }>;
}): void {
  const { contractRows, materialsRows, subPeriods, substitutions } = input;

  const nameById = new Map<string, string>();
  for (const s of substitutions) {
    for (const person of [s.absentManager, s.substituteManager]) {
      nameById.set(
        person.id,
        [person.lastName, person.firstName].filter(Boolean).join(' ').trim() || person.email,
      );
    }
  }

  /** Кому уходит доля з/п менеджера на указанную дату: менеджеру записи или подменяющему. */
  const targetAt = (managerId: string | null, dateIso: string | null): CreditTarget => {
    const date = dateIso ? new Date(dateIso) : null;
    const subId = date ? substituteManagerIdAt(subPeriods, managerId, date) : null;
    return subId
      ? { userId: subId, substitutedForId: managerId }
      : { userId: managerId, substitutedForId: null };
  };
  /** Начисление получателю: при подмене — имя подменяющего, иначе менеджер записи. */
  const creditOf = (
    target: CreditTarget,
    managerId: string | null,
    managerName: string | null,
    amount: number,
  ): SalaryCreditManager => ({
    userId: target.userId,
    userName:
      target.substitutedForId || (target.userId !== managerId && target.userId != null)
        ? (nameById.get(target.userId ?? '') ?? managerName)
        : managerName,
    amount,
    /** За кого начислена сумма подменяющему (иначе null). */
    substitutedForManagerId: target.substitutedForId,
    substitutedForManagerName: target.substitutedForId
      ? (nameById.get(target.substitutedForId) ?? null)
      : null,
  });

  for (const row of contractRows) {
    // Доли событий периода, сгруппированные по получателю (и за кого)
    const parts = new Map<string, CreditTarget & { amount: number }>();
    const add = (dateIso: string | null, amount: number) => {
      if (amount === 0) return;
      const target = targetAt(row.managerId, dateIso);
      const key = `${target.userId ?? 'null'}|${target.substitutedForId ?? ''}`;
      const agg = parts.get(key) ?? { ...target, amount: 0 };
      agg.amount = round2(agg.amount + amount);
      parts.set(key, agg);
    };
    add(row.signDate, row.parts.sign);
    add(row.closedAt, row.parts.close);
    for (const bill of row.extraBills) {
      add(bill.date, round2(bill.amount * (bill.percent / 100)));
    }
    row.creditedManagers = [...parts.values()].map((c) =>
      creditOf(c, row.managerId, row.managerName, c.amount),
    );
    row.substitutionApplied = row.creditedManagers.some((c) => c.substitutedForManagerId);
  }
  for (const row of materialsRows) {
    row.creditedManagers = [
      creditOf(
        targetAt(row.managerId, row.paymentDate),
        row.managerId,
        row.managerName,
        row.managerAmount,
      ),
    ];
    row.substitutionApplied = row.creditedManagers[0]!.substitutedForManagerId !== null;
  }
}
