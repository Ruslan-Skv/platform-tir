import { BadRequestException, NotFoundException } from '@nestjs/common';
import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import type { PrismaService } from '../../database/prisma.service';
import { ContractDocumentPackageKindSettingsService } from './contract-document-package-kind-settings.service';

const CEILINGS = ContractDocumentPackageKind.CEILINGS;
const REPAIR = ContractDocumentPackageKind.REPAIR;

/** 12.12.2026 13:20 по Москве. */
const NOW = new Date('2026-12-12T10:20:30.000Z');
const EPOCH = new Date('1970-01-01T00:00:00.000Z');
/** Начало 20.12.2026 по Москве. */
const FUTURE_MOSCOW_MIDNIGHT = new Date('2026-12-19T21:00:00.000Z');

const emptyValues = {
  windowsWorkOrderMarkupPercent: null,
  ceilingsWorkOrderCornerPrice: null,
  repairWorkOrderMarkupPercent: null,
  repairWorkOrderTaxPercent: null,
  repairWorkStartMinPayPercent: null,
};

type Period = {
  id: string;
  kind: ContractDocumentPackageKind;
  dateFrom: Date;
  createdAt: Date | null;
  changedBy: null;
} & typeof emptyValues;

function period(
  id: string,
  kind: ContractDocumentPackageKind,
  dateFrom: Date,
  values: Record<string, unknown>,
): Period {
  return {
    ...emptyValues,
    ...values,
    id,
    kind,
    dateFrom,
    createdAt: dateFrom,
    changedBy: null,
  };
}

type Pkg = {
  id: string;
  kind: ContractDocumentPackageKind;
  status: ContractDocumentPackageStatus;
  formData: Record<string, unknown>;
  createdAt: Date;
};

/** Prisma с историей периодов в памяти; сроки и поставщики — пустая строка настроек. */
function makePrisma(initial: Period[], packages: Pkg[] = []) {
  const rows = initial.map((item) => ({ ...item }));
  let seq = initial.length;
  const findMany = jest
    .fn()
    .mockImplementation(async (args?: { where?: { kind?: string } }) =>
      rows.filter((item) => args?.where?.kind === undefined || item.kind === args.where.kind),
    );
  const deleteMany = jest
    .fn()
    .mockImplementation(async ({ where }: { where: { kind: string; dateFrom: { gte: Date } } }) => {
      const remaining = rows.filter(
        (item) => !(item.kind === where.kind && item.dateFrom >= where.dateFrom.gte),
      );
      const count = rows.length - remaining.length;
      rows.splice(0, rows.length, ...remaining);
      return { count };
    });
  const create = jest
    .fn()
    .mockImplementation(async ({ data }: { data: Record<string, unknown> }) => {
      const created: Period = {
        ...emptyValues,
        id: `new_${++seq}`,
        createdAt: new Date(),
        changedBy: null,
        ...(data as Pick<Period, 'kind' | 'dateFrom'> & Partial<typeof emptyValues>),
      };
      rows.push(created);
      return created;
    });
  const $transaction = jest
    .fn()
    .mockImplementation(async (run: (tx: unknown) => Promise<unknown>) =>
      run({ contractDocumentCalcSettingsPeriod: { findMany, deleteMany, create } }),
    );
  const repairSettings = {
    findUnique: jest.fn().mockResolvedValue(null),
    upsert: jest.fn().mockImplementation(async (args: { create: object; update: object }) => ({
      ...args.create,
      ...args.update,
      updatedAt: NOW,
    })),
  };
  const packageFindUnique = jest
    .fn()
    .mockImplementation(
      async ({ where }: { where: { id: string } }) =>
        packages.find((pkg) => pkg.id === where.id) ?? null,
    );
  const prisma = {
    $transaction,
    contractDocumentCalcSettingsPeriod: { findMany, deleteMany },
    contractDocumentRepairSettings: repairSettings,
    contractDocumentPackage: { findUnique: packageFindUnique },
  };
  return {
    prisma: prisma as unknown as PrismaService,
    rows,
    create,
    repairSettings,
    packageFindUnique,
  };
}

