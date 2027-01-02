import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import {
  type PaymentLinkAdminItem,
  cancelPaymentLink,
  confirmPaymentLink,
  createPaymentLink,
  dismissPaymentLinkNotification,
  listPaymentLinks,
} from '@/shared/api/contract-documents/payment-links';

import { PackageInvoicePaymentLink } from './PackageInvoicePaymentLink';
import { buildPaymentLinkMessage, paymentLinkViewState } from './packageInvoicePaymentLinkState';

jest.mock(
  '@/views/admin/ContractDocuments/packages/platform/hub/workOrders/PackageWorkOrdersHubModal.module.css',
  () => new Proxy({}, { get: (_t, key) => (typeof key === 'string' ? key : '') })
);
jest.mock('@/shared/ui/icons', () => ({ CopyIcon: () => <span aria-hidden /> }));
jest.mock('./packageCustomerDocumentShare', () => ({
  openPackageCustomerMessenger: jest.fn(),
}));

jest.mock('@/shared/api/contract-documents/payment-links', () => ({
  ...jest.requireActual('@/shared/api/contract-documents/payment-links'),
  listPaymentLinks: jest.fn(),
  createPaymentLink: jest.fn(),
  cancelPaymentLink: jest.fn(),
  confirmPaymentLink: jest.fn(),
  dismissPaymentLinkNotification: jest.fn(),
}));

const listMock = listPaymentLinks as jest.Mock;
const createMock = createPaymentLink as jest.Mock;
const confirmMock = confirmPaymentLink as jest.Mock;
const dismissMock = dismissPaymentLinkNotification as jest.Mock;
const cancelMock = cancelPaymentLink as jest.Mock;

function link(patch: Partial<PaymentLinkAdminItem> = {}): PaymentLinkAdminItem {
  return {
    id: 'link-1',
    invoiceId: 'inv-1',
    packageId: 'pkg-1',
    payUrl: 'https://site.example/pay/tok_1',
    status: 'ACTIVE',
    amount: '125000.50',
    purpose: 'Счёт № 12 к договору № 7',
    customerName: 'Иванов Иван',
    executor: {
      title: '',
      kind: null,
      companyName: '',
      inn: '',
      kpp: '',
      ogrn: '',
      ogrnip: '',
      legalAddress: '',
      bankName: '',
      bik: '',
      corrAccount: '',
      settlementAccount: '',
      email: '',
    },
    paymentQrs: [],
    expiresAt: '2027-02-01T00:00:00.000Z',
    notifiedAt: null,
    notifierName: null,
    notifierComment: null,
    paidAt: null,
    paymentId: null,
    confirmedAt: null,
    onlinePaid: false,
    createdAt: '2027-01-02T00:00:00.000Z',
    ...patch,
  };
}

function renderBlock() {
  return render(
    <PackageInvoicePaymentLink
      invoiceId="inv-1"
      invoiceLabel="№ 12 от 2027-01-01"
      customerName="Иванов Иван"
      phone="+7 900 123-45-67"
    />
  );
}

describe('paymentLinkViewState / buildPaymentLinkMessage', () => {
  it('состояние по статусу ссылки', () => {
    expect(paymentLinkViewState(null)).toEqual({ kind: 'none' });
    expect(paymentLinkViewState(link())).toMatchObject({ kind: 'active' });
    expect(paymentLinkViewState(link({ status: 'NOTIFIED' }))).toMatchObject({ kind: 'notified' });
    expect(paymentLinkViewState(link({ status: 'PAID' }))).toMatchObject({
      kind: 'paid',
      needsJournal: true,
    });
    expect(paymentLinkViewState(link({ status: 'PAID', paymentId: 'pay-1' }))).toMatchObject({
      kind: 'paid',
      needsJournal: false,
    });
    expect(paymentLinkViewState(link({ status: 'PAID', packageId: null }))).toMatchObject({
      needsJournal: false,
    });
    expect(paymentLinkViewState(link({ status: 'CANCELLED' }))).toMatchObject({ kind: 'closed' });
  });

  it('текст для заказчика: сумма, основание, ссылка', () => {
    const message = buildPaymentLinkMessage(link(), 'Иванов Иван');
    expect(message).toContain('Заказчик: Иванов Иван');
    expect(message).toContain('Счёт № 12 к договору № 7');
    expect(message).toMatch(/125[\s\u00A0\u202F]000,50[\s\u00A0\u202F]₽/);
    expect(message).toContain('https://site.example/pay/tok_1');
  });
});

