import type {
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';

import {
  collectAddendumPresetsBlockedByObject,
  formatAddendumObjectMismatchHint,
} from './addendumObjectMismatch';

function preset(id: string, title: string, groupId: string | undefined, objectAddress = '') {
  return { id, title, groupId, objectAddress } as unknown as ContractEstimatePreset;
}

const groups = [
  { id: 'g_bauman', title: 'Мурманск ул.Баумана 10-19' },
  { id: 'g_babikova', title: 'Мурманск ул.Баумана 12 кв. 56' },
] as unknown as ContractEstimateGroup[];

describe('collectAddendumPresetsBlockedByObject', () => {
  it('возвращает только расчёты другого объекта, подпись — заголовок группы', () => {
    const items = collectAddendumPresetsBlockedByObject({
      freePresets: [
        preset('est_1', 'Бабикова доп', 'g_babikova'),
        preset('est_2', 'Баумана минус', 'g_bauman'),
      ],
      objectKey: 'g_babikova',
      groups,
    });
    expect(items).toEqual([
      {
        id: 'est_2',
        title: 'Баумана минус',
        objectLabel: 'Мурманск ул.Баумана 10-19',
      },
    ]);
  });

  it('без объекта договора список пуст', () => {
    expect(
      collectAddendumPresetsBlockedByObject({
        freePresets: [preset('est_2', 'Баумана минус', 'g_bauman')],
        objectKey: '',
        groups,
      })
    ).toEqual([]);
  });

  it('расчёт без группы скрыт, когда объект договора задан', () => {
    const items = collectAddendumPresetsBlockedByObject({
      freePresets: [preset('est_3', 'Без адреса', undefined)],
      objectKey: 'g_bauman',
      groups,
    });
    expect(items).toEqual([{ id: 'est_3', title: 'Без адреса', objectLabel: 'вне объекта' }]);
  });

  it('неизвестная группа — адрес из расчёта', () => {
    const items = collectAddendumPresetsBlockedByObject({
      freePresets: [preset('est_4', 'Чужой', 'g_missing', 'ул. Ленина 1')],
      objectKey: 'g_bauman',
      groups,
    });
    expect(items[0]?.objectLabel).toBe('ул. Ленина 1');
  });
});

describe('formatAddendumObjectMismatchHint', () => {
  const items = [{ id: 'est_2', title: 'Баумана минус', objectLabel: 'Мурманск ул.Баумана 10-19' }];

  it('пустой список — пустая подсказка', () => {
    expect(formatAddendumObjectMismatchHint({ items: [], contractObjectLabel: 'X' })).toBe('');
  });

  it('называет скрытый расчёт и адрес объекта договора', () => {
    const text = formatAddendumObjectMismatchHint({
      items,
      contractObjectLabel: 'Мурманск ул.Баумана 12 кв. 56',
    });
    expect(text).toBe(
      'Свободные расчёты этого заказчика относятся к другим объектам, поэтому в списки Д/с не попадают: «Баумана минус» (Мурманск ул.Баумана 10-19). Чтобы прикрепить, откройте расчёт в разделе «Расчёты» и укажите в нём адрес объекта договора: Мурманск ул.Баумана 12 кв. 56.'
    );
  });

  it('длинный перечень обрезается с остатком', () => {
    const many = Array.from({ length: 7 }, (_, i) => ({
      id: `est_${i}`,
      title: `Расчёт ${i + 1}`,
      objectLabel: 'Адрес',
    }));
    const text = formatAddendumObjectMismatchHint({
      items: many,
      contractObjectLabel: 'Объект',
    });
    expect(text).toContain('«Расчёт 5» (Адрес) и ещё 2');
    expect(text).not.toContain('«Расчёт 6»');
  });

  it('объект договора «Вне объекта» — совет убрать адрес в расчёте', () => {
    const text = formatAddendumObjectMismatchHint({
      items,
      contractObjectLabel: 'Вне объекта',
    });
    expect(text).toContain('уберите адрес объекта в самом расчёте');
  });
});
