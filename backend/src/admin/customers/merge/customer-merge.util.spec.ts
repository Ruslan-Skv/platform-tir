import type { Customer } from '@prisma/client';

import { planCustomerMerge } from './customer-merge.util';

function card(partial: Partial<Customer>): Customer {
  return {
    email: null,
    phone: null,
    phones: [],
    extendedProfile: null,
    ...partial,
  } as Customer;
}

describe('planCustomerMerge', () => {
  it('добавляет телефоны и адреса объекта дубля после данных основной карточки', () => {
    const plan = planCustomerMerge(
      card({
        phone: '8(911)-000-11-22',
        phones: ['8(911)-000-11-22'],
        extendedProfile: { objectAddresses: ['г.Мурманск Бабикова 12 кв 56'] },
      }),
      card({
        phone: '8(911)-000-11-22',
        phones: ['8(911)-000-11-22', '8(900)-555-33-44'],
        extendedProfile: { objectAddresses: ['Мурманск ул.Баумана 10-19'], address: 'другое' },
      }),
    );

    expect(plan.added).toEqual({
      phones: ['8(900)-555-33-44'],
      objectAddresses: ['Мурманск ул.Баумана 10-19'],
      email: false,
    });
    expect(plan.data.phones).toEqual(['8(911)-000-11-22', '8(900)-555-33-44']);
    expect(plan.data.phone).toBe('8(911)-000-11-22');
    expect(plan.data.extendedProfile).toEqual({
      objectAddresses: ['г.Мурманск Бабикова 12 кв 56', 'Мурманск ул.Баумана 10-19'],
    });
    // Поля основной карточки, не относящиеся к объединению, не трогаются.
    expect(plan.data).not.toHaveProperty('email');
  });

  it('тот же телефон в другом формате не дублируется', () => {
    const plan = planCustomerMerge(
      card({ phones: ['8 (911) 000-11-22'] }),
      card({ phones: ['+7 911 000-11-22'] }),
    );
    expect(plan.added.phones).toEqual([]);
    expect(plan.data).toEqual({});
  });

  it('e-mail берётся из дубля, только если у основной его нет', () => {
    const taken = planCustomerMerge(card({ email: null }), card({ email: 'a@b.ru' }));
    expect(taken.added.email).toBe(true);
    expect(taken.data.email).toBe('a@b.ru');

    const kept = planCustomerMerge(card({ email: 'main@b.ru' }), card({ email: 'dup@b.ru' }));
    expect(kept.added.email).toBe(false);
    expect(kept.data).not.toHaveProperty('email');
  });

  it('ничего нового в дубле — основная карточка не меняется', () => {
    const plan = planCustomerMerge(
      card({ phones: ['8(911)000-11-22'], extendedProfile: { objectAddresses: ['A'] } }),
      card({ phones: ['8(911)000-11-22'], extendedProfile: { objectAddresses: ['A'] } }),
    );
    expect(plan.data).toEqual({});
    expect(plan.added).toEqual({ phones: [], objectAddresses: [], email: false });
  });

  it('у основной не было телефонов — первым становится первый телефон дубля', () => {
    const plan = planCustomerMerge(card({}), card({ phone: '8(900)-1', phones: ['8(900)-1'] }));
    expect(plan.data.phone).toBe('8(900)-1');
    expect(plan.data.phones).toEqual(['8(900)-1']);
  });
});
