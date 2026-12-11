import {
  findPackagesLinkedToCustomers,
  parsePackageContractTotal,
  parseLinkedCrmCustomerId,
  parsePackageContractDate,
  parsePackageContractNumber,
} from './customer-linked-packages.util';

function makePrisma(packages: Array<Record<string, unknown>>) {
  return {
    contractDocumentPackage: {
      findMany: jest.fn().mockResolvedValue(packages),
    },
  };
}

describe('customer-linked-packages.util', () => {
  it('парсит id карточки из formData', () => {
    expect(parseLinkedCrmCustomerId({ _linkedCrmCustomerId: ' cm1 ' })).toBe('cm1');
    expect(parseLinkedCrmCustomerId({})).toBeNull();
    expect(parseLinkedCrmCustomerId(null)).toBeNull();
  });

  it('номер договора: contract.number, затем мебельные номера через «/»', () => {
    expect(parsePackageContractNumber({ contract: { number: 'Р-101' } })).toBe('Р-101');
    expect(
      parsePackageContractNumber({
        furniture: {
          manufacture: { contract: { number: 'М-1' } },
          montage: { enabled: true, contract: { number: 'М-2' } },
          appliances: { enabled: false, contract: { number: 'М-3' } },
        },
      }),
    ).toBe('М-1 / М-2');
    expect(parsePackageContractNumber({})).toBeNull();
  });

  it('сумма договора из contract.totalAmount (строка с запятой)', () => {
    expect(parsePackageContractTotal({ contract: { totalAmount: '17474,00' } })).toBe(17474);
    expect(parsePackageContractTotal({ contract: { totalAmount: '17 474,50' } })).toBe(17474.5);
    expect(parsePackageContractTotal({ contract: { totalAmount: '' } })).toBeNull();
    expect(parsePackageContractTotal({})).toBeNull();
  });

  it('дата договора из contractConcludedAt', () => {
    const d = parsePackageContractDate({ contractConcludedAt: '2026-09-01' });
    expect(d?.toISOString().slice(0, 10)).toBe('2026-09-01');
    expect(parsePackageContractDate({})).toBeNull();
  });

  it('атрибуция пакетов по _linkedCrmCustomerId', async () => {
    const prisma = makePrisma([
      {
        id: 'p1',
        kind: 'REPAIR',
        status: 'DRAFT',
        formData: {
          _linkedCrmCustomerId: 'cm1',
          contract: { number: 'Р-1', totalAmount: '17474,00' },
        },
        createdAt: new Date('2026-09-01'),
        payments: [{ amount: 5000 }, { amount: 2474 }],
      },
      {
        id: 'p2',
        kind: 'FURNITURE',
        status: 'DRAFT',
        formData: {},
        createdAt: new Date('2026-09-02'),
        payments: [],
      },
    ]);
    const map = await findPackagesLinkedToCustomers(prisma as never, ['cm1']);
    expect(map.get('cm1')?.map((p) => p.id)).toEqual(['p1']);
    expect(map.get('cm1')?.[0].contractNumber).toBe('Р-1');
    expect(map.get('cm1')?.[0].totalAmount).toBe(17474);
    expect(map.get('cm1')?.[0].paidAmount).toBe(7474);
    expect(map.get('cm1')?.[0].remainingAmount).toBe(10000);
  });

  /** Деньги единственного пакета, привязанного к карточке cm1. */
  async function moneyOf(pkg: Record<string, unknown>) {
    const formData = { _linkedCrmCustomerId: 'cm1', ...(pkg.formData as Record<string, unknown>) };
    const prisma = makePrisma([{ ...pkg, formData }]);
    const map = await findPackagesLinkedToCustomers(prisma as never, ['cm1']);
    const { totalAmount, paidAmount, remainingAmount } = map.get('cm1')![0]!;
    return { totalAmount, paidAmount, remainingAmount };
  }

  // Слоты Д/с реального договора 1931р-5: 15 696 − 6 400 и 4 500 − 3 346,50 (в печати 1 154).
  const slots1931r5 = [
    { status: 'SIGNED', snapshot: { total: 15696 }, excludedSnapshot: { total: 6400 } },
    { status: 'SIGNED', snapshot: { total: 4500 }, excludedSnapshot: { total: 3346.5 } },
  ];
  const formData1931r5 = {
    contract: { totalAmount: '110167' },
    addendumSlotCount: 2,
    addendumSlots: slots1931r5,
  };

  it('всё к оплате = сумма договора + подписанные Д/с, как «СД итог.» в списке (договор 1931р-5)', async () => {
    expect(
      await moneyOf({
        kind: 'REPAIR',
        formData: formData1931r5,
        payments: [
          { amount: 78000, paymentType: 'PREPAYMENT' },
          { amount: 9296, paymentType: 'AMENDMENT', addendumNumber: 1 },
          { amount: 1154, paymentType: 'AMENDMENT', addendumNumber: 2 },
          { amount: 32167, paymentType: 'FINAL' },
        ],
      }),
    ).toEqual({ totalAmount: 120617, paidAmount: 120617, remainingAmount: 0 });
  });

  it('неоплаченный подписанный Д/с входит в остаток', async () => {
    // Раньше: 110 167 − 110 167 → остаток 0, хотя 9 296 + 1 154 по Д/с не оплачены.
    expect(
      await moneyOf({
        kind: 'REPAIR',
        formData: formData1931r5,
        payments: [{ amount: 110167, paymentType: 'FINAL' }],
      }),
    ).toEqual({ totalAmount: 120617, paidAmount: 110167, remainingAmount: 10450 });
  });

  it('неподписанный Д/с не входит в сумму к оплате', async () => {
    expect(
      await moneyOf({
        kind: 'REPAIR',
        formData: {
          contract: { totalAmount: '110167' },
          addendumSlotCount: 1,
          addendumSlots: [{ ...slots1931r5[0], status: 'OPEN' }],
        },
        payments: [{ amount: 110167, paymentType: 'FINAL' }],
      }),
    ).toEqual({ totalAmount: 110167, paidAmount: 110167, remainingAmount: 0 });
  });

  it('возврат уменьшает оплаченное, а не увеличивает его', async () => {
    // Раньше возврат считался оплатой: оплачено 90 000, остаток 10 000 вместо 50 000.
    expect(
      await moneyOf({
        kind: 'REPAIR',
        formData: { contract: { totalAmount: '100000' } },
        payments: [
          { amount: 70000, paymentType: 'PREPAYMENT' },
          { amount: 20000, paymentType: 'REFUND' },
        ],
      }),
    ).toEqual({ totalAmount: 100000, paidAmount: 50000, remainingAmount: 50000 });
  });

  it('у продуктовых направлений подписанный Д/с считается по спецификации', async () => {
    expect(
      await moneyOf({
        kind: 'WINDOWS',
        formData: {
          contract: { totalAmount: '100000' },
          addendumSlotCount: 1,
          addendumSlots: [
            {
              status: 'SIGNED',
              specificationAddedLines: [{ name: 'Подоконник', quantity: '2', price: '1500' }],
            },
          ],
        },
        payments: [{ amount: 100000, paymentType: 'FINAL' }],
      }),
    ).toEqual({ totalAmount: 103000, paidAmount: 100000, remainingAmount: 3000 });
  });

  it('переплата не даёт отрицательного остатка', async () => {
    expect(
      await moneyOf({
        kind: 'REPAIR',
        formData: { contract: { totalAmount: '100000' } },
        payments: [{ amount: 130000, paymentType: 'FINAL' }],
      }),
    ).toEqual({ totalAmount: 100000, paidAmount: 130000, remainingAmount: 0 });
  });

  it('из журнала выбирается тип оплаты — без него возврат снова считался бы оплатой', async () => {
    const prisma = makePrisma([]);
    await findPackagesLinkedToCustomers(prisma as never, ['cm1']);
    const query = (prisma.contractDocumentPackage.findMany as jest.Mock).mock.calls[0]![0];
    expect(query.select.payments.select).toEqual({ amount: true, paymentType: true });
  });
});
