import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { InstallerSettlementsService } from './installer-settlements.service';

const CEILINGS = ContractDocumentPackageKind.CEILINGS;
const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;

/** 18.12.2026 12:00 по Москве. */
const NOW = new Date('2026-12-18T09:00:00.000Z');

/** Период настроек направления: значение имеют только наценка заказ-наряда и цена угла. */
function settingsPeriod(dateFrom: Date, ceilingsWorkOrderCornerPrice: number) {
  return {
    kind: CEILINGS,
    dateFrom,
    windowsWorkOrderMarkupPercent: 43,
    ceilingsWorkOrderCornerPrice,
    repairWorkOrderMarkupPercent: null,
    repairWorkOrderTaxPercent: null,
    repairWorkStartMinPayPercent: null,
  };
}

/** Потолки: наценка 43%; цена угла 60 ₽ действовала до 01.12.2026, затем — 100 ₽. */
const history = [
  settingsPeriod(new Date('1970-01-01T00:00:00.000Z'), 60),
  settingsPeriod(new Date('2026-12-01T10:00:00.000Z'), 100),
];

/** Договор потолков: смета 10 000 ₽ и углы 11 шт — всё назначено мастеру inst-1. */
const ceilingsFormData = (contractConcludedAt: string) => ({
  contractConcludedAt,
  estimate: {
    snapshot: {
      total: 10000,
      rooms: [
        {
          name: 'Комната',
          total: 10000,
          lines: [{ name: 'Монтаж', unit: 'м²', quantity: 1, amount: 10000 }],
        },
      ],
    },
  },
  ceilingsSpecification: { ceilings: [{ extras: [{ name: 'Углы', qty: '11' }] }] },
  finalEstimateInstallerAssignments: {
    'Комната::Монтаж::м²': { installerId: 'inst-1' },
    'ceilings-corners::Комната': { installerId: 'inst-1' },
  },
});

/** Строка договора из сырого запроса сводки (jsonb Prisma уже разобрал в объекты). */
function candidateRow(formData: ReturnType<typeof ceilingsFormData>) {
  return {
    id: 'pkg1',
    kind: CEILINGS,
    packageStatus: String(CONCLUDED),
    packageCreatedAt: new Date('2026-11-01T00:00:00.000Z'),
    contractNumber: '3742п-7',
    contractDate: '08.12.2026',
    contractConcludedAt: formData.contractConcludedAt,
    installerAttachedAt: null,
    customerName: 'Астапов Дмитрий',
    discountPercent: '',
    discountType: null,
    discountAmount: null,
    taxPercent: null,
    markupPercent: null,
    gradeIncreasePercent: null,
    installerGradeOverrides: null,
    addendumSlotCountText: '0',
    assignments: formData.finalEstimateInstallerAssignments,
    estimateSnapshot: formData.estimate.snapshot,
    ceilingsSpecification: formData.ceilingsSpecification,
    addendumSnapshots: [],
    addendumExcludedSnapshots: [],
    addendumSlotDiscountTypes: [],
    addendumSlotDiscountPercents: [],
    addendumSlotDiscountAmounts: [],
  };
}

/** Текст сырого запроса (шаблон Prisma.sql) — по нему различаем запросы журнала и сводки. */
function sqlText(query: unknown): string {
  const strings = (query as { strings?: readonly string[] } | null)?.strings;
  return strings ? strings.join('?') : '';
}

function makePrisma(formData: ReturnType<typeof ceilingsFormData>) {
  const prisma = {
    $queryRaw: jest.fn(),
    installerMaster: {
      findMany: jest
        .fn()
        .mockResolvedValue([{ id: 'inst-1', fullName: 'Тутунару И.', grade: null }]),
    },
    installerMasterGrade: { findMany: jest.fn().mockResolvedValue([]) },
    installerAdvanceSheet: { findMany: jest.fn().mockResolvedValue([]) },
    contractDocumentCalcSettingsPeriod: { findMany: jest.fn().mockResolvedValue(history) },
    contractDocumentPackageInstallerAdvance: { findMany: jest.fn().mockResolvedValue([]) },
  };
  // Договоры сводки — запрос с колонкой сметы; запросы журнала выплат — пустые.
  prisma.$queryRaw.mockImplementation((query: unknown) =>
    Promise.resolve(sqlText(query).includes('"estimateSnapshot"') ? [candidateRow(formData)] : []),
  );
  return prisma as unknown as PrismaService & { $queryRaw: jest.Mock };
}

describe('InstallerSettlementsService.findAll: углы потолков', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('начислено мастера — итог заказ-наряда с углами; цена угла — на момент подписания', async () => {
    const prisma = makePrisma(ceilingsFormData('2026-11-20T10:00:00.000Z'));

    const result = await new InstallerSettlementsService(prisma).findAll();

    // 10 000 × (1 − 43%) = 5 700 + углы 11 × 60 = 660; позиций: строка сметы + строка углов.
    expect(result.masters).toEqual([
      expect.objectContaining({
        installerId: 'inst-1',
        name: 'Тутунару И.',
        hasAccruals: true,
        accrued: 6360,
        lineCount: 2,
        paidTotal: 0,
        balance: 6360,
      }),
    ]);
  });

  it('подписанный после смены цены угла — по новой цене', async () => {
    const prisma = makePrisma(ceilingsFormData('2026-12-10T10:00:00.000Z'));

    const result = await new InstallerSettlementsService(prisma).findAll();

    // 5 700 + углы 11 × 100 = 6 800.
    expect(result.masters[0]).toMatchObject({ accrued: 6800, balance: 6800 });
  });

  it('договоры сводки читают спецификацию потолков из formData', async () => {
    const prisma = makePrisma(ceilingsFormData('2026-11-20T10:00:00.000Z'));

    await new InstallerSettlementsService(prisma).findAll();

    const queries = prisma.$queryRaw.mock.calls.map(([query]) => sqlText(query));
    const candidatesQuery = queries.find((text) => text.includes('"estimateSnapshot"'));
    expect(candidatesQuery).toContain(
      `p."formData"->'ceilingsSpecification' AS "ceilingsSpecification"`,
    );
  });
});
