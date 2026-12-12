import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import {
  CONTRACT_CALC_SETTINGS_EPOCH,
  ContractCalcSettingsResolver,
  contractCalcSettingsAnchor,
  contractCalcSettingsHistory,
  contractCalcSettingsPeriodAt,
  mergeContractCalcSettingsValues,
  normalizeContractCalcSettings,
  resolveContractCalcSettingsApplyMoment,
  resolveContractCalcSettingsAt,
} from './contract-calc-settings.resolver';

const WINDOWS = ContractDocumentPackageKind.WINDOWS;
const REPAIR = ContractDocumentPackageKind.REPAIR;
const CONCLUDED = ContractDocumentPackageStatus.CONTRACT_CONCLUDED;
const IN_PROGRESS = ContractDocumentPackageStatus.IN_PROGRESS;

/** 12.12.2026 13:20 по Москве. */
const NOW = new Date('2026-12-12T10:20:30.000Z');
const at = (iso: string) => new Date(iso);

const baseValues = {
  windowsWorkOrderMarkupPercent: 33,
  ceilingsWorkOrderCornerPrice: null,
  repairWorkOrderMarkupPercent: null,
  repairWorkOrderTaxPercent: null,
  repairWorkStartMinPayPercent: null,
};

function period(
  kind: ContractDocumentPackageKind,
  dateFrom: string,
  values: Record<string, unknown>,
) {
  return { ...baseValues, ...values, kind, dateFrom: at(dateFrom) };
}

const history = [
  period(WINDOWS, '1970-01-01T00:00:00.000Z', { windowsWorkOrderMarkupPercent: 30 }),
  period(WINDOWS, '2026-11-01T10:00:00.000Z', { windowsWorkOrderMarkupPercent: 35 }),
  period(REPAIR, '1970-01-01T00:00:00.000Z', { repairWorkStartMinPayPercent: 60 }),
];

describe('normalizeContractCalcSettings', () => {
  it('без значений — прежние значения по умолчанию (наценка 33%, порог оплаты 70%)', () => {
    expect(normalizeContractCalcSettings(null)).toEqual({
      ...baseValues,
      repairWorkStartMinPayPercent: 70,
    });
  });

  it('некорректный порог оплаты — 70, как и раньше', () => {
    expect(
      normalizeContractCalcSettings({ repairWorkStartMinPayPercent: 0 })
        .repairWorkStartMinPayPercent,
    ).toBe(70);
    expect(
      normalizeContractCalcSettings({ repairWorkStartMinPayPercent: 101 })
        .repairWorkStartMinPayPercent,
    ).toBe(70);
    expect(
      normalizeContractCalcSettings({ repairWorkStartMinPayPercent: 55 })
        .repairWorkStartMinPayPercent,
    ).toBe(55);
  });

  it('запасная наценка — только для некорректных значений, 0 — это 0', () => {
    expect(
      normalizeContractCalcSettings({ windowsWorkOrderMarkupPercent: 0 })
        .windowsWorkOrderMarkupPercent,
    ).toBe(0);
    expect(
      normalizeContractCalcSettings({ windowsWorkOrderMarkupPercent: 101 })
        .windowsWorkOrderMarkupPercent,
    ).toBe(33);
  });
});

describe('значение на момент', () => {
  it('действует последний из начавшихся не позже момента', () => {
    const sorted = [history[0]!, history[1]!];
    expect(
      resolveContractCalcSettingsAt(sorted, at('2026-10-15T00:00:00.000Z'))
        .windowsWorkOrderMarkupPercent,
    ).toBe(30);
    expect(
      resolveContractCalcSettingsAt(sorted, at('2026-11-01T10:00:00.000Z'))
        .windowsWorkOrderMarkupPercent,
    ).toBe(35);
    expect(resolveContractCalcSettingsAt(sorted, NOW).windowsWorkOrderMarkupPercent).toBe(35);
  });

  it('до первого периода и без периодов — значения по умолчанию', () => {
    expect(resolveContractCalcSettingsAt([], NOW)).toEqual(normalizeContractCalcSettings(null));
    expect(contractCalcSettingsPeriodAt([history[1]!], at('2026-01-01T00:00:00.000Z'))).toBeNull();
    expect(
      resolveContractCalcSettingsAt([history[1]!], at('2026-01-01T00:00:00.000Z'))
        .windowsWorkOrderMarkupPercent,
    ).toBe(33);
  });

  it('секунда подписания решает: до смены наценки — прежняя, после — новая', () => {
    const sorted = [history[0]!, history[1]!];
    expect(
      resolveContractCalcSettingsAt(sorted, at('2026-11-01T09:59:59.000Z'))
        .windowsWorkOrderMarkupPercent,
    ).toBe(30);
    expect(
      resolveContractCalcSettingsAt(sorted, at('2026-11-01T10:00:01.000Z'))
        .windowsWorkOrderMarkupPercent,
    ).toBe(35);
  });
});