const ceilingsHistory = (): Period[] => [
  period('p0', CEILINGS, EPOCH, {
    windowsWorkOrderMarkupPercent: 33,
    ceilingsWorkOrderCornerPrice: 300,
  }),
];

const repairHistory = (): Period[] => [
  period('r0', REPAIR, EPOCH, {
    repairWorkOrderMarkupPercent: 15,
    repairWorkOrderTaxPercent: 6,
    repairWorkStartMinPayPercent: 70,
  }),
];

describe('настройки расчётов с моментом действия', () => {
  beforeEach(() => {
    jest.useFakeTimers({ now: NOW });
  });
  afterEach(() => {
    jest.useRealTimers();
  });

  describe('заказ-наряд товарных направлений', () => {
    it('GET: действующие значения, когда изменили, и история от новых к старым', async () => {
      const activeAt = new Date('2026-11-01T10:00:00.000Z');
      const { prisma } = makePrisma([
        period('p0', CEILINGS, EPOCH, { windowsWorkOrderMarkupPercent: 30 }),
        {
          ...period('p1', CEILINGS, activeAt, {
            windowsWorkOrderMarkupPercent: 33,
            ceilingsWorkOrderCornerPrice: 300,
          }),
          createdAt: new Date('2026-11-01T09:00:00.000Z'),
        },
      ]);

      const result = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).getWorkOrderMarkupSettings(CEILINGS);

      expect(result).toMatchObject({
        kind: CEILINGS,
        windowsWorkOrderMarkupPercent: 33,
        ceilingsWorkOrderCornerPrice: 300,
        updatedAt: '2026-11-01T09:00:00.000Z',
      });
      expect(
        result.history.map((item) => [item.status, item.windowsWorkOrderMarkupPercent]),
      ).toEqual([
        ['ACTIVE', 33],
        ['PAST', 30],
      ]);
    });

    it('без сохранённых значений — прежние значения по умолчанию', async () => {
      const { prisma } = makePrisma([]);
      const result = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).getWorkOrderMarkupSettings(CEILINGS);

      expect(result).toMatchObject({
        windowsWorkOrderMarkupPercent: 33,
        ceilingsWorkOrderCornerPrice: null,
        updatedAt: null,
        history: [],
      });
    });

    it('PUT с момента сохранения: период начинается сейчас, прежний остаётся подписанным раньше', async () => {
      const { prisma, rows } = makePrisma(ceilingsHistory());

      const result = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).setWorkOrderMarkupSettings(
        CEILINGS,
        { windowsWorkOrderMarkupPercent: 40, ceilingsWorkOrderCornerPrice: 500 },
        'user_1',
      );

      expect(result).toMatchObject({
        windowsWorkOrderMarkupPercent: 40,
        ceilingsWorkOrderCornerPrice: 500,
      });
      expect(rows.map((item) => [item.dateFrom, item.windowsWorkOrderMarkupPercent])).toEqual([
        [EPOCH, 33],
        [NOW, 40],
      ]);
    });

    it('PUT с будущей даты: действующие значения не меняются, в истории — будущий период', async () => {
      const { prisma } = makePrisma(ceilingsHistory());

      const result = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).setWorkOrderMarkupSettings(
        CEILINGS,
        { windowsWorkOrderMarkupPercent: 40, applyFromDate: '2026-12-20' },
        'user_1',
      );

      expect(result.windowsWorkOrderMarkupPercent).toBe(33);
      expect(
        result.history.map((item) => [item.status, item.windowsWorkOrderMarkupPercent]),
      ).toEqual([
        ['FUTURE', 40],
        ['ACTIVE', 33],
      ]);
      expect(result.history[0].dateFrom).toBe(FUTURE_MOSCOW_MIDNIGHT.toISOString());
    });

    it('явный null сбрасывает цену угла', async () => {
      const { prisma, create } = makePrisma(ceilingsHistory());

      await new ContractDocumentPackageKindSettingsService(prisma).setWorkOrderMarkupSettings(
        CEILINGS,
        { windowsWorkOrderMarkupPercent: 35, ceilingsWorkOrderCornerPrice: null },
        'user_1',
      );

      expect(create.mock.calls[0][0].data).toMatchObject({
        windowsWorkOrderMarkupPercent: 35,
        ceilingsWorkOrderCornerPrice: null,
      });
    });

    it('непереданная цена угла сохраняется из действующего периода', async () => {
      const { prisma, create } = makePrisma(ceilingsHistory());

      await new ContractDocumentPackageKindSettingsService(prisma).setWorkOrderMarkupSettings(
        CEILINGS,
        { windowsWorkOrderMarkupPercent: 36 },
        'user_1',
      );

      expect(create.mock.calls[0][0].data).toMatchObject({
        windowsWorkOrderMarkupPercent: 36,
        ceilingsWorkOrderCornerPrice: 300,
      });
    });

    it('цена угла — только для потолков', async () => {
      const { prisma } = makePrisma([]);
      const service = new ContractDocumentPackageKindSettingsService(prisma);

      await expect(
        service.setWorkOrderMarkupSettings(ContractDocumentPackageKind.WINDOWS, {
          windowsWorkOrderMarkupPercent: 40,
          ceilingsWorkOrderCornerPrice: 300,
        }),
      ).rejects.toBeInstanceOf(BadRequestException);
      await expect(
        service.getWorkOrderMarkupSettings(ContractDocumentPackageKind.FURNITURE),
      ).rejects.toBeInstanceOf(BadRequestException);
    });

    it('прошедшая дата — 400, история не меняется', async () => {
      const { prisma, rows } = makePrisma(ceilingsHistory());

      await expect(
        new ContractDocumentPackageKindSettingsService(prisma).setWorkOrderMarkupSettings(
          CEILINGS,
          { windowsWorkOrderMarkupPercent: 40, applyFromDate: '2026-12-01' },
          'user_1',
        ),
      ).rejects.toBeInstanceOf(BadRequestException);
      expect(rows).toHaveLength(1);
    });
  });

  describe('ремонт', () => {
    it('GET: налог, наценка и порог оплаты — действующие значения с историей', async () => {
      const { prisma } = makePrisma(repairHistory());

      const result = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).getRepairWorkOrderSettings();

      expect(result).toMatchObject({
        markupPercent: 15,
        taxPercent: 6,
        updatedAt: EPOCH.toISOString(),
      });
      expect(result.history.map((item) => item.status)).toEqual(['ACTIVE']);

      const repair = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).getRepairSettings();
      expect(repair).toMatchObject({
        workOrderMarkupPercent: 15,
        workOrderTaxPercent: 6,
        workStartMinPayPercent: 70,
      });
    });

    it('порог оплаты сохраняется периодом и не трогает строку срока договора', async () => {
      const { prisma, repairSettings } = makePrisma(repairHistory());

      const result = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).setWorkPeriodSettings(REPAIR, { workStartMinPayPercent: 60 }, 'user_1');

      expect(result).toMatchObject({
        kind: REPAIR,
        workStartMinPayPercent: 60,
        updatedAt: NOW.toISOString(),
      });
      expect(repairSettings.upsert).not.toHaveBeenCalled();
    });

    it('срок договора сохраняется как прежде', async () => {
      const { prisma, repairSettings } = makePrisma(repairHistory());

      const result = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).setWorkPeriodSettings(REPAIR, { defaultWorkPeriodDays: 120 }, 'user_1');

      expect(repairSettings.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: expect.objectContaining({ defaultWorkPeriodDays: 120 }),
        }),
      );
      expect(result.defaultWorkPeriodDays).toBe(120);
    });

    it('порог оплаты с будущей даты: сейчас действует прежний', async () => {
      const { prisma } = makePrisma(repairHistory());

      const result = await new ContractDocumentPackageKindSettingsService(prisma).setRepairSettings(
        { workStartMinPayPercent: 50, applyFromDate: '2026-12-20' },
        'user_1',
      );

      expect(result.workStartMinPayPercent).toBe(70);
    });

    it('налог и наценка заказ-наряда сохраняются вместе одним периодом', async () => {
      const { prisma, create } = makePrisma(repairHistory());

      const result = await new ContractDocumentPackageKindSettingsService(
        prisma,
      ).setRepairWorkOrderSettings({ markupPercent: 20, taxPercent: 7 }, 'user_1');

      expect(create.mock.calls[0][0].data).toMatchObject({
        kind: REPAIR,
        repairWorkOrderMarkupPercent: 20,
        repairWorkOrderTaxPercent: 7,
        // Остальные значения направления переносятся из действующего периода.
        repairWorkStartMinPayPercent: 70,
      });
      expect(result).toMatchObject({ markupPercent: 20, taxPercent: 7 });
    });
  });

  describe('getEffectiveSettings', () => {
    const packages: Pkg[] = [
      {
        id: 'signed_before',
        kind: CEILINGS,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: { contractConcludedAt: '2026-10-01T10:00:00.000Z' },
        createdAt: new Date('2026-09-01T00:00:00.000Z'),
      },
      {
        id: 'signed_after',
        kind: CEILINGS,
        status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
        formData: { contractConcludedAt: '2026-11-05T10:00:00.000Z' },
        createdAt: new Date('2026-10-01T00:00:00.000Z'),
      },
      {
        id: 'draft',
        kind: CEILINGS,
        status: ContractDocumentPackageStatus.IN_PROGRESS,
        formData: {},
        createdAt: new Date('2026-11-05T10:00:00.000Z'),
      },
    ];
    const history = (): Period[] => [
      period('p0', CEILINGS, EPOCH, { windowsWorkOrderMarkupPercent: 30 }),
      period('p1', CEILINGS, new Date('2026-11-01T10:00:00.000Z'), {
        windowsWorkOrderMarkupPercent: 35,
        ceilingsWorkOrderCornerPrice: 300,
      }),
    ];

    it('подписанный договор — значения на момент подписания', async () => {
      const { prisma } = makePrisma(history(), packages);
      const service = new ContractDocumentPackageKindSettingsService(prisma);

      await expect(service.getEffectiveSettings('signed_before')).resolves.toEqual({
        packageId: 'signed_before',
        kind: CEILINGS,
        anchor: '2026-10-01T10:00:00.000Z',
        windowsWorkOrderMarkupPercent: 30,
        ceilingsWorkOrderCornerPrice: null,
        repairWorkOrderMarkupPercent: null,
        repairWorkOrderTaxPercent: null,
        repairWorkStartMinPayPercent: 70,
      });
      await expect(service.getEffectiveSettings('signed_after')).resolves.toMatchObject({
        anchor: '2026-11-05T10:00:00.000Z',
        windowsWorkOrderMarkupPercent: 35,
        ceilingsWorkOrderCornerPrice: 300,
      });
    });

    it('черновик — действующие сейчас', async () => {
      const { prisma } = makePrisma(history(), packages);

      await expect(
        new ContractDocumentPackageKindSettingsService(prisma).getEffectiveSettings('draft'),
      ).resolves.toMatchObject({
        anchor: NOW.toISOString(),
        windowsWorkOrderMarkupPercent: 35,
      });
    });

    it('нет пакета — 404', async () => {
      const { prisma } = makePrisma(history(), packages);

      await expect(
        new ContractDocumentPackageKindSettingsService(prisma).getEffectiveSettings('missing'),
      ).rejects.toBeInstanceOf(NotFoundException);
    });
  });
});
