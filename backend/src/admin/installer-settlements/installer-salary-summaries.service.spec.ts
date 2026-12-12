import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { InstallerSalarySummariesService } from './installer-salary-summaries.service';

const WINDOWS = ContractDocumentPackageKind.WINDOWS;
const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;
const IN_PROGRESS = ContractDocumentPackageStatus.IN_PROGRESS;

/** 12.12.2026 13:20 по Москве. */
const NOW = new Date('2026-12-12T10:20:30.000Z');

const EPOCH = new Date('1970-01-01T00:00:00.000Z');

/** Период настроек направления: значение имеет только наценка заказ-наряда. */
function markupPeriod(dateFrom: Date, windowsWorkOrderMarkupPercent: number) {
  return {
    kind: WINDOWS,
    dateFrom,
    windowsWorkOrderMarkupPercent,
    ceilingsWorkOrderCornerPrice: null,
    repairWorkOrderMarkupPercent: null,
    repairWorkOrderTaxPercent: null,
    repairWorkStartMinPayPercent: null,
  };
}

/** Наценка 33% действовала до 01.11.2026, затем — 50%. */
const history = [markupPeriod(EPOCH, 33), markupPeriod(new Date('2026-11-01T10:00:00.000Z'), 50)];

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

function makePrisma() {
  const prisma = {
    contractDocumentPackageInstallerAdvance: { findMany: jest.fn().mockResolvedValue([]) },
    installerMaster: { findMany: jest.fn().mockResolvedValue([]) },
    installerMasterGrade: { findMany: jest.fn().mockResolvedValue([]) },
    installerAdvanceSheet: { findMany: jest.fn().mockResolvedValue([]) },
    contractDocumentCalcSettingsPeriod: { findMany: jest.fn().mockResolvedValue(history) },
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
    prisma.contractDocumentCalcSettingsPeriod.findMany = jest
      .fn()
      .mockResolvedValue([...history, markupPeriod(new Date('2026-12-20T00:00:00.000Z'), 60)]);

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
