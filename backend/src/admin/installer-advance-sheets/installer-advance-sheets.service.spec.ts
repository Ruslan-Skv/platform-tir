import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { InstallerAdvanceSheetsService } from './installer-advance-sheets.service';

const WINDOWS = ContractDocumentPackageKind.WINDOWS;
const CEILINGS = ContractDocumentPackageKind.CEILINGS;
const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;
const IN_PROGRESS = ContractDocumentPackageStatus.IN_PROGRESS;

/** 12.12.2026 13:20 по Москве. */
const NOW = new Date('2026-12-12T10:20:30.000Z');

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
  settingsPeriod(WINDOWS, new Date('1970-01-01T00:00:00.000Z'), {
    windowsWorkOrderMarkupPercent: 33,
  }),
  settingsPeriod(WINDOWS, new Date('2026-11-01T10:00:00.000Z'), {
    windowsWorkOrderMarkupPercent: 50,
  }),
];

/** Потолки: наценка 43%; цена угла 60 ₽ действовала до 01.12.2026, затем — 100 ₽. */
const ceilingsHistory = [
  settingsPeriod(CEILINGS, new Date('1970-01-01T00:00:00.000Z'), {
    windowsWorkOrderMarkupPercent: 43,
    ceilingsWorkOrderCornerPrice: 60,
  }),
  settingsPeriod(CEILINGS, new Date('2026-12-01T10:00:00.000Z'), {
    windowsWorkOrderMarkupPercent: 43,
    ceilingsWorkOrderCornerPrice: 100,
  }),
];

/** Смета договора: одна строка на 10 000 ₽, назначен мастер inst-1. */
const formData = (contractConcludedAt: string) => ({
  contractConcludedAt,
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
});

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

function makeService(
  pkg: { status: ContractDocumentPackageStatus; formData: unknown },
  options: { kind?: ContractDocumentPackageKind; settingsHistory?: unknown[] } = {},
) {
  const prisma = {
    contractDocumentPackage: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'pkg1',
        kind: options.kind ?? WINDOWS,
        status: pkg.status,
        formData: pkg.formData,
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      }),
    },
    installerMaster: { findUnique: jest.fn().mockResolvedValue({ id: 'inst-1' }) },
    installerMasterGrade: { findMany: jest.fn().mockResolvedValue([]) },
    installerAdvanceSheet: { findMany: jest.fn().mockResolvedValue([]) },
    contractDocumentCalcSettingsPeriod: {
      findMany: jest.fn().mockResolvedValue(options.settingsHistory ?? history),
    },
    contractDocumentPackageInstallerAdvance: {
      findMany: jest.fn().mockResolvedValue([{ amount: { toNumber: () => 1000 } }]),
    },
  };
  const service = new InstallerAdvanceSheetsService(
    prisma as unknown as PrismaService,
    {} as never,
    {} as never,
    {} as never,
  );
  return { service };
}

describe('InstallerAdvanceSheetsService.getPackageInstallerBalance', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('подписанный до смены наценки договор — начислено по наценке на момент подписания', async () => {
    const { service } = makeService({
      status: CONCLUDED,
      formData: formData('2026-10-20T10:00:00.000Z'),
    });

    // 10 000 × (1 − 33%) = 6 700; выдано 1 000.
    await expect(service.getPackageInstallerBalance('pkg1', 'inst-1')).resolves.toMatchObject({
      hasAccruals: true,
      accrued: 6700,
      paid: 1000,
      balance: 5700,
    });
  });

  it('подписанный после смены — по новой наценке', async () => {
    const { service } = makeService({
      status: CONCLUDED,
      formData: formData('2026-11-20T10:00:00.000Z'),
    });

    await expect(service.getPackageInstallerBalance('pkg1', 'inst-1')).resolves.toMatchObject({
      accrued: 5000,
      balance: 4000,
    });
  });
});

describe('InstallerAdvanceSheetsService.getPackageInstallerBalance: углы потолков', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  it('подписанный до смены цены угла — углы по цене на момент подписания', async () => {
    const { service } = makeService(
      { status: CONCLUDED, formData: ceilingsFormData('2026-11-20T10:00:00.000Z') },
      { kind: CEILINGS, settingsHistory: ceilingsHistory },
    );

    // 10 000 × (1 − 43%) = 5 700 + углы 11 × 60 = 660 → 6 360; выдано 1 000.
    await expect(service.getPackageInstallerBalance('pkg1', 'inst-1')).resolves.toMatchObject({
      hasAccruals: true,
      accrued: 6360,
      lineCount: 2,
      paid: 1000,
      balance: 5360,
    });
  });

  it('подписанный после смены — по новой цене угла', async () => {
    const { service } = makeService(
      { status: CONCLUDED, formData: ceilingsFormData('2026-12-10T10:00:00.000Z') },
      { kind: CEILINGS, settingsHistory: ceilingsHistory },
    );

    // 5 700 + углы 11 × 100 = 6 800.
    await expect(service.getPackageInstallerBalance('pkg1', 'inst-1')).resolves.toMatchObject({
      accrued: 6800,
      balance: 5800,
    });
  });

  it('черновик — цена угла, действующая сейчас', async () => {
    const { service } = makeService(
      { status: IN_PROGRESS, formData: ceilingsFormData('') },
      { kind: CEILINGS, settingsHistory: ceilingsHistory },
    );

    await expect(service.getPackageInstallerBalance('pkg1', 'inst-1')).resolves.toMatchObject({
      accrued: 6800,
      balance: 5800,
    });
  });
});
