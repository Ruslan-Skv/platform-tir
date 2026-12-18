import type {
  ContractDocumentPackage,
  ContractDocumentPackageKind,
} from '@/shared/api/admin-contract-document-packages';
import { mergePackageFormData } from '@/views/admin/ContractDocuments/packages/platform/form/packageForm';

import {
  aggregateContractsListPackagesMoney,
  compareContractListRows,
  contractsListAddendumColumnCount,
  contractsListContractAndSignedAddendaTotalRub,
  contractsListContractTotalAmount,
  contractsListMatchesSearch,
  contractsListMaxSignedAddendumSlotCount,
  contractsListPipelineStatus,
  contractsListPipelineStatusInfo,
  contractsListRemainingToPayRub,
  contractsListSignedAddendumRub,
  normalizeContractsListSearch,
  sumPackagePaymentsRub,
} from './contractsListUtils';

describe('поиск в списке договоров', () => {
  // Кириллические двойники — через коды: в тексте теста их не отличить от латинских.
  const CYR_P = '\u0440';

  /** Договор с живым номером в formData (в номере — кириллическая «р»). */
  const pkg7751 = {
    formData: {
      contract: { number: `7751${CYR_P}-8` },
      customer: { type: 'PERSON', fullName: 'Иванова Ирина Олеговна' },
      object: { objectAddress: 'Мурманск, Ленина 5-12' },
    },
  } as unknown as ContractDocumentPackage;

  const matches = (search: string) =>
    contractsListMatchesSearch(pkg7751, normalizeContractsListSearch(search));

  it('находит договор по номеру, набранному в любой раскладке', () => {
    expect(matches(`7751${CYR_P}-8`)).toBe(true);
    expect(matches('7751p-8')).toBe(true);
    expect(matches(' 7751P-8 ')).toBe(true);
    expect(matches('7752p-8')).toBe(false);
  });

  it('ищет по заказчику и адресу объекта без учёта регистра', () => {
    expect(matches('иванова')).toBe(true);
    expect(matches('ленина 5')).toBe(true);
    expect(matches('петрова')).toBe(false);
  });

  it('пустой запрос ничего не отсекает', () => {
    expect(matches('   ')).toBe(true);
    expect(normalizeContractsListSearch('   ')).toBe('');
  });
});

describe('contractsListContractTotalAmount', () => {
  it('берёт сумму договора из формы (то же значение, что видно в пакете)', () => {
    expect(
      contractsListContractTotalAmount({
        contract: { totalAmount: '17474,00' },
      })
    ).toBe(17474);
  });

  it('пробелы и точка-разделитель тоже поддерживаются', () => {
    expect(contractsListContractTotalAmount({ contract: { totalAmount: '17 474,50' } })).toBe(
      17474.5
    );
    expect(contractsListContractTotalAmount({ contract: { totalAmount: '17474.50' } })).toBe(
      17474.5
    );
  });

  it('пустая сумма в форме — фолбэк на смету (снимок + скидка)', () => {
    expect(
      contractsListContractTotalAmount({
        contract: { totalAmount: '', discountPercent: '' },
        estimate: { selectedPresetId: 'est1', snapshot: { total: 20000 } },
      })
    ).toBe(20000);
  });

  it('нет ни суммы, ни сметы — null', () => {
    expect(contractsListContractTotalAmount({})).toBeNull();
    expect(contractsListContractTotalAmount({ estimate: { selectedPresetId: 'est1' } })).toBeNull();
  });
});

type PaymentRow = { amount: string; paymentType: string; addendumNumber?: number };

function pkg(input: {
  id: string;
  kind?: ContractDocumentPackageKind;
  totalAmount: string;
  addenda?: Array<{ status?: string; total: number; excluded?: number }>;
  payments?: PaymentRow[];
}): ContractDocumentPackage {
  return {
    id: input.id,
    kind: input.kind ?? 'REPAIR',
    status: 'CONTRACT_CONCLUDED',
    formData: {
      contract: { totalAmount: input.totalAmount },
      addendumSlotCount: input.addenda?.length ?? 0,
      addendumSlots: (input.addenda ?? []).map((a) => ({
        status: a.status ?? 'SIGNED',
        snapshot: { total: a.total, rooms: [] },
        excludedSnapshot: { total: a.excluded ?? 0, rooms: [] },
      })),
    },
    payments: input.payments ?? [],
  } as unknown as ContractDocumentPackage;
}

