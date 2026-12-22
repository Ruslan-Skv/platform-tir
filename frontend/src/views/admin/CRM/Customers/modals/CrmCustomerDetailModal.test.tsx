/**
 * Окна из шапки карточки клиента (история, анкета, объединение) открываются и закрываются
 * пропом isOpen, а не монтированием/размонтированием: смонтированная уже открытой модалка
 * появляется без анимации, а снятая с монтирования при закрытии не успевает проиграть
 * анимацию исчезновения. Сами окна заменены заглушками, показывающими свой проп isOpen.
 */
import { fireEvent, render, screen, waitFor } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { CrmCustomerDetail } from '@/shared/api/admin-crm';

import { CrmCustomerDetailModal } from './CrmCustomerDetailModal';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

/** Заглушка окна: в документе всё время, пока оно смонтировано; isOpen — атрибутом data-open. */
function mockNestedModal(testId: string) {
  return ({ isOpen, onClose }: { isOpen: boolean; onClose: () => void }) => (
    <div data-testid={testId} data-open={isOpen ? 'true' : 'false'}>
      <button type="button" data-testid={`${testId}-close`} onClick={onClose} />
    </div>
  );
}

jest.mock('./AddCrmCustomerModal.module.css', mockCssProxy);
jest.mock('./CrmCustomerDetailModal.module.css', mockCssProxy);
jest.mock('@/shared/ui/ConfirmModal/ConfirmModal.module.css', mockCssProxy);

jest.mock('./CrmCustomerHistoryModal', () => ({
  CrmCustomerHistoryModal: mockNestedModal('history-modal'),
}));
jest.mock('./CrmCustomerManagerQuestionnaire1Modal', () => ({
  CrmCustomerManagerQuestionnaire1Modal: mockNestedModal('questionnaire-modal'),
}));
jest.mock('./CrmCustomerMergeModal', () => ({
  CrmCustomerMergeModal: mockNestedModal('merge-modal'),
}));

