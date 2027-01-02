import { loadParityFixture } from '../../common/testing/parity-fixture';
import { computeCrmCustomerProfileFillPercent } from './crm-customer-fill-percent.util';

/**
 * Паритет заполненности карточки заказчика с CRM-формой на фронте
 * (CRM/Customers/shared/crmCustomerFillPercent.ts) на общей фикстуре: та же карточка,
 * поданная как строка БД (здесь) и как форма редактирования (на фронте).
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

const fixture = loadParityFixture<{ cases: Case[] }>('customer-fill-percent');

describe('паритет с фронтендом: заполненность карточки заказчика (customer-fill-percent.json)', () => {
  it.each(fixture.cases.map((c) => [c.name, c] as const))('%s', (_name, c) => {
    expect(computeCrmCustomerProfileFillPercent(c.customer)).toBe(c.expected);
  });
});
