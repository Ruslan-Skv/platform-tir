/**
 * История карточки: окно смонтировано всё время, пока открыта карточка (снятая с монтирования
 * при закрытии модалка не успевает проиграть анимацию исчезновения), поэтому историю оно
 * загружает при каждом открытии, а не при монтировании. API заменено заглушкой.
 */
import { fireEvent, render, screen } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { CrmCustomerDetail, CrmCustomerHistoryEntry } from '@/shared/api/admin-crm';

import { CrmCustomerHistoryModal } from './CrmCustomerHistoryModal';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./AddCrmCustomerModal.module.css', mockCssProxy);
jest.mock('./CrmCustomerHistoryModal.module.css', mockCssProxy);

// Общая модалка (Headless UI Dialog) здесь не нужна: показывается только открытое окно,
// у него есть кнопка закрытия.
jest.mock('@/shared/ui/Modal', () => ({
  Modal: ({
    isOpen,
    title,
    onClose,
    children,
  }: {
    isOpen: boolean;
    title?: ReactNode;
    onClose: () => void;
    children: ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog" aria-label={typeof title === 'string' ? title : undefined}>
        <button type="button" aria-label="Закрыть модальное окно" onClick={onClose} />
        {children}
      </div>
    ) : null,
}));

jest.mock('@/shared/api/admin-crm', () => ({
  getCrmCustomerHistory: jest.fn(),
}));

// Модуль уже заменён заглушками: берём из него типизированные mock-функции.
const mockApi = jest.requireMock('@/shared/api/admin-crm') as {
  getCrmCustomerHistory: jest.Mock;
};

const ACTOR = {
  id: 'usr_1',
  email: 'manager@example.ru',
  firstName: 'Анна',
  lastName: 'Иванова',
  role: 'MANAGER',
};

function entry(id: string, snapshot: Record<string, unknown>): CrmCustomerHistoryEntry {
  return {
    id,
    action: 'UPDATE',
    changedAt: '2026-09-30T10:49:00.000Z',
    changedBy: ACTOR,
    changedFields: ['notes'],
    snapshot,
  };
}

const CARD: CrmCustomerDetail = {
  id: 'cst_1',
  email: null,
  firstName: 'Дмитрий',
  lastName: 'Астапов',
  phone: '8(911)-060-11-57',
  phones: ['8(911)-060-11-57'],
  company: null,
  entityType: 'PERSON',
  extendedProfile: { lastName: 'Астапов', firstName: 'Дмитрий' },
  createdAt: '2026-09-25T13:55:00.000Z',
  updatedAt: '2026-09-30T10:49:00.000Z',
  contracts: [],
  measurements: [],
};

function modal(isOpen: boolean, onClose: () => void) {
  return (
    <CrmCustomerHistoryModal
      isOpen={isOpen}
      customerId={CARD.id}
      customer={CARD}
      onClose={onClose}
    />
  );
}

function setup(history: CrmCustomerHistoryEntry[]) {
  mockApi.getCrmCustomerHistory.mockReset().mockResolvedValue(history);
  const onClose = jest.fn();
  const { rerender } = render(modal(false, onClose));
  return {
    onClose,
    open: () => rerender(modal(true, onClose)),
    close: () => rerender(modal(false, onClose)),
  };
}

describe('CrmCustomerHistoryModal', () => {
  it('закрытое окно не загружает историю — загружает, когда открывается', async () => {
    const { open } = setup([entry('h_1', { notes: 'Перезвонить' })]);
    expect(mockApi.getCrmCustomerHistory).not.toHaveBeenCalled();

    open();

    expect(await screen.findByRole('button', { name: /Заметки/ })).toBeInTheDocument();
    expect(mockApi.getCrmCustomerHistory).toHaveBeenCalledTimes(1);
    expect(mockApi.getCrmCustomerHistory).toHaveBeenCalledWith(CARD.id);
  });

  it('при повторном открытии загружает историю заново, а раскрытую запись сворачивает', async () => {
    const { open, close } = setup([entry('h_1', { notes: 'Перезвонить' })]);
    open();
    fireEvent.click(await screen.findByRole('button', { expanded: false }));
    expect(screen.getByRole('button', { name: /Заметки/ })).toHaveAttribute(
      'aria-expanded',
      'true'
    );

    close();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    open();

    expect(await screen.findByRole('dialog')).toBeInTheDocument();
    await screen.findByRole('button', { name: /Заметки/ });
    expect(mockApi.getCrmCustomerHistory).toHaveBeenCalledTimes(2);
    expect(screen.getByRole('button', { name: /Заметки/ })).toHaveAttribute(
      'aria-expanded',
      'false'
    );
  });

  it('кнопка закрытия вызывает onClose', async () => {
    const { open, onClose } = setup([]);
    open();

    fireEvent.click(await screen.findByRole('button', { name: 'Закрыть модальное окно' }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });
});
