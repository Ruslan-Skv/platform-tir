/**
 * Окно объединения карточек-дублей: поиск второй карточки (стартовый запрос — телефон
 * цифрами), выбор главной и подтверждение. API заменено заглушками.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { CrmCustomerDetail } from '@/shared/api/admin-crm';

import { CrmCustomerMergeModal } from './CrmCustomerMergeModal';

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
jest.mock('./CrmCustomerMergeModal.module.css', mockCssProxy);
jest.mock('./CrmCustomerSearchPanel.module.css', mockCssProxy);
jest.mock('@/shared/ui/ConfirmModal/ConfirmModal.module.css', mockCssProxy);

// Общая модалка (Headless UI Dialog) здесь не нужна: проверяем содержимое окна объединения.
jest.mock('@/shared/ui/Modal', () => ({
  Modal: ({ isOpen, children }: { isOpen: boolean; children: ReactNode }) =>
    isOpen ? <div role="dialog">{children}</div> : null,
}));

jest.mock('@/shared/api/admin-crm', () => ({
  getClientDirectory: jest.fn(),
  getCrmCustomer: jest.fn(),
  mergeCrmCustomer: jest.fn(),
}));

// Модуль уже заменён заглушками: берём из него типизированные mock-функции.
const mockApi = jest.requireMock('@/shared/api/admin-crm') as {
  getClientDirectory: jest.Mock;
  getCrmCustomer: jest.Mock;
  mergeCrmCustomer: jest.Mock;
};

const PHONE = '8(911)-060-11-57';

function card(id: string, over: Partial<CrmCustomerDetail>): CrmCustomerDetail {
  return {
    id,
    email: null,
    firstName: 'Дмитрий',
    lastName: 'Астапов',
    phone: PHONE,
    phones: [PHONE],
    company: null,
    entityType: 'PERSON',
    extendedProfile: {
      lastName: 'Астапов',
      firstName: 'Дмитрий',
      patronymic: 'Игоревич',
      address: 'г. Мурманск, Баумана, д. 10, кв. 19',
      objectAddresses: ['Мурманск ул.Баумана 10-19'],
    },
    createdAt: '2026-09-25T13:55:00.000Z',
    updatedAt: '2026-09-30T10:49:00.000Z',
    contracts: [],
    measurements: [],
    ...over,
  };
}

const MAIN = card('cst_main', {
  contracts: [
    {
      id: 'pkg_1',
      contractNumber: '3741р-1',
      contractDate: '2026-10-23',
      totalAmount: 107979,
      paidAmount: 76000,
      remainingAmount: 31979,
      documentPackageId: 'pkg_1',
    },
  ],
});

const DUP = card('cst_dup', {
  createdAt: '2026-10-13T10:18:00.000Z',
  extendedProfile: {
    lastName: 'Астапов',
    firstName: 'Дмитрий',
    address: 'г. Мурманск, Бабикова, д. 12, кв. 56',
    objectAddresses: ['г.Мурманск Бабикова 12 кв 56'],
  },
  measurements: [
    {
      id: 'm_1',
      receptionDate: '2026-12-03',
      status: 'CONVERTED',
      customerName: 'Астапов Дмитрий',
    },
  ],
});

function directoryRow(id: string, displayName: string, over: Record<string, unknown> = {}) {
  return {
    rowSource: 'customer',
    id,
    displayName,
    email: null,
    phone: PHONE,
    entityType: 'PERSON',
    status: null,
    stage: null,
    createdAt: null,
    manager: null,
    contractCount: null,
    totalAmount: null,
    lastContractDate: null,
    lastContractNumber: null,
    lastMeasurementDate: null,
    ...over,
  };
}

function setup() {
  mockApi.getClientDirectory.mockReset().mockResolvedValue({
    data: [
      directoryRow('cst_main', 'Астапов Дмитрий Игоревич'),
      directoryRow('cst_dup', 'Астапов Дмитрий', { objectAddress: 'г.Мурманск Бабикова 12 кв 56' }),
      directoryRow('cst_dup', 'Астапов Дмитрий', { objectAddress: 'Второй адрес той же карточки' }),
      directoryRow('pkg_only', 'Только договор', { rowSource: 'contract_only' }),
      directoryRow('cst_other', 'Иванов Иван'),
    ],
    total: 5,
    page: 1,
    limit: 30,
    totalPages: 1,
  });
  mockApi.getCrmCustomer.mockReset().mockResolvedValue(DUP);
  mockApi.mergeCrmCustomer.mockReset().mockResolvedValue({
    sourceId: 'cst_dup',
    targetId: 'cst_main',
    moved: {
      documentPackages: 0,
      measurements: 1,
      estimatePresets: 0,
      invoices: 0,
      deals: 0,
      interactions: 0,
      tasks: 0,
    },
    added: { phones: [], objectAddresses: ['г.Мурманск Бабикова 12 кв 56'], email: false },
  });
}

beforeEach(setup);

/**
 * Дождаться отложенных обновлений внутри act: дебаунс поиска (380 мс) и «хвосты»
 * промисов иначе срабатывают вне обёртки — React ругается в консоль.
 */
