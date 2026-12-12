import type { ContractCalcSettingsHistoryItem } from '@/shared/api/admin-contract-document-packages';

import {
  calcSettingsHistoryRows,
  formatCalcSettingsChangedAt,
  formatCalcSettingsFromLabel,
} from './calcSettingsHistory';

const baseValues = {
  windowsWorkOrderMarkupPercent: 33,
  ceilingsWorkOrderCornerPrice: null,
  repairWorkOrderMarkupPercent: null,
  repairWorkOrderTaxPercent: null,
  repairWorkStartMinPayPercent: 70,
};

function item(
  id: string,
  dateFrom: string,
  values: Partial<ContractCalcSettingsHistoryItem>,
  extra: Partial<ContractCalcSettingsHistoryItem> = {}
): ContractCalcSettingsHistoryItem {
  return {
    ...baseValues,
    id,
    dateFrom,
    status: 'PAST',
    createdAt: null,
    changedByName: null,
    ...values,
    ...extra,
  };
}

const minPay = (entry: ContractCalcSettingsHistoryItem) =>
  `${entry.repairWorkStartMinPayPercent} %`;

describe('calcSettingsHistoryRows', () => {
  it('оставляет моменты, когда значение менялось: повторы схлопываются', () => {
    const history = [
      item(
        'p3',
        '2026-12-20T00:00:00.000Z',
        { repairWorkStartMinPayPercent: 50 },
        { status: 'FUTURE' }
      ),
      // Порог не менялся — сохраняли только налог и наценку заказ-наряда.
      item('p2', '2026-12-01T10:00:00.000Z', {
        repairWorkStartMinPayPercent: 80,
        repairWorkOrderTaxPercent: 7,
      }),
      item(
        'p1',
        '2026-11-01T10:00:00.000Z',
        { repairWorkStartMinPayPercent: 80 },
        { status: 'ACTIVE' }
      ),
      item('p0', '1970-01-01T00:00:00.000Z', { repairWorkStartMinPayPercent: 70 }),
    ];

    const rows = calcSettingsHistoryRows(history, minPay);

    expect(rows.map((row) => [row.id, row.status, row.fromLabel, row.valueText])).toEqual([
      ['p3', 'FUTURE', 'с 20.12.2026', '50 %'],
      ['p1', 'ACTIVE', 'с 01.11.2026', '80 %'],
      ['p0', 'PAST', 'с начала учёта', '70 %'],
    ]);
  });

  it('возвращение к прежнему значению — отдельная строка истории', () => {
    const history = [
      item(
        'p2',
        '2026-12-01T00:00:00.000Z',
        { repairWorkStartMinPayPercent: 70 },
        { status: 'ACTIVE' }
      ),
      item('p1', '2026-11-01T00:00:00.000Z', { repairWorkStartMinPayPercent: 80 }),
      item('p0', '1970-01-01T00:00:00.000Z', { repairWorkStartMinPayPercent: 70 }),
    ];

    expect(calcSettingsHistoryRows(history, minPay).map((row) => row.valueText)).toEqual([
      '70 %',
      '80 %',
      '70 %',
    ]);
  });

  it('кто и когда сохранил период, сохраняется в строке', () => {
    const history = [
      item(
        'p1',
        '2026-11-01T10:00:00.000Z',
        {},
        {
          status: 'ACTIVE',
          createdAt: '2026-11-01T09:30:00.000Z',
          changedByName: 'Иванова Анна',
        }
      ),
    ];

    expect(calcSettingsHistoryRows(history, minPay)[0]).toMatchObject({
      changedByName: 'Иванова Анна',
      createdAt: '2026-11-01T09:30:00.000Z',
    });
  });

  it('без истории — пустой список', () => {
    expect(calcSettingsHistoryRows([], minPay)).toEqual([]);
  });
});

describe('подписи дат истории', () => {
  it('начало дня по Москве: 21:00 UTC накануне — это «с» сегодняшнего числа', () => {
    expect(formatCalcSettingsFromLabel('2026-12-19T21:00:00.000Z')).toBe('с 20.12.2026');
    expect(formatCalcSettingsFromLabel('1970-01-01T00:00:00.000Z')).toBe('с начала учёта');
  });

  it('дата сохранения — дата и время по Москве; неизвестна — null', () => {
    expect(formatCalcSettingsChangedAt('2026-11-01T09:30:00.000Z')).toBe('01.11.2026, 12:30');
    expect(formatCalcSettingsChangedAt(null)).toBeNull();
  });
});