/**
 * Договор 1931р-5 (прод, 10.12.2026): договор 110 167; Д/с №1 = 15 696 − 6 400,
 * Д/с №2 = 4 500 − 3 346,50 (в печати Д/с — 1 154 ₽). Журнал оплат:
 * 78 000 + 9 296 (Д/с №1) + 1 154 (Д/с №2) + 32 167 (окончательный расчёт).
 */
function package1931r5(): ContractDocumentPackage {
  return pkg({
    id: 'pkg_1931r_5',
    totalAmount: '110167',
    addenda: [
      { total: 15696, excluded: 6400 },
      { total: 4500, excluded: 3346.5 },
    ],
    payments: [
      { amount: '78000', paymentType: 'PREPAYMENT' },
      { amount: '9296', paymentType: 'AMENDMENT', addendumNumber: 1 },
      { amount: '1154', paymentType: 'AMENDMENT', addendumNumber: 2 },
      { amount: '32167', paymentType: 'FINAL' },
    ],
  });
}

describe('остаток в списке договоров', () => {
  it('сумма подписанного Д/с — как в сводке оплат: доп. работы минус непроводимые, целыми рублями', () => {
    const p = package1931r5();
    const form = mergePackageFormData(p.formData);
    expect(contractsListSignedAddendumRub(form, 0, p.kind)).toBe(9296);
    // 4 500 − 3 346,50 = 1 153,50 → в печати Д/с 1 154 ₽ — его и платит клиент.
    expect(contractsListSignedAddendumRub(form, 1, p.kind)).toBe(1154);
    expect(contractsListSignedAddendumRub(form, 2, p.kind)).toBeNull();
  });

  it('полностью оплаченный договор 1931р-5: остаток 0, а не 9 746 (как в сводке оплат)', () => {
    const p = package1931r5();
    const form = mergePackageFormData(p.formData);
    const addendumColumnCount = contractsListMaxSignedAddendumSlotCount([p]);
    expect(addendumColumnCount).toBe(2);

    // 110 167 + 9 296 + 1 154 (раньше: + 15 696 + 4 500 = 130 363).
    expect(
      contractsListContractAndSignedAddendaTotalRub(
        form,
        contractsListContractTotalAmount(p.formData),
        addendumColumnCount,
        p.kind
      )
    ).toBe(120617);

    const agg = aggregateContractsListPackagesMoney([p], addendumColumnCount);
    expect(agg.totalRub).toBe(110167);
    expect(agg.totalWithAddendaRub).toBe(120617);
    expect(agg.paidRub).toBe(120617);
    expect(agg.remainingRub).toBe(0);
  });

  it('неподписанный Д/с не входит в «СД итог.» и остаток', () => {
    const p = pkg({
      id: 'pkg_unsigned_ds',
      totalAmount: '100000',
      addenda: [{ status: 'OPEN', total: 20000 }],
      payments: [{ amount: '100000', paymentType: 'FINAL' }],
    });
    const agg = aggregateContractsListPackagesMoney([p], 1);
    expect(agg.totalWithAddendaRub).toBe(100000);
    expect(agg.remainingRub).toBe(0);
  });

  it('отрицательный Д/с (только непроводимые) уменьшает «СД итог.»', () => {
    const p = pkg({
      id: 'pkg_reduction',
      totalAmount: '50000',
      addenda: [{ total: 0, excluded: 3389.6 }],
      payments: [{ amount: '46610', paymentType: 'FINAL' }],
    });
    const form = mergePackageFormData(p.formData);
    expect(contractsListSignedAddendumRub(form, 0, p.kind)).toBe(-3390);
    const agg = aggregateContractsListPackagesMoney([p], 1);
    expect(agg.totalWithAddendaRub).toBe(46610);
    expect(agg.remainingRub).toBe(0);
  });

  it('возврат уменьшает оплаченное — как в сводке оплат хаба', () => {
    const p = pkg({
      id: 'pkg_refund',
      totalAmount: '100000',
      payments: [
        { amount: '70000', paymentType: 'PREPAYMENT' },
        { amount: '20000', paymentType: 'REFUND' },
      ],
    });
    expect(sumPackagePaymentsRub(p)).toBe(50000);
    const agg = aggregateContractsListPackagesMoney([p], 0);
    expect(agg.paidRub).toBe(50000);
    // Раньше возврат считался оплатой: остаток 10 000 вместо 50 000.
    expect(agg.remainingRub).toBe(50000);
  });

  it('остаток в списке не бывает отрицательным (переплата — 0)', () => {
    expect(contractsListRemainingToPayRub(1000, 1000)).toBe(0);
    expect(contractsListRemainingToPayRub(1000, 1500)).toBe(0);
    expect(contractsListRemainingToPayRub(1000, 400)).toBe(600);
    expect(contractsListRemainingToPayRub(null, 400)).toBeNull();
  });

  it('сортировка по остатку считает его той же формулой', () => {
    const paid = package1931r5();
    const debt = pkg({
      id: 'pkg_debt',
      totalAmount: '110167',
      addenda: [{ total: 15696, excluded: 6400 }],
      payments: [{ amount: '78000', paymentType: 'PREPAYMENT' }],
    });
    const cmp = compareContractListRows(paid, debt, 'remaining', 'asc', [], 2);
    // Полностью оплаченный (0) — выше договора с долгом 41 463.
    expect(cmp).toBeLessThan(0);
  });
});

