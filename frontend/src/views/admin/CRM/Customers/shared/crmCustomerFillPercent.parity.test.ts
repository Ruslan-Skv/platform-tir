import type { CrmCustomerDetail } from '@/shared/api/admin-crm';
import { loadParityFixture } from '@/shared/lib/parity/loadParityFixture';

import {
  computeCrmCustomerFormFillPercent,
  formStateForFillPercent,
} from './crmCustomerFillPercent';
import { type CrmCustomerFormState, formFromCrmCustomerDetail } from './crmCustomerForm';

jest.mock('../modals/AddCrmCustomerModal.module.css', () => ({
  fillBannerSuccess: 'a',
  fillBannerProgress: 'b',
  fillBannerStarted: 'c',
  fillBannerLow: 'd',
}));

/**
 * Паритет заполненности карточки заказчика с бэкендом (`crm-customer-fill-percent.util.ts`)
 * на общей фикстуре: та же карточка — строкой БД на бэкенде и формой редактирования здесь.
 */

type Case = {
  name: string;
  customer: {
    id: string;
    entityType: string | null;
    email: string | null;
    phone: string | null;
    phones: string[];
    firstName: string;
    lastName: string | null;
    company: string | null;
    extendedProfile: Record<string, unknown>;
  };
  expected: number;
};

describe('паритет с бэкендом: заполненность карточки заказчика (customer-fill-percent.json)', () => {
  const fixture = loadParityFixture<{ cases: Case[] }>('customer-fill-percent');

  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    const detail = {
      ...c.customer,
      displayName: c.customer.firstName,
    } as unknown as CrmCustomerDetail;
    const { form, lockedPhones } = formFromCrmCustomerDetail(detail);
    const editForm = formStateForFillPercent(form, lockedPhones);
    expect(computeCrmCustomerFormFillPercent(editForm)).toBe(c.expected);
  });

  it('форма создания: пустая форма — 0%, e-mail и телефон — 40%', () => {
    const empty: CrmCustomerFormState = {
      ...formFromCrmCustomerDetail({} as CrmCustomerDetail).form,
      entityType: 'PERSON',
      phones: [''],
    };
    expect(computeCrmCustomerFormFillPercent(empty)).toBe(0);
    expect(
      computeCrmCustomerFormFillPercent({ ...empty, email: 'a@b.ru', phones: ['+7 900 000-00-00'] })
    ).toBe(40);
  });
});
