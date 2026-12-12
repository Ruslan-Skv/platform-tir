import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { InstallerAdvanceSheetsService } from './installer-advance-sheets.service';

const WINDOWS = ContractDocumentPackageKind.WINDOWS;
const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;

/** 12.12.2026 13:20 по Москве. */
const NOW = new Date('2026-12-12T10:20:30.000Z');

/** Наценка 33% действовала до 01.11.2026, затем — 50%. */
const history = [
  {
    kind: WINDOWS,
    dateFrom: new Date('1970-01-01T00:00:00.000Z'),
    windowsWorkOrderMarkupPercent: 33,
    ceilingsWorkOrderCornerPrice: null,
    repairWorkOrderMarkupPercent: null,
    repairWorkOrderTaxPercent: null,
    repairWorkStartMinPayPercent: null,
  },
  {
    kind: WINDOWS,
    dateFrom: new Date('2026-11-01T10:00:00.000Z'),
    windowsWorkOrderMarkupPercent: 50,
    ceilingsWorkOrderCornerPrice: null,
    repairWorkOrderMarkupPercent: null,
    repairWorkOrderTaxPercent: null,
    repairWorkStartMinPayPercent: null,
  },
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

function makeService(pkg: { status: ContractDocumentPackageStatus; formData: unknown }) {
  const prisma = {
    contractDocumentPackage: {
      findFirst: jest.fn().mockResolvedValue({
        id: 'pkg1',
        kind: WINDOWS,
        status: pkg.status,
        formData: pkg.formData,
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      }),
    },
    installerMaster: { findUnique: jest.fn().mockResolvedValue({ id: 'inst-1' }) },
    installerMasterGrade: { findMany: jest.fn().mockResolvedValue([]) },
    installerAdvanceSheet: { findMany: jest.fn().mockResolvedValue([]) },
    contractDocumentCalcSettingsPeriod: { findMany: jest.fn().mockResolvedValue(history) },
    contractDocumentPackageInstallerAdvance: {
      findMany: jest.fn().mockResolvedValue([{ amount: { toNumber: () => 1000 } }]),
    },
  };
  const service = new InstallerAdvanceSheetsService(
    prisma as unknown as PrismaService,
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