describe('contractCalcSettingsAnchor: момент отсчёта договора', () => {
  it('черновик и отказ — сейчас', () => {
    const pkg = {
      status: IN_PROGRESS,
      formData: { contractConcludedAt: '2026-10-01T10:00:00.000Z' },
    };
    expect(contractCalcSettingsAnchor(pkg, NOW)).toBe(NOW);
    expect(
      contractCalcSettingsAnchor({ ...pkg, status: ContractDocumentPackageStatus.REFUSED }, NOW),
    ).toBe(NOW);
  });

  it('подписанный — момент подписания', () => {
    expect(
      contractCalcSettingsAnchor(
        { status: CONCLUDED, formData: { contractConcludedAt: '2026-10-01T10:00:00.000Z' } },
        NOW,
      ),
    ).toEqual(at('2026-10-01T10:00:00.000Z'));
  });

  it('подписанный без метки времени — дата договора (начало дня по Москве)', () => {
    const pkg = {
      status: CONCLUDED,
      formData: { contract: { date: '05.10.2026' } },
      createdAt: at('2026-09-01T00:00:00.000Z'),
    };
    expect(contractCalcSettingsAnchor(pkg, NOW)).toEqual(at('2026-10-04T21:00:00.000Z'));
    expect(
      contractCalcSettingsAnchor({ ...pkg, formData: { contract: { date: '2026-10-05' } } }, NOW),
    ).toEqual(at('2026-10-04T21:00:00.000Z'));
  });

  it('подписанный без даты — дата создания пакета; нет и её — сейчас', () => {
    const pkg = { status: CONCLUDED, formData: {}, createdAt: at('2026-09-01T00:00:00.000Z') };
    expect(contractCalcSettingsAnchor(pkg, NOW)).toEqual(at('2026-09-01T00:00:00.000Z'));
    expect(contractCalcSettingsAnchor({ status: CONCLUDED, formData: null }, NOW)).toBe(NOW);
  });
});

describe('resolveContractCalcSettingsApplyMoment: момент начала действия', () => {
  it('дата не задана или сегодняшняя — сейчас', () => {
    expect(resolveContractCalcSettingsApplyMoment(undefined, NOW)).toBe(NOW);
    expect(resolveContractCalcSettingsApplyMoment('', NOW)).toBe(NOW);
    expect(resolveContractCalcSettingsApplyMoment('2026-12-12', NOW)).toBe(NOW);
  });

  it('будущая дата — 00:00 по Москве', () => {
    expect(resolveContractCalcSettingsApplyMoment('2026-12-15', NOW)).toEqual(
      at('2026-12-14T21:00:00.000Z'),
    );
    expect(resolveContractCalcSettingsApplyMoment('2027-01-01', NOW)).toEqual(
      at('2026-12-31T21:00:00.000Z'),
    );
  });

  it('прошедшая дата — ошибка: задним числом настройки не меняются', () => {
    expect(() => resolveContractCalcSettingsApplyMoment('2026-12-11', NOW)).toThrow(
      'задним числом',
    );
  });

  it('сегодня считается по Москве, а не по UTC', () => {
    // 23:30 Москвы 12.12 — по Москве всё ещё «сегодня».
    const lateEveningMoscow = at('2026-12-12T20:30:00.000Z');
    expect(resolveContractCalcSettingsApplyMoment('2026-12-12', lateEveningMoscow)).toBe(
      lateEveningMoscow,
    );
    expect(resolveContractCalcSettingsApplyMoment('2026-12-13', lateEveningMoscow)).toEqual(
      at('2026-12-12T21:00:00.000Z'),
    );
    // 01:30 Москвы 13.12 — по UTC ещё 12.12, а в Москве «сегодня» уже 13-е.
    const afterMidnightMoscow = at('2026-12-12T22:30:00.000Z');
    expect(resolveContractCalcSettingsApplyMoment('2026-12-13', afterMidnightMoscow)).toBe(
      afterMidnightMoscow,
    );
    expect(() => resolveContractCalcSettingsApplyMoment('2026-12-12', afterMidnightMoscow)).toThrow(
      'задним числом',
    );
  });
});