// Общая модалка (Headless UI Dialog) здесь не нужна: заголовок с кнопками-иконками и содержимое.
jest.mock('@/shared/ui/Modal', () => ({
  Modal: ({
    isOpen,
    title,
    children,
  }: {
    isOpen: boolean;
    title?: ReactNode;
    children: ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog">
        <h2>{title}</h2>
        {children}
      </div>
    ) : null,
}));

jest.mock('@/shared/ui/BadgeTooltip', () => ({
  BadgeTooltip: ({ children }: { children: ReactNode }) => <>{children}</>,
}));

// Форма редактирования в этих тестах не нужна: окно открыто только на просмотр
jest.mock('../shared/CrmCustomerFormFields', () => ({
  CrmCustomerFormFields: () => null,
}));

jest.mock('next/link', () => {
  function MockLink({
    href,
    className,
    onClick,
    children,
  }: {
    href: string;
    className?: string;
    onClick?: () => void;
    children?: ReactNode;
  }) {
    return (
      <a
        href={href}
        className={className}
        onClick={(e) => {
          e.preventDefault();
          onClick?.();
        }}
      >
        {children}
      </a>
    );
  }
  return MockLink;
});

jest.mock('@/shared/api/admin-crm', () => ({
  getCrmCustomer: jest.fn(),
  getCrmCustomerLinksCount: jest.fn(),
  trashCrmCustomer: jest.fn(),
  updateCrmCustomer: jest.fn(),
}));

let mockUser: { role: string } | null = null;

jest.mock('@/features/auth/context/AuthContext', () => ({
  useAuth: () => ({ user: mockUser }),
}));

jest.mock('@/features/admin/contexts/AdminSectionPermissionContext', () => ({
  useAdminSectionCanEdit: () => ({ canEdit: true }),
}));

// Модуль уже заменён заглушками: берём из него типизированные mock-функции.
const mockApi = jest.requireMock('@/shared/api/admin-crm') as {
  getCrmCustomer: jest.Mock;
  getCrmCustomerLinksCount: jest.Mock;
  trashCrmCustomer: jest.Mock;
  updateCrmCustomer: jest.Mock;
};

const CARD: CrmCustomerDetail = {
  id: 'cst_1',
  email: null,
  firstName: 'Дмитрий',
  lastName: 'Астапов',
  phone: '8(911)-060-11-57',
  phones: ['8(911)-060-11-57'],
  company: null,
  entityType: 'PERSON',
  extendedProfile: {
    lastName: 'Астапов',
    firstName: 'Дмитрий',
    patronymic: 'Игоревич',
  },
  createdAt: '2026-09-25T13:55:00.000Z',
  updatedAt: '2026-09-30T10:49:00.000Z',
  contracts: [],
  measurements: [],
};

function renderModal() {
  const onClose = jest.fn();
  const view = render(<CrmCustomerDetailModal customerId={CARD.id} isOpen onClose={onClose} />);
  return { ...view, onClose };
}

/** Открывает карточку и ждёт загрузки: кнопки-иконки в шапке появляются только у загруженной карточки. */
async function openLoadedCard() {
  const view = renderModal();
  await screen.findByRole('button', { name: 'История карточки клиента' });
  return view;
}

/** Кнопка-иконка открывает окно сменой isOpen уже смонтированного окна — и так же закрывает. */
function expectToggledByIsOpen(testId: string, triggerName: string) {
  const modal = screen.getByTestId(testId);
  expect(modal).toHaveAttribute('data-open', 'false');

  fireEvent.click(screen.getByRole('button', { name: triggerName }));
  expect(modal).toHaveAttribute('data-open', 'true');

  fireEvent.click(screen.getByTestId(`${testId}-close`));
  // Тот же узел, а не новый: окно не снималось с монтирования
  expect(screen.getByTestId(testId)).toBe(modal);
  expect(modal).toHaveAttribute('data-open', 'false');
}

beforeEach(() => {
  mockUser = { role: 'SUPER_ADMIN' };
  mockApi.getCrmCustomer.mockReset().mockResolvedValue(CARD);
});

describe('CrmCustomerDetailModal — окна из шапки карточки', () => {
  it.each([
    ['history-modal', 'История карточки клиента'],
    ['questionnaire-modal', 'Анкета (опросник)'],
    ['merge-modal', 'Объединить с другой карточкой'],
  ])(
    '%s: открывается и закрывается пропом isOpen, не снимаясь с монтирования',
    async (testId, name) => {
      await openLoadedCard();

      expectToggledByIsOpen(testId, name);
    }
  );

  it('пока карточка не загружена, окон в документе нет', () => {
    mockApi.getCrmCustomer.mockReturnValue(new Promise(() => {}));
    renderModal();

    expect(screen.queryByTestId('history-modal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('questionnaire-modal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('merge-modal')).not.toBeInTheDocument();
  });

  it('после загрузки карточки окна смонтированы закрытыми — анимацию появления успевает проиграть общая Modal', async () => {
    await openLoadedCard();

    for (const testId of ['history-modal', 'questionnaire-modal', 'merge-modal']) {
      expect(screen.getByTestId(testId)).toHaveAttribute('data-open', 'false');
    }
  });

  it('не суперадмину объединение недоступно: кнопки нет, окно не открывается', async () => {
    mockUser = { role: 'MANAGER' };
    await openLoadedCard();

    expect(
      screen.queryByRole('button', { name: 'Объединить с другой карточкой' })
    ).not.toBeInTheDocument();
    expect(screen.getByTestId('merge-modal')).toHaveAttribute('data-open', 'false');
  });

  it('при закрытии карточки окна снимаются с монтирования вместе с ней', async () => {
    const { rerender, onClose } = await openLoadedCard();
    expect(screen.getByTestId('history-modal')).toBeInTheDocument();

    rerender(<CrmCustomerDetailModal customerId={null} isOpen={false} onClose={onClose} />);

    await waitFor(() => {
      expect(screen.queryByTestId('history-modal')).not.toBeInTheDocument();
    });
    expect(screen.queryByTestId('questionnaire-modal')).not.toBeInTheDocument();
    expect(screen.queryByTestId('merge-modal')).not.toBeInTheDocument();
  });
});