describe('колонки Д/с в списке договоров', () => {
  it('считаются по всем направлениям: окна с подписанным Д/с — и без договора ремонта в выборке', () => {
    // Раньше колонки искали только у «Ремонта»: без него колонок не было, и остаток
    // окон считался без Д/с — 0 вместо 5 000.
    const windows = pkg({
      id: 'pkg_windows_ds',
      kind: 'WINDOWS',
      totalAmount: '100000',
      addenda: [{ total: 5000 }],
      payments: [{ amount: '100000', paymentType: 'FINAL' }],
    });
    const count = contractsListAddendumColumnCount([windows]);
    expect(count).toBe(1);
    const agg = aggregateContractsListPackagesMoney([windows], count);
    expect(agg.totalWithAddendaRub).toBe(105000);
    expect(agg.remainingRub).toBe(5000);
  });

  it('максимальный номер подписанного Д/с на странице — по любому направлению', () => {
    const repair = pkg({
      id: 'pkg_repair_ds',
      totalAmount: '100000',
      addenda: [{ total: 1000 }, { total: 2000 }],
    });
    const doors = pkg({
      id: 'pkg_doors_ds',
      kind: 'DOORS',
      totalAmount: '100000',
      addenda: [{ status: 'OPEN', total: 1000 }, { total: 3000 }, { total: 4000 }],
    });
    expect(contractsListAddendumColumnCount([repair])).toBe(2);
    expect(contractsListAddendumColumnCount([repair, doors])).toBe(3);
  });

  it('нет подписанных Д/с — колонок нет; пустой список — 0', () => {
    expect(
      contractsListAddendumColumnCount([pkg({ id: 'pkg_no_ds', totalAmount: '100000' })])
    ).toBe(0);
    expect(
      contractsListAddendumColumnCount([
        pkg({
          id: 'pkg_draft_ds',
          totalAmount: '100000',
          addenda: [{ status: 'OPEN', total: 1000 }],
        }),
      ])
    ).toBe(0);
    expect(contractsListAddendumColumnCount([])).toBe(0);
  });
});

describe('порог оплаты «В работе» конкретного договора в списке', () => {
  /** Подписанный договор ремонта на 100 000 ₽: акт начала работ есть, оплачено 60 000 ₽ (60%). */
  const signedRepair = (): ContractDocumentPackage => ({
    id: 'pkg_repair',
    kind: 'REPAIR',
    title: null,
    status: 'CONTRACT_CONCLUDED',
    createdById: null,
    createdAt: '2026-10-01T00:00:00.000Z',
    updatedAt: '2026-10-01T00:00:00.000Z',
    formData: {
      contract: { totalAmount: '100000' },
      repairWorkStartActSignedAt: '2026-10-02',
      repairWorkStartActPhotoUrl: 'act-start.png',
    },
    payments: [{ amount: '60000' }],
  });

  it('договор, подписанный до снижения порога, считается по своему порогу из строки списка', () => {
    expect(contractsListPipelineStatus({ ...signedRepair(), workStartMinPayPct: 50 })).toBe(
      'WORK_IN_PROGRESS'
    );
  });

  it('договор, подписанный после повышения порога, — по новому порогу', () => {
    const info = contractsListPipelineStatusInfo({ ...signedRepair(), workStartMinPayPct: 80 });
    expect(info.status).toBe('SIGNED');
    expect(info.signedPaymentDue).toBe(true);
  });

  it('в строке нет своего порога — берётся действующий (в тестах 70%)', () => {
    expect(contractsListPipelineStatus(signedRepair())).toBe('SIGNED');
    expect(contractsListPipelineStatus({ ...signedRepair(), workStartMinPayPct: 60 })).toBe(
      'WORK_IN_PROGRESS'
    );
  });
});
