import type { CrmCustomerMergeMoved } from '@/shared/api/admin-crm';

import {
  crmCustomerPhones,
  crmCustomersSharePhone,
  crmMergeAddedPreview,
  crmMergeSearchSeed,
  crmObjectAddressesMissingInCard,
  defaultMergeTargetId,
  formatCrmMergeMoved,
  formatCrmMergeSearchStatus,
} from './crmCustomerMerge';

describe('formatCrmMergeSearchStatus', () => {
  it('автопоиск по телефону заказчика: найдено или пусто', () => {
    expect(formatCrmMergeSearchStatus({ state: 'byPhone', count: 2 })).toBe(
      'С тем же телефоном найдено: 2. Выберите карточку-дубль.'
    );
    expect(formatCrmMergeSearchStatus({ state: 'byPhone', count: 0 })).toBe(
      'С тем же телефоном других карточек нет.'
    );
  });

  it('поиск по введённому запросу', () => {
    expect(formatCrmMergeSearchStatus({ state: 'byQuery', query: 'Астапов', count: 1 })).toBe(
      'Найдено: 1. Выберите карточку-дубль.'
    );
    expect(formatCrmMergeSearchStatus({ state: 'byQuery', query: 'Астапов', count: 0 })).toBe(
      'По запросу «Астапов» карточек не найдено.'
    );
  });

  it('без телефона и с коротким запросом искать не по чему', () => {
    expect(formatCrmMergeSearchStatus({ state: 'tooShort' })).toBe(
      'Введите ФИО, телефон или адрес объекта — от двух символов.'
    );
  });
});

describe('crmCustomerMerge', () => {
  it('телефоны карточки: phones, иначе одиночный phone, без пустых и дублей', () => {
    expect(
      crmCustomerPhones({ phones: [' 8(911)-1 ', '', '8(911)-1'], phone: '8(911)-1' })
    ).toEqual(['8(911)-1']);
    expect(crmCustomerPhones({ phones: [], phone: '8(911)-2' })).toEqual(['8(911)-2']);
    expect(crmCustomerPhones({ phones: [], phone: null })).toEqual([]);
  });

  it('главная по умолчанию — старая карточка', () => {
    const older = { id: 'c_old', createdAt: '2026-09-25T16:55:00.000Z' };
    const newer = { id: 'c_new', createdAt: '2026-10-13T13:18:00.000Z' };
    expect(defaultMergeTargetId(older, newer)).toBe('c_old');
    expect(defaultMergeTargetId(newer, older)).toBe('c_old');
    // Дат нет — остаётся первая из пары.
    expect(defaultMergeTargetId({ id: 'a' }, { id: 'b' })).toBe('a');
  });

  it('общий телефон находится по цифрам независимо от формата', () => {
    expect(
      crmCustomersSharePhone({ phone: '8(911)-060-11-57' }, { phone: '+7 911 060-11-57' })
    ).toBe(true);
    expect(crmCustomersSharePhone({ phone: '8(911)-060-11-57' }, { phone: '8(900)-1' })).toBe(
      false
    );
    expect(crmCustomersSharePhone({ phone: null }, { phone: '8(900)-1' })).toBe(false);
  });

  it('превью: в главную добавляются только новые телефоны и адреса', () => {
    expect(
      crmMergeAddedPreview(
        {
          id: 't',
          createdAt: '',
          phone: '8(911)-060-11-57',
          phones: ['8(911)-060-11-57'],
          extendedProfile: { objectAddresses: ['Мурманск ул.Баумана 10-19'] },
        },
        {
          id: 's',
          createdAt: '',
          phone: '+7 (911) 060-11-57',
          phones: ['+7 (911) 060-11-57', '8(900)-200-30-40'],
          extendedProfile: { objectAddresses: ['г.Мурманск Бабикова 12 кв 56'] },
        }
      )
    ).toEqual({ phones: ['8(900)-200-30-40'], objectAddresses: ['г.Мурманск Бабикова 12 кв 56'] });
  });

  it('перенесённое перечисляется без нулей', () => {
    const moved: CrmCustomerMergeMoved = {
      documentPackages: 1,
      measurements: 2,
      estimatePresets: 0,
      invoices: 0,
      deals: 0,
      interactions: 3,
      tasks: 0,
    };
    expect(formatCrmMergeMoved(moved)).toBe('договоров: 1 · замеров: 2 · взаимодействий: 3');
    expect(
      formatCrmMergeMoved({
        documentPackages: 0,
        measurements: 0,
        estimatePresets: 0,
        invoices: 0,
        deals: 0,
        interactions: 0,
        tasks: 0,
      })
    ).toBe('нечего переносить');
  });

  it('поиск начинается с телефона цифрами', () => {
    expect(crmMergeSearchSeed({ phone: '8(911)-060-11-57' })).toBe('89110601157');
    expect(crmMergeSearchSeed({ phone: null })).toBe('');
  });

  it('в существующую карточку добавляются только новые адреса объекта', () => {
    expect(
      crmObjectAddressesMissingInCard(
        { extendedProfile: { objectAddresses: ['Мурманск ул.Баумана 10-19'] } },
        [' Мурманск ул.Баумана 10-19 ', 'г.Мурманск Бабикова 12 кв 56', '']
      )
    ).toEqual(['г.Мурманск Бабикова 12 кв 56']);
    expect(crmObjectAddressesMissingInCard({ extendedProfile: null }, [])).toEqual([]);
  });
});
