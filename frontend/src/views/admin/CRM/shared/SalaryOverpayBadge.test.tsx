import { render, screen } from '@testing-library/react';

import type { RepairScheduleSalarySummary } from '@/shared/api/crm/admin-repair-schedules';

import { SalaryOverpayBadge } from './SalaryOverpayBadge';

function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./salary-overpay-badge.module.css', mockCssProxy);

/** Текст с обычными пробелами вместо неразрывных (Intl группирует разряды через NBSP). */
const withPlainSpaces = (content: string) => content.replace(/\u00A0/g, ' ');

/** Договор 1931р-5 после исправления исключений: начислено 67 042 ₽, выдано 72 378 ₽. */
const overpaid: RepairScheduleSalarySummary = {
  total: 67041.9,
  paid: 72378,
  paidPercent: 108,
  overpaidMasters: [
    { installerId: 'izmetev', installerName: 'Изместьев В.', amount: 5365.84 },
    { installerId: null, installerName: 'Удалённый М.', amount: 0.3 },
  ],
};

describe('SalaryOverpayBadge', () => {
  it('переплата: бейдж и рядом — фамилия мастера с суммой переплаты', () => {
    render(<SalaryOverpayBadge salary={overpaid} />);

    expect(screen.getByText('переплата')).toBeInTheDocument();
    expect(
      screen.getByText((content) => withPlainSpaces(content) === 'Изместьев 5 366 ₽')
    ).toBeInTheDocument();
    // Удалённый из справочника мастер — подписью целиком; сумма меньше рубля — с копейками.
    expect(
      screen.getByText((content) => withPlainSpaces(content) === 'Удалённый М. 0,30 ₽')
    ).toBeInTheDocument();
  });

  it('старый ответ без списка мастеров — только бейдж', () => {
    render(<SalaryOverpayBadge salary={{ total: 100, paid: 150, paidPercent: 150 }} />);

    expect(screen.getByText('переплата')).toBeInTheDocument();
    expect(screen.queryByText(/₽/)).not.toBeInTheDocument();
  });

  it('без переплаты не рисуется', () => {
    const { container } = render(
      <SalaryOverpayBadge
        salary={{ ...overpaid, paid: 67041.9, paidPercent: 100, overpaidMasters: [] }}
      />
    );

    expect(container).toBeEmptyDOMElement();
  });
});
