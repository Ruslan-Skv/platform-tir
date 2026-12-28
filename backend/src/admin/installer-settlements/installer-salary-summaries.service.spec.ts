import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { InstallerSalarySummariesService } from './installer-salary-summaries.service';

const WINDOWS = ContractDocumentPackageKind.WINDOWS;
const CEILINGS = ContractDocumentPackageKind.CEILINGS;
const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;
const IN_PROGRESS = ContractDocumentPackageStatus.IN_PROGRESS;

/** 12.12.2026 13:20 по Москве. */
const NOW = new Date('2026-12-12T10:20:30.000Z');

const EPOCH = new Date('1970-01-01T00:00:00.000Z');

/** Период настроек направления: значение имеют только наценка заказ-наряда и цена угла. */
function settingsPeriod(
  kind: ContractDocumentPackageKind,
  dateFrom: Date,
  values: { windowsWorkOrderMarkupPercent: number; ceilingsWorkOrderCornerPrice?: number | null },
) {
  return {
    kind,
    dateFrom,
    windowsWorkOrderMarkupPercent: values.windowsWorkOrderMarkupPercent,
    ceilingsWorkOrderCornerPrice: values.ceilingsWorkOrderCornerPrice ?? null,
    repairWorkOrderMarkupPercent: null,
    repairWorkOrderTaxPercent: null,
    repairWorkStartMinPayPercent: null,
  };
}

/** Наценка 33% действовала до 01.11.2026, затем — 50%. */
const history = [
  settingsPeriod(WINDOWS, EPOCH, { windowsWorkOrderMarkupPercent: 33 }),
  settingsPeriod(WINDOWS, new Date('2026-11-01T10:00:00.000Z'), {
    windowsWorkOrderMarkupPercent: 50,
  }),
];

/** Потолки: наценка 43%; цена угла 60 ₽ действовала до 01.12.2026, затем — 100 ₽. */
const ceilingsHistory = [
  settingsPeriod(CEILINGS, EPOCH, {
    windowsWorkOrderMarkupPercent: 43,
    ceilingsWorkOrderCornerPrice: 60,
  }),
  settingsPeriod(CEILINGS, new Date('2026-12-01T10:00:00.000Z'), {
    windowsWorkOrderMarkupPercent: 43,
    ceilingsWorkOrderCornerPrice: 100,
  }),
];

/** Смета договора: одна строка на 10 000 ₽, назначен мастер inst-1. */
const formData = {
  estimate: {
    snapshot: {
      total: 10000,
      rooms: [
        {
          name: 'Кухня',
          total: 10000,
          lines: [{ name: 'Монтаж', unit: 'шт', quantity: 1, amount: 10000 }],
        },
      ],
    },
  },
  finalEstimateInstallerAssignments: { 'Кухня::Монтаж::шт': { installerId: 'inst-1' } },
};

/** Договор потолков: смета 10 000 ₽ и углы 11 шт — всё назначено мастеру inst-1. */
const ceilingsFormData = {
  ...formData,
  ceilingsSpecification: { ceilings: [{ extras: [{ name: 'Углы', qty: '11' }] }] },
  finalEstimateInstallerAssignments: {
    'Кухня::Монтаж::шт': { installerId: 'inst-1' },
    'ceilings-corners::Кухня': { installerId: 'inst-1' },
  },
};

function makePrisma(settingsHistory: unknown[] = history) {
  const prisma = {
    contractDocumentPackageInstallerAdvance: { findMany: jest.fn().mockResolvedValue([]) },
    installerMaster: { findMany: jest.fn().mockResolvedValue([]) },
    installerMasterGrade: { findMany: jest.fn().mockResolvedValue([]) },
    installerAdvanceSheet: { findMany: jest.fn().mockResolvedValue([]) },
    contractDocumentCalcSettingsPeriod: { findMany: jest.fn().mockResolvedValue(settingsHistory) },
  };
  return {
    prisma: prisma as unknown as PrismaService,
    findSettings: prisma.contractDocumentCalcSettingsPeriod.findMany,
  };
}