describe('mergeContractCalcSettingsValues', () => {
  it('переданные поля заменяют базу, явный null сохраняется, непереданные — из базы', () => {
    const base = period(WINDOWS, '1970-01-01T00:00:00.000Z', { windowsWorkOrderMarkupPercent: 35 });
    expect(
      mergeContractCalcSettingsValues(base, {
        ceilingsWorkOrderCornerPrice: 500,
        repairWorkOrderTaxPercent: null,
      }),
    ).toEqual({
      ...baseValues,
      windowsWorkOrderMarkupPercent: 35,
      ceilingsWorkOrderCornerPrice: 500,
    });
  });

  it('без базы — пустые значения с переданными полями', () => {
    expect(mergeContractCalcSettingsValues(null, { windowsWorkOrderMarkupPercent: 40 })).toEqual({
      ...baseValues,
      windowsWorkOrderMarkupPercent: 40,
    });
  });
});

describe('ContractCalcSettingsResolver', () => {
  it('подписанный договор — значения на момент подписания, черновик — действующие сейчас', () => {
    const resolver = new ContractCalcSettingsResolver(history);
    const signedBefore = {
      kind: WINDOWS,
      status: CONCLUDED,
      formData: { contractConcludedAt: '2026-10-20T10:00:00.000Z' },
      createdAt: null,
    };
    const signedAfter = {
      kind: WINDOWS,
      status: CONCLUDED,
      formData: { contractConcludedAt: '2026-11-20T10:00:00.000Z' },
      createdAt: null,
    };
    const draft = { kind: WINDOWS, status: IN_PROGRESS, formData: {}, createdAt: null };

    expect(resolver.forPackage(signedBefore, NOW).windowsWorkOrderMarkupPercent).toBe(30);
    expect(resolver.forPackage(signedAfter, NOW).windowsWorkOrderMarkupPercent).toBe(35);
    expect(resolver.forPackage(draft, NOW).windowsWorkOrderMarkupPercent).toBe(35);
  });

  it('направления не смешиваются: у ремонта своя история', () => {
    const resolver = new ContractCalcSettingsResolver(history);
    expect(resolver.at(REPAIR, NOW).repairWorkStartMinPayPercent).toBe(60);
    expect(resolver.at(WINDOWS, NOW).repairWorkStartMinPayPercent).toBe(70);
    expect(resolver.history(REPAIR)).toHaveLength(1);
  });

  it('периоды сортируются по моменту начала независимо от порядка выборки', () => {
    const resolver = new ContractCalcSettingsResolver([history[1]!, history[0]!]);
    expect(resolver.history(WINDOWS).map((p) => p.dateFrom)).toEqual([
      CONTRACT_CALC_SETTINGS_EPOCH,
      at('2026-11-01T10:00:00.000Z'),
    ]);
  });
});

describe('contractCalcSettingsHistory', () => {
  const rows = [
    {
      ...history[0]!,
      id: 'p0',
      createdAt: at('2026-01-01T00:00:00.000Z'),
      changedBy: { firstName: 'Анна', lastName: 'Иванова' },
    },
    {
      ...history[1]!,
      id: 'p1',
      createdAt: at('2026-11-01T09:00:00.000Z'),
      changedBy: null,
    },
    {
      ...period(WINDOWS, '2026-12-20T00:00:00.000Z', { windowsWorkOrderMarkupPercent: 40 }),
      id: 'p2',
      createdAt: null,
      changedBy: { firstName: null, lastName: 'Петров' },
    },
  ];

  it('от новых к старым: будущий, действующий, прошлые', () => {
    const items = contractCalcSettingsHistory(rows, NOW);
    expect(items.map((item) => [item.id, item.status, item.windowsWorkOrderMarkupPercent])).toEqual(
      [
        ['p2', 'FUTURE', 40],
        ['p1', 'ACTIVE', 35],
        ['p0', 'PAST', 30],
      ],
    );
    expect(items.map((item) => item.id)).toEqual(['p2', 'p1', 'p0']);
  });

  it('кто и когда сохранил', () => {
    const [future, active, past] = contractCalcSettingsHistory(rows, NOW);
    expect(future).toMatchObject({ changedByName: 'Петров', createdAt: null });
    expect(active).toMatchObject({ changedByName: null, createdAt: '2026-11-01T09:00:00.000Z' });
    expect(past).toMatchObject({
      changedByName: 'Иванова Анна',
      dateFrom: '1970-01-01T00:00:00.000Z',
    });
  });
});