async function settle() {
  await act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 450));
  });
}

async function renderModal(onMerged = jest.fn()) {
  render(<CrmCustomerMergeModal isOpen customer={MAIN} onClose={jest.fn()} onMerged={onMerged} />);
  await settle();
  return onMerged;
}

/** Клик по строке-дублю в результатах поиска (обработчик — на кнопке внутри строки). */
async function pickDuplicate() {
  await act(async () => {
    const option = screen.getByRole('option', { name: /Астапов Дмитрий/ });
    fireEvent.click(within(option).getByRole('button'));
  });
  await settle();
}

async function clickMerge() {
  await act(async () => {
    fireEvent.click(screen.getByRole('button', { name: 'Объединить карточки' }));
  });
  await settle();
}

describe('CrmCustomerMergeModal', () => {
  it('ищет по телефону цифрами и показывает чужие карточки по одной, без себя', async () => {
    await renderModal();

    expect(mockApi.getClientDirectory).toHaveBeenCalledWith(
      expect.objectContaining({ search: '89110601157' })
    );
    expect(screen.getAllByRole('option')).toHaveLength(2);
    expect(screen.getByRole('option', { name: /Иванов Иван/ })).toBeInTheDocument();
    // Себя, строки «только договор» и повтор строки того же адреса не показываем.
    expect(screen.queryByText('Только договор')).not.toBeInTheDocument();
    expect(screen.queryByText('Астапов Дмитрий Игоревич')).not.toBeInTheDocument();
    expect(screen.getByText(/Объект: г\.Мурманск Бабикова 12 кв 56/)).toBeInTheDocument();
    expect(screen.queryByText(/Второй адрес той же карточки/)).not.toBeInTheDocument();
  });

  it('после выбора карточки главной по умолчанию становится старая', async () => {
    await renderModal();
    await pickDuplicate();

    expect(screen.getByText('Главная: Астапов Дмитрий Игоревич')).toBeInTheDocument();
    expect(screen.getByText('Дубль: Астапов Дмитрий')).toBeInTheDocument();
    expect(screen.getAllByRole('radio')).toHaveLength(2);
    expect(screen.getAllByRole('radio')[0]).toBeChecked();
    // Что добавится в главную из дубля и что с ней будет.
    expect(screen.getByText(/адреса объектов: г\.Мурманск Бабикова 12 кв 56/)).toBeInTheDocument();
    expect(
      screen.getByText(/На главную перейдут все связи дубля: договоров: 0, замеров: 1/)
    ).toBeInTheDocument();
    expect(screen.getByText(/не будет восстанавливаться/)).toBeInTheDocument();
    // Телефон общий — предупреждения нет.
    expect(screen.queryByText(/нет общего телефона/)).not.toBeInTheDocument();
  });

  it('объединяет дубль в главную и отдаёт результат', async () => {
    const onMerged = await renderModal();
    await pickDuplicate();
    await clickMerge();

    expect(mockApi.mergeCrmCustomer).toHaveBeenCalledWith({
      sourceCustomerId: 'cst_dup',
      targetCustomerId: 'cst_main',
    });
    expect(onMerged).toHaveBeenCalledWith(expect.objectContaining({ sourceId: 'cst_dup' }));
  });

  it('можно назначить главной вторую карточку — тогда дублем станет текущая', async () => {
    const onMerged = await renderModal();
    await pickDuplicate();
    await act(async () => {
      // Переключатель «главная» у второй карточки (клик по label = клик по radio).
      fireEvent.click(screen.getAllByRole('radio')[1]);
    });

    expect(screen.getByText('Главная: Астапов Дмитрий')).toBeInTheDocument();
    expect(screen.getByText('Дубль: Астапов Дмитрий Игоревич')).toBeInTheDocument();

    await clickMerge();
    expect(mockApi.mergeCrmCustomer).toHaveBeenCalledWith({
      sourceCustomerId: 'cst_main',
      targetCustomerId: 'cst_dup',
    });
    expect(onMerged).toHaveBeenCalledTimes(1);
  });

  it('предупреждает, если у карточек нет общего телефона', async () => {
    mockApi.getCrmCustomer.mockResolvedValue({
      ...DUP,
      phone: '8(900)-111-22-33',
      phones: ['8(900)-111-22-33'],
    });
    await renderModal();
    await pickDuplicate();

    expect(screen.getByRole('alert')).toHaveTextContent(/нет общего телефона/);
  });

  it('ошибка API показывается в окне, результат не отдаётся', async () => {
    const onMerged = jest.fn();
    mockApi.mergeCrmCustomer.mockRejectedValue(new Error('Основная карточка в корзине'));
    await renderModal(onMerged);
    await pickDuplicate();
    await clickMerge();

    expect(screen.getByText('Основная карточка в корзине')).toBeInTheDocument();
    expect(onMerged).not.toHaveBeenCalled();
  });
});
