import { crmMergeHistorySummary } from './crmCustomerHistoryFields';

describe('crmMergeHistorySummary', () => {
  it('запись главной карточки: из какой карточки и что перенесено', () => {
    expect(
      crmMergeHistorySummary({
        phones: ['8(911)-060-11-57'],
        mergedFrom: {
          id: 'cst_dup',
          displayName: 'Астапов Дмитрий',
          moved: {
            documentPackages: 1,
            measurements: 2,
            estimatePresets: 0,
            invoices: 0,
            deals: 0,
            interactions: 0,
            tasks: 0,
          },
          added: { phones: [], objectAddresses: [], email: false },
        },
      })
    ).toBe('Из карточки «Астапов Дмитрий»: договоров: 1 · замеров: 2');
  });

  it('запись дубля: в какую карточку он объединён', () => {
    expect(
      crmMergeHistorySummary({
        mergedInto: { id: 'cst_main', displayName: 'Астапов Дмитрий Игоревич' },
      })
    ).toBe('Карточка объединена в «Астапов Дмитрий Игоревич»');
  });

  it('неполная запись — общая подпись', () => {
    expect(crmMergeHistorySummary({})).toBe('Объединение карточек');
    expect(crmMergeHistorySummary({ mergedInto: null })).toBe('Объединение карточек');
  });
});
