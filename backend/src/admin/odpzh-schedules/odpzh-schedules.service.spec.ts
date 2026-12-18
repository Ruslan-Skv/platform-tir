import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';
import { InstallationScheduleStatus } from '@prisma/client';
import type { Prisma } from '@prisma/client';

import {
  buildOdpzhScheduleRow,
  type OdpzhAttachedInstaller,
  type OdpzhPackageRecord,
  OdpzhSchedulesService,
} from './odpzh-schedules.service';

const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;
const PLANNED = InstallationScheduleStatus.PLANNED;

/** Кириллические двойники — через коды: в тексте теста их не отличить от латинских. */
const CYR_P = '\u0440';

const installersById = new Map<string, OdpzhAttachedInstaller>([
  ['inst-1', { id: 'inst-1', fullName: 'Тутунару И.', grade: '5 разряд' }],
  ['inst-2', { id: 'inst-2', fullName: 'Петров П.', grade: '—' }],
]);

/** Договор потолков: смета из двух строк, к заказ-наряду прикреплены два мастера. */
const baseFormData = {
  contract: { number: '3742п-7', date: '08.12.2026', workPeriod: '50', totalAmount: '47801' },
  selectedRepairInstallerIds: ['inst-1', 'inst-2'],
  estimate: {
    snapshot: {
      rooms: [
        {
          name: 'Комната',
          lines: [
            { name: 'Монтаж потолка', unit: 'м²', quantity: 17.03, amount: 6386.25 },
            { name: 'Обвод труб', unit: 'шт', quantity: 4, amount: 1320 },
          ],
        },
      ],
    },
  },
  finalEstimateInstallerAssignments: {
    'Комната::Монтаж потолка::м²': { installerId: 'inst-1' },
  },
} satisfies Prisma.JsonValue;

function makePackage(
  overrides: Partial<Pick<OdpzhPackageRecord, 'formData' | 'installationSchedules'>> = {},
): OdpzhPackageRecord {
  return {
    id: 'pkg1',
    kind: ContractDocumentPackageKind.CEILINGS,
    status: CONCLUDED,
    formData: baseFormData,
    payments: [],
    installationSchedules: [],
    createdAt: new Date('2026-12-08T09:22:02.695Z'),
    updatedAt: new Date('2026-12-15T11:39:53.781Z'),
    ...overrides,
  };
}

describe('buildOdpzhScheduleRow: мастера и распределение заказ-наряда', () => {
  it('прикреплённые к заказ-наряду мастера — только из справочника и без повторов', () => {
    const row = buildOdpzhScheduleRow(
      makePackage({
        formData: {
          ...baseFormData,
          selectedRepairInstallerIds: ['inst-1', 'inst-1', 'deleted-master', ' '],
        },
      }),
      installersById,
    );

    expect(row.attachedInstallers).toEqual([
      { id: 'inst-1', fullName: 'Тутунару И.', grade: '5 разряд' },
    ]);
  });

  it('распределение заказ-наряда — по назначениям строк сметы', () => {
    const partial = buildOdpzhScheduleRow(makePackage(), installersById);
    expect(partial.workOrderDistribution).toEqual({
      status: 'partial',
      totalRows: 2,
      assignedRows: 1,
    });

    const full = buildOdpzhScheduleRow(
      makePackage({
        formData: {
          ...baseFormData,
          finalEstimateInstallerAssignments: {
            'Комната::Монтаж потолка::м²': { installerId: 'inst-1' },
            'Комната::Обвод труб::шт': { installerId: 'inst-2' },
          },
        },
      }),
      installersById,
    );
    expect(full.workOrderDistribution).toEqual({ status: 'full', totalRows: 2, assignedRows: 2 });
  });

  it('имена монтажников — из графика монтажей; прикреплённые мастера — независимо от графика', () => {
    const row = buildOdpzhScheduleRow(
      makePackage({
        installationSchedules: [
          {
            id: 'e1',
            date: new Date('2026-12-17T00:00:00.000Z'),
            dateEnd: null,
            direction: 'CEILINGS',
            status: PLANNED,
            installerName: 'Тутунару И.',
            installerIds: ['inst-1'],
            workOrderKey: 'workOrder',
            completedAt: null,
          },
        ],
      }),
      installersById,
    );

    expect(row.installerNames).toEqual(['Тутунару И.']);
    expect(row.attachedInstallers.map((installer) => installer.id)).toEqual(['inst-1', 'inst-2']);
    expect(row.status).toBe('IN_PROGRESS');
  });
});

describe('OdpzhSchedulesService.findAll: поиск', () => {
  function makeService(packages: OdpzhPackageRecord[]) {
    const prisma = {
      contractDocumentPackage: { findMany: jest.fn().mockResolvedValue(packages) },
      installerMaster: { findMany: jest.fn().mockResolvedValue([]) },
      contractDocumentCalcSettingsPeriod: { findMany: jest.fn().mockResolvedValue([]) },
    };
    return new OdpzhSchedulesService(
      prisma as never,
      { byPackages: jest.fn().mockResolvedValue(new Map()) } as never,
    );
  }

  /** Адрес заказчика и адрес объекта разные: в строке план-графика показан адрес заказчика. */
  const formData = {
    ...baseFormData,
    contract: { ...baseFormData.contract, number: `3742${CYR_P}-7` },
    customer: {
      type: 'PERSON',
      fullName: 'Иванова Ирина Олеговна',
      address: 'Мурманск, Ленина 5-12',
    },
    object: { objectAddress: 'Мурманск, Заводская 1' },
  };
  const ids = (rows: Array<{ id: string }>) => rows.map((row) => row.id);

  it('находит договор по номеру, набранному в другой раскладке', async () => {
    const service = makeService([makePackage({ formData })]);

    expect(ids(await service.findAll({ search: '3742p-7' }))).toEqual(['pkg1']);
    expect(ids(await service.findAll({ search: `3742${CYR_P}-7` }))).toEqual(['pkg1']);
    expect(await service.findAll({ search: '3743p-7' })).toEqual([]);
  });

  it('ищет по показанному в строке адресу заказчика, по адресу объекта и по заказчику', async () => {
    const service = makeService([makePackage({ formData })]);

    expect(ids(await service.findAll({ search: 'ленина 5' }))).toEqual(['pkg1']);
    expect(ids(await service.findAll({ search: 'заводская' }))).toEqual(['pkg1']);
    expect(ids(await service.findAll({ search: 'иванова' }))).toEqual(['pkg1']);
    expect(await service.findAll({ search: 'сидорова' })).toEqual([]);
  });
});
