import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ReactNode } from 'react';

import {
  type PublicPaymentLink,
  getPublicPaymentLink,
  notifyPaymentLink,
  startPaymentLinkOnline,
} from '@/shared/api/contract-documents/payment-links';

import { PaymentLinkPageView } from './PaymentLinkPageView';
import { buildRequisiteLines, hasBankDetails, requisiteLinesToText } from './paymentLinkRequisites';
import { redirectTo } from './redirectTo';

jest.mock('next/navigation', () => ({ useParams: () => ({ token: 'tok-1' }) }));
jest.mock('next/link', () => ({
  __esModule: true,
  default: ({ href, children }: { href: string; children: ReactNode }) => (
    <a href={href}>{children}</a>
  ),
}));
jest.mock(
  './PaymentLinkPage.module.css',
  () => new Proxy({}, { get: (_t, key) => (typeof key === 'string' ? key : '') })
);
jest.mock('@/shared/api/contract-documents/payment-links', () => ({
  ...jest.requireActual('@/shared/api/contract-documents/payment-links'),
  getPublicPaymentLink: jest.fn(),
  notifyPaymentLink: jest.fn(),
  startPaymentLinkOnline: jest.fn(),
}));
jest.mock('./redirectTo', () => ({ redirectTo: jest.fn() }));

const getMock = getPublicPaymentLink as jest.Mock;
const notifyMock = notifyPaymentLink as jest.Mock;
const onlineMock = startPaymentLinkOnline as jest.Mock;
const redirectToMock = redirectTo as jest.Mock;

function link(patch: Partial<PublicPaymentLink> = {}): PublicPaymentLink {
  return {
    status: 'ACTIVE',
    amount: '125000.50',
    purpose: 'Счёт № 12 к договору № 7',
    customerName: 'Иванов Иван',
    executor: {
      title: 'ООО «Строй»',
      kind: 'COMPANY',
      companyName: 'ООО «Строй»',
      inn: '5190123456',
      kpp: '519001001',
      ogrn: '1025100000000',
      ogrnip: '',
      legalAddress: 'Мурманск, ул. Ленина, 1',
      bankName: 'Сбербанк',
      bik: '044525225',
      corrAccount: '30101810500000000225',
      settlementAccount: '40702810100000000000',
      email: '',
    },
    paymentQrs: [{ url: '/uploads/qr/sbp.png', title: 'СБП' }],
    expiresAt: '2027-02-01T00:00:00.000Z',
    notifiedAt: null,
    paidAt: null,
    canNotify: true,
    onlinePayment: false,
    ...patch,
  };
}

describe('paymentLinkRequisites', () => {
  it('строки реквизитов: только заполненные; ИП — без КПП и ОГРН', () => {
    const lines = buildRequisiteLines(link().executor);
    expect(lines.map((l) => l.label)).toEqual([
      'Получатель',
      'ИНН',
      'КПП',
      'ОГРН',
      'Банк получателя',
      'БИК',
      'Счёт получателя',
      'Корр. счёт',
    ]);
    expect(requisiteLinesToText(lines).split('\n')[0]).toBe('Получатель: ООО «Строй»');

    const ip = buildRequisiteLines({
      ...link().executor,
      kind: 'ENTREPRENEUR',
      ogrnip: '319519000000000',
      kpp: '',
    });
    expect(ip.map((l) => l.label)).not.toContain('КПП');
    expect(ip.map((l) => l.label)).not.toContain('ОГРН');
    expect(ip.map((l) => l.label)).toContain('ОГРНИП');
  });

  it('hasBankDetails — счёт и БИК', () => {
    expect(hasBankDetails(link().executor)).toBe(true);
    expect(hasBankDetails({ ...link().executor, bik: '' })).toBe(false);
  });
});

describe('PaymentLinkPageView', () => {
  beforeEach(() => {
    jest.clearAllMocks();
    getMock.mockResolvedValue(link());
  });

  it('показывает сумму, QR и реквизиты для перевода', async () => {
    render(<PaymentLinkPageView />);
    // Неразрывный пробел в разрядах — от toLocaleString
    expect(
      await screen.findByText(/^125[\s\u00A0\u202F]000,50[\s\u00A0\u202F]₽$/)
    ).toBeInTheDocument();
    expect(screen.getByText('Счёт № 12 к договору № 7 · Иванов Иван')).toBeInTheDocument();
    const qr = screen.getByRole('img', { name: 'СБП' });
    expect(qr).toHaveAttribute('src', '/uploads/qr/sbp.png');
    const section = screen.getByRole('region', { name: 'Реквизиты для оплаты' });
    expect(section).toHaveTextContent('40702810100000000000');
    expect(section).toHaveTextContent('Сбербанк');
  });

  it('«Я оплатил(а)» отправляет имя и комментарий, страница показывает статус', async () => {
    notifyMock.mockResolvedValue(
      link({ status: 'NOTIFIED', canNotify: false, notifiedAt: '2027-01-02T10:00:00.000Z' })
    );
    render(<PaymentLinkPageView />);
    await screen.findByLabelText('Ваше имя');
    expect(screen.getByLabelText('Ваше имя')).toHaveValue('Иванов Иван');
    fireEvent.change(screen.getByLabelText(/Комментарий/), {
      target: { value: 'Переводом сегодня' },
    });
    fireEvent.click(screen.getByRole('button', { name: 'Я оплатил(а)' }));
    await waitFor(() =>
      expect(notifyMock).toHaveBeenCalledWith('tok-1', {
        confirmed: true,
        name: 'Иванов Иван',
        comment: 'Переводом сегодня',
      })
    );
    expect(await screen.findByText(/Вы сообщили об оплате/)).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Я оплатил(а)' })).not.toBeInTheDocument();
  });

  it('оплаченная ссылка — без способов оплаты, со статусом', async () => {
    getMock.mockResolvedValue(
      link({ status: 'PAID', canNotify: false, paidAt: '2027-01-02T10:00:00.000Z' })
    );
    render(<PaymentLinkPageView />);
    expect(await screen.findByText(/Оплата получена/)).toBeInTheDocument();
    expect(screen.queryByRole('region', { name: 'Реквизиты для оплаты' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Я оплатил(а)' })).not.toBeInTheDocument();
  });

  it('онлайн-оплата: кнопка перенаправляет на страницу провайдера', async () => {
    getMock.mockResolvedValue(link({ onlinePayment: true }));
    onlineMock.mockResolvedValue({ paymentId: 'p1', confirmationUrl: 'https://pay.example/x' });
    render(<PaymentLinkPageView />);
    fireEvent.click(await screen.findByRole('button', { name: 'Оплатить онлайн' }));
    await waitFor(() => expect(redirectToMock).toHaveBeenCalledWith('https://pay.example/x'));
  });

  it('недействительная ссылка — понятная ошибка', async () => {
    getMock.mockRejectedValue(new Error('Ссылка недействительна'));
    render(<PaymentLinkPageView />);
    expect(await screen.findByText('Ссылка недействительна')).toBeInTheDocument();
  });
});
