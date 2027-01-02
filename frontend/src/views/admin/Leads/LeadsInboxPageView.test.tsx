import { fireEvent, render, screen } from '@testing-library/react';

import type { UnifiedLeadItem } from '@/shared/api/crm/admin-leads';

import { LeadsInboxPageView } from './LeadsInboxPageView';
import type { LeadsInboxPageViewProps } from './LeadsInboxPageView';

jest.mock(
  './LeadsInboxPage.module.css',
  () =>
    new Proxy(
      { page: 'page' },
      { get: (target, key) => (typeof key === 'string' ? key : target.page) }
    )
);
jest.mock('./LeadsInboxRulesInfoTip.module.css', () => ({}));
jest.mock('./LeadsInboxRulesInfoTip', () => ({ LeadsInboxRulesInfoTip: () => null }));
jest.mock(
  '@/shared/ui/Modal/Modal.module.css',
  () => new Proxy({}, { get: (_target, key) => (typeof key === 'string' ? key : '') })
);
jest.mock('@/shared/ui/icons/DeleteIcon.module.css', () => ({}));
jest.mock('@/shared/ui/ConfirmModal/ConfirmModal.module.css', () => ({}));
jest.mock('@/shared/ui/admin/AdminFormMessage/AdminFormMessage.module.css', () => ({}));
jest.mock('@/shared/ui/admin/AdminToolbarIconButton/AdminToolbarIconButton.module.css', () => ({}));
jest.mock('@/shared/ui/admin/AdminHelpInfoIcon/AdminHelpInfoIcon.module.css', () => ({}));
jest.mock(
  '@/shared/ui/admin/AdminToolbarIconButton/AdminToolbarTrashButton.module.css',
  () => ({})
);
jest.mock(
  '@/shared/ui/admin/AdminToolbarIconButton/AdminToolbarArchiveButton.module.css',
  () => ({})
);

const lead = (patch: Partial<UnifiedLeadItem>): UnifiedLeadItem => ({
  id: 'form_measurement:1',
  source: 'form_measurement',
  sourceLabel: 'Запись на замер',
  status: 'new',
  statusEditable: true,
  name: 'Иванов Иван',
  phone: '+7 900 123-45-67',
  email: null,
  preview: 'Адрес: ул. Ленина, 1',
  managerNote: null,
  createdAt: '2026-03-10T08:00:00.000Z',
  updatedAt: '2026-03-10T08:00:00.000Z',
  detailUrl: null,
  payload: {},
  ...patch,
});

function model(
  patch: Partial<LeadsInboxPageViewProps['model']> = {}
): LeadsInboxPageViewProps['model'] {
  return {
    leads: [lead({})],
    loading: false,
    refreshing: false,
    savingId: null,
    canDelete: false,
    page: 1,
    setPage: jest.fn(),
    totalPages: 1,
    total: 1,
    statusStats: {},
    availableSources: [{ id: 'form_measurement', label: 'Запись на замер' }],
    sourceFilter: '',
    setSourceFilter: jest.fn(),
    statusFilter: '',
    setStatusFilter: jest.fn(),
    searchInput: '',
    setSearchInput: jest.fn(),
    applySearch: jest.fn(),
    loadLeads: jest.fn(),
    handleStatusChange: jest.fn(),
    handleNoteSave: jest.fn(),
    errorMessage: null,
    ...patch,
  };
}

describe('LeadsInboxPageView: заявка → замер', () => {
  it('у заявки с телефоном есть кнопка «→ Замер», клик вызывает обработчик', () => {
    const handleConvertToMeasurement = jest.fn();
    render(<LeadsInboxPageView model={model({ handleConvertToMeasurement })} />);
    const button = screen.getByRole('button', { name: '→ Замер' });
    fireEvent.click(button);
    expect(handleConvertToMeasurement).toHaveBeenCalledTimes(1);
    expect(handleConvertToMeasurement.mock.calls[0]?.[0]).toMatchObject({
      id: 'form_measurement:1',
    });
  });

  it('без телефона или для заказа кнопки нет', () => {
    const { rerender } = render(
      <LeadsInboxPageView
        model={model({
          leads: [lead({ phone: null })],
          handleConvertToMeasurement: jest.fn(),
        })}
      />
    );
    expect(screen.queryByRole('button', { name: '→ Замер' })).not.toBeInTheDocument();
    rerender(
      <LeadsInboxPageView
        model={model({
          leads: [lead({ id: 'order:o1', source: 'order', sourceLabel: 'Заказ из каталога' })],
          handleConvertToMeasurement: jest.fn(),
        })}
      />
    );
    expect(screen.queryByRole('button', { name: '→ Замер' })).not.toBeInTheDocument();
  });

  it('после создания замера — ссылки на замер и заказчиков, кнопка блокируется', () => {
    render(
      <LeadsInboxPageView
        model={model({
          handleConvertToMeasurement: jest.fn(),
          converted: {
            leadId: 'form_measurement:1',
            measurementId: 'meas-1',
            customerId: 'cust-1',
            customerCreated: true,
          },
        })}
      />
    );
    expect(screen.getByRole('status')).toHaveTextContent(
      'Замер создан, карточка клиента заведена.'
    );
    expect(screen.getByRole('link', { name: 'Открыть замер →' })).toHaveAttribute(
      'href',
      '/admin/measurements/meas-1'
    );
    expect(screen.getByRole('link', { name: 'Клиент в «Заказчиках» →' })).toHaveAttribute(
      'href',
      '/admin/customers'
    );
    expect(screen.getByRole('button', { name: '→ Замер' })).toBeDisabled();
  });
});