describe('PackageInvoicePaymentLink', () => {
  beforeEach(() => {
    jest.clearAllMocks();
  });

  it('ссылок нет — кнопка создания создаёт ссылку по счёту', async () => {
    listMock.mockResolvedValue([]);
    createMock.mockResolvedValue(link());
    renderBlock();
    fireEvent.click(await screen.findByRole('button', { name: 'Создать ссылку на оплату' }));
    await waitFor(() => expect(createMock).toHaveBeenCalledWith({ invoiceId: 'inv-1' }));
    expect(await screen.findByDisplayValue('https://site.example/pay/tok_1')).toBeInTheDocument();
  });

  it('активная ссылка — адрес, копирование текста и отзыв', async () => {
    listMock.mockResolvedValue([link()]);
    cancelMock.mockResolvedValue(link({ status: 'CANCELLED' }));
    const writeText = jest.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, 'clipboard', { configurable: true, value: { writeText } });
    renderBlock();
    expect(await screen.findByRole('status', { name: 'Статус ссылки' })).toHaveTextContent(
      'Ссылка активна'
    );
    fireEvent.click(screen.getByRole('button', { name: 'Копировать текст' }));
    await waitFor(() =>
      expect(writeText).toHaveBeenCalledWith(
        expect.stringContaining('https://site.example/pay/tok_1')
      )
    );
    fireEvent.click(screen.getByRole('button', { name: 'Отозвать ссылку' }));
    await waitFor(() => expect(cancelMock).toHaveBeenCalledWith('link-1'));
    expect(await screen.findByText('Ссылка отозвана.')).toBeInTheDocument();
  });

  it('заказчик сообщил об оплате — провести с формой оплаты или снять отметку', async () => {
    listMock.mockResolvedValue([
      link({
        status: 'NOTIFIED',
        notifiedAt: '2027-01-03T10:00:00.000Z',
        notifierName: 'Иванов Иван',
        notifierComment: 'Переводом',
      }),
    ]);
    confirmMock.mockResolvedValue(link({ status: 'PAID', paymentId: 'pay-1' }));
    renderBlock();
    const group = await screen.findByRole('group', { name: 'Провести оплату' });
    expect(group).toBeInTheDocument();
    // Кто и как оплатил — в подсказке над кнопками
    expect(screen.getByText(/Иванов Иван: Переводом/)).toBeInTheDocument();
    fireEvent.change(screen.getByLabelText('Форма оплаты'), { target: { value: 'QR' } });
    fireEvent.click(screen.getByRole('button', { name: 'Провести оплату' }));
    await waitFor(() => expect(confirmMock).toHaveBeenCalledWith('link-1', { paymentForm: 'QR' }));
    expect(await screen.findByText('Запись в журнале оплат договора создана.')).toBeInTheDocument();
    expect(dismissMock).not.toHaveBeenCalled();
  });

  it('оплачена онлайн без записи в журнале — можно провести оплату', async () => {
    listMock.mockResolvedValue([
      link({ status: 'PAID', onlinePaid: true, paidAt: '2027-01-03T10:00:00.000Z' }),
    ]);
    renderBlock();
    expect(await screen.findByRole('group', { name: 'Провести оплату' })).toBeInTheDocument();
    expect(screen.getByRole('status', { name: 'Статус ссылки' })).toHaveTextContent('Оплачена');
  });

  it('ошибка загрузки показывается в блоке', async () => {
    listMock.mockRejectedValue(new Error('Нет доступа'));
    renderBlock();
    expect(await screen.findByText('Нет доступа')).toBeInTheDocument();
  });
});
