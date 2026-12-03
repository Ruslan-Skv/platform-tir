import { applySubstitutionCredits, type CreditableContractRow } from './salary-manager-credits';
import type { SalaryMaterialsRow } from './salary-materials-rows';

const day = (iso: string) => new Date(`${iso}T00:00:00.000Z`);

const absent = { id: 'u1', email: 'ivanov@example.test', firstName: 'Иван', lastName: 'Иванов' };
const substitute = {
  id: 'u2',
  email: 'petrov@example.test',
  firstName: 'Пётр',
  lastName: 'Петров',
};

/** Подмена u1 → u2 с 5 по 15 ноября. */
const substitution = {
  absentManager: absent,
  substituteManager: substitute,
};
const subPeriods = [
  {
    absentManagerId: 'u1',
    substituteManagerId: 'u2',
    dateFrom: day('2026-11-05'),
    dateTo: day('2026-11-15'),
  },
];

const contractRow = (fields: Partial<CreditableContractRow> = {}): CreditableContractRow => ({
  managerId: 'u1',
  managerName: 'Иванов Иван',
  signDate: '2026-11-10',
  closedAt: '2026-11-20',
  parts: { sign: 2100, close: 900 },
  extraBills: [],
  creditedManagers: [],
  substitutionApplied: false,
  ...fields,
});

const materialsRow = (paymentDate: string, managerAmount: number): SalaryMaterialsRow => ({
  id: `m-${paymentDate}`,
  paymentDate,
  amount: 50000,
  contractNumber: null,
  customerName: null,
  basis: null,
  managerId: 'u1',
  managerName: 'Иванов Иван',
  percents: { manager: 3, vs: 2 },
  taxEnforced: false,
  managerAmount,
  vsAmount: 1000,
  vsAmountNet: 1000,
  leadUserId: 'lead1',
  leadUserName: 'Ведущий ВС',
  creditedManagers: [],
  substitutionApplied: false,
});

function apply(
  contractRows: CreditableContractRow[],
  materialsRows: SalaryMaterialsRow[] = [],
  withSubstitution = true,
) {
  applySubstitutionCredits({
    contractRows,
    materialsRows,
    subPeriods: withSubstitution ? subPeriods : [],
    substitutions: withSubstitution ? [substitution] : [],
  });
}

describe('applySubstitutionCredits — подмена менеджера (отпуск/больничный)', () => {
  it('без подмен вся доля — менеджеру договора, события периода суммируются', () => {
    const row = contractRow({ extraBills: [{ date: '2026-11-15', amount: 10000, percent: 3 }] });
    apply([row], [], false);
    expect(row.creditedManagers).toEqual([
      {
        userId: 'u1',
        userName: 'Иванов Иван',
        amount: 3300,
        substitutedForManagerId: null,
        substitutedForManagerName: null,
      },
    ]);
    expect(row.substitutionApplied).toBe(false);
  });

  it('часть события в периоде подмены уходит подменяющему, вне периода — менеджеру договора', () => {
    // Заключение 10.11 — в подмене, закрытие 20.11 — вне подмены
    const row = contractRow();
    apply([row]);
    expect(row.creditedManagers).toEqual([
      {
        userId: 'u2',
        userName: 'Петров Пётр',
        amount: 2100,
        substitutedForManagerId: 'u1',
        substitutedForManagerName: 'Иванов Иван',
      },
      {
        userId: 'u1',
        userName: 'Иванов Иван',
        amount: 900,
        substitutedForManagerId: null,
        substitutedForManagerName: null,
      },
    ]);
    expect(row.substitutionApplied).toBe(true);
  });

  it('доп. соглашение — по своей дате: в подмене уходит подменяющему', () => {
    // Заключение 01.11 и закрытие 25.11 — вне подмены (у менеджера), Д/с 10.11 — в подмене
    const row = contractRow({
      signDate: '2026-11-01',
      closedAt: '2026-11-25',
      extraBills: [{ date: '2026-11-10', amount: 10000, percent: 3 }],
    });
    apply([row]);
    // Доли одного получателя суммируются: менеджеру — заключение и закрытие
    expect(row.creditedManagers.map((c) => [c.userId, c.amount])).toEqual([
      ['u1', 3000],
      ['u2', 300],
    ]);
  });

  it('без событий периода начислений нет', () => {
    // События вне периода: в строке расчёта доли нулевые
    const row = contractRow({
      signDate: '2026-10-10',
      closedAt: '2026-10-20',
      parts: { sign: 0, close: 0 },
    });
    apply([row]);
    expect(row.creditedManagers).toEqual([]);
    expect(row.substitutionApplied).toBe(false);
  });

  it('оплата «Материалов» на дату подмены — подменяющему, вне подмены — менеджеру записи', () => {
    const inSubstitution = materialsRow('2026-11-10', 1500);
    const outside = materialsRow('2026-11-20', 1500);
    apply([], [inSubstitution, outside]);
    expect(inSubstitution.creditedManagers).toEqual([
      {
        userId: 'u2',
        userName: 'Петров Пётр',
        amount: 1500,
        substitutedForManagerId: 'u1',
        substitutedForManagerName: 'Иванов Иван',
      },
    ]);
    expect(inSubstitution.substitutionApplied).toBe(true);
    expect(outside.creditedManagers).toEqual([
      {
        userId: 'u1',
        userName: 'Иванов Иван',
        amount: 1500,
        substitutedForManagerId: null,
        substitutedForManagerName: null,
      },
    ]);
    expect(outside.substitutionApplied).toBe(false);
  });
});
