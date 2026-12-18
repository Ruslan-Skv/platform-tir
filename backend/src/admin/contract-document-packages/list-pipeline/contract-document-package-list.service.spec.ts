import { ContractDocumentPackageListService } from './contract-document-package-list.service';

/** Кириллические двойники — через коды: в тексте теста их не отличить от латинских. */
const CYR_P = '\u0440';

/** Договор «Ремонт» с живым номером в formData (в номере — кириллическая «р»). */
function makePackage(overrides: Record<string, unknown> = {}) {
  return {
    id: 'pkg-1',
    kind: 'REPAIR',
    title: null,
    status: 'CONTRACT_CONCLUDED',
    formData: {
      contract: { number: `7751${CYR_P}-8` },
      customer: { type: 'PERSON', fullName: 'Иванова Ирина Олеговна' },
      object: { objectAddress: 'Мурманск, Ленина 5-12' },
    },
    createdAt: new Date('2026-09-17T15:22:24.869Z'),
    updatedAt: new Date('2026-12-08T19:08:11.128Z'),
    responsibleManagerId: null,
    createdById: null,
    deletedById: null,
    payments: [],
    documentObject: null,
    _count: { versions: 0 },
    ...overrides,
  };
}

function makeService(rows: ReturnType<typeof makePackage>[]) {
  const prisma = {
    contractDocumentPackage: { findMany: jest.fn().mockResolvedValue(rows) },
    contractDocumentSigningSession: { findMany: jest.fn().mockResolvedValue([]) },
    contractDocumentCalcSettingsPeriod: { findMany: jest.fn().mockResolvedValue([]) },
  };
  return new ContractDocumentPackageListService(prisma as never);
}

/** ID договоров, найденных поиском (список без пагинации). */
async function searchIds(service: ContractDocumentPackageListService, search: string) {
  const rows = await service.findAll({ search });
  if (!Array.isArray(rows)) throw new Error('ожидали список без пагинации');
  return rows.map((row) => row.id);
}

describe('ContractDocumentPackageListService.findAll — поиск', () => {
  it('находит договор по живому номеру из пакета, набранному в любой раскладке', async () => {
    const service = makeService([makePackage()]);

    expect(await searchIds(service, `7751${CYR_P}-8`)).toEqual(['pkg-1']);
    expect(await searchIds(service, '7751p-8')).toEqual(['pkg-1']);
    expect(await searchIds(service, '  7751P-8 ')).toEqual(['pkg-1']);
    expect(await searchIds(service, '7752p-8')).toEqual([]);
  });

  it('ищет по заказчику и адресу объекта и отсекает чужое', async () => {
    const service = makeService([
      makePackage(),
      makePackage({
        id: 'pkg-2',
        formData: {
          contract: { number: '3742п-7' },
          customer: { type: 'PERSON', fullName: 'Петрова Анна Сергеевна' },
          object: { objectAddress: 'Мурманск, Заводская 1' },
        },
      }),
    ]);

    expect(await searchIds(service, 'иванова')).toEqual(['pkg-1']);
    expect(await searchIds(service, 'заводская 1')).toEqual(['pkg-2']);
    expect(await searchIds(service, 'сидорова')).toEqual([]);
  });

  it('ищет по названию объекта, привязанного к пакету', async () => {
    const service = makeService([
      makePackage({
        formData: { contract: { number: '' } },
        documentObject: { name: 'Офис на Трудинова' },
      }),
    ]);

    expect(await searchIds(service, 'трудинова')).toEqual(['pkg-1']);
    expect(await searchIds(service, 'иванова')).toEqual([]);
  });

  it('пустой запрос ничего не отсекает', async () => {
    expect(await searchIds(makeService([makePackage()]), '   ')).toEqual(['pkg-1']);
  });
});