describe('InstallerSalarySummariesService.byPackages: наценка заказ-наряда', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('подписанный договор — наценка на момент подписания: смена настройки не пересчитывает з/п', async () => {
    const { prisma } = makePrisma();
    const result = await new InstallerSalarySummariesService(prisma).byPackages([
      {
        id: 'signed_before',
        kind: WINDOWS,
        status: CONCLUDED,
        formData: { ...formData, contractConcludedAt: '2026-10-20T10:00:00.000Z' },
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      },
      {
        id: 'signed_after',
        kind: WINDOWS,
        status: CONCLUDED,
        formData: { ...formData, contractConcludedAt: '2026-11-20T10:00:00.000Z' },
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      },
    ]);

    // 10 000 ₽ × (1 − 33%) и 10 000 ₽ × (1 − 50%).
    expect(result.get('signed_before')?.total).toBe(6700);
    expect(result.get('signed_after')?.total).toBe(5000);
  });

  it('черновик — наценка, действующая сейчас', async () => {
    const { prisma } = makePrisma();

    const result = await new InstallerSalarySummariesService(prisma).byPackages([
      {
        id: 'draft',
        kind: WINDOWS,
        status: IN_PROGRESS,
        formData,
        createdAt: new Date('2026-11-20T00:00:00.000Z'),
      },
    ]);

    expect(result.get('draft')?.total).toBe(5000);
  });

  it('история настроек читается один раз на всю выборку', async () => {
    const { prisma, findSettings } = makePrisma();
    const pkg = {
      kind: WINDOWS as ContractDocumentPackageKind,
      status: CONCLUDED as ContractDocumentPackageStatus,
      formData,
      createdAt: new Date('2026-10-01T00:00:00.000Z'),
    };

    await new InstallerSalarySummariesService(prisma).byPackages([
      { id: 'a', ...pkg },
      { id: 'b', ...pkg },
      { id: 'c', ...pkg },
    ]);

    expect(findSettings).toHaveBeenCalledTimes(1);
  });

  it('смена настройки, запланированная на будущее, з/п не меняет', async () => {
    const { prisma } = makePrisma();
    prisma.contractDocumentCalcSettingsPeriod.findMany = jest.fn().mockResolvedValue([
      ...history,
      settingsPeriod(WINDOWS, new Date('2026-12-20T00:00:00.000Z'), {
        windowsWorkOrderMarkupPercent: 60,
      }),
    ]);

    const result = await new InstallerSalarySummariesService(prisma).byPackages([
      {
        id: 'draft',
        kind: WINDOWS,
        status: IN_PROGRESS,
        formData,
        createdAt: new Date('2026-11-20T00:00:00.000Z'),
      },
    ]);

    expect(result.get('draft')?.total).toBe(5000);
  });
});

describe('InstallerSalarySummariesService.byPackages: переплатившие мастера', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('выданное каждому мастеру против его начисления; имя — живое из справочника', async () => {
    const { prisma } = makePrisma();
    const advanceRow = (
      id: string,
      installerId: string | null,
      amount: number,
      installerName: string,
    ) => ({
      id,
      packageId: 'pkg',
      installerId,
      installerName,
      paidAt: new Date('2026-12-11T00:00:00.000Z'),
      amount: { toNumber: () => amount },
      paymentMethod: 'CASH',
      note: null,
      createdBy: null,
    });
    prisma.contractDocumentPackageInstallerAdvance.findMany = jest
      .fn()
      .mockResolvedValue([
        advanceRow('1', 'inst-1', 7000, 'Снимок И.'),
        advanceRow('2', 'inst-2', 1000, 'Снимок Р.'),
        advanceRow('3', null, 500, 'Удалённый М.'),
      ]);
    prisma.installerMaster.findMany = jest.fn().mockResolvedValue([
      { id: 'inst-1', fullName: 'Изместьев В.' },
      { id: 'inst-2', fullName: 'Русаков О.' },
    ]);

    const result = await new InstallerSalarySummariesService(prisma).byPackages([
      {
        id: 'pkg',
        kind: WINDOWS,
        status: CONCLUDED,
        formData: { ...formData, contractConcludedAt: '2026-10-20T10:00:00.000Z' },
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      },
    ]);

    // Начислено 6 700 (10 000 × (1 − 33%)) мастеру inst-1: его переплата 300;
    // inst-2 не назначен на работы — вся его выдача 1 000; удалённый мастер — 500.
    expect(result.get('pkg')?.overpaidMasters).toEqual([
      { installerId: 'inst-2', installerName: 'Русаков О.', amount: 1000 },
      { installerId: null, installerName: 'Удалённый М.', amount: 500 },
      { installerId: 'inst-1', installerName: 'Изместьев В.', amount: 300 },
    ]);
    // Выдано 8 500 от начисленных 6 700 → 127%.
    expect(result.get('pkg')?.paidPercent).toBe(127);
  });
});

describe('InstallerSalarySummariesService.byPackages: углы потолков', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('полная з/п — итог заказ-наряда с углами; цена угла — на момент подписания договора', async () => {
    const { prisma } = makePrisma(ceilingsHistory);
    const pkg = {
      kind: CEILINGS as ContractDocumentPackageKind,
      status: CONCLUDED as ContractDocumentPackageStatus,
      createdAt: new Date('2026-11-01T00:00:00.000Z'),
    };

    const result = await new InstallerSalarySummariesService(prisma).byPackages([
      {
        id: 'signed_before',
        ...pkg,
        formData: { ...ceilingsFormData, contractConcludedAt: '2026-11-20T10:00:00.000Z' },
      },
      {
        id: 'signed_after',
        ...pkg,
        formData: { ...ceilingsFormData, contractConcludedAt: '2026-12-10T10:00:00.000Z' },
      },
    ]);

    // 10 000 × (1 − 43%) + углы 11 × 60 и 11 × 100.
    expect(result.get('signed_before')?.total).toBe(6360);
    expect(result.get('signed_after')?.total).toBe(6800);
  });

  it('черновик — цена угла, действующая сейчас', async () => {
    const { prisma } = makePrisma(ceilingsHistory);

    const result = await new InstallerSalarySummariesService(prisma).byPackages([
      {
        id: 'draft',
        kind: CEILINGS,
        status: IN_PROGRESS,
        formData: ceilingsFormData,
        createdAt: new Date('2026-12-10T00:00:00.000Z'),
      },
    ]);

    expect(result.get('draft')?.total).toBe(6800);
  });
});
