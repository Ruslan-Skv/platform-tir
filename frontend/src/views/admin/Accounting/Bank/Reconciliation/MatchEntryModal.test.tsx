/** Модалка сопоставления: кандидаты того же способа и других способов, контрагент, фиксация. */
import { fireEvent, render, screen } from '@testing-library/react';

import type { ReactNode } from 'react';

import type {
  ReconciliationEntry,
  ReconciliationMovement,
} from '@/shared/api/accounting/admin-bank-reconciliation';

import { MatchEntryModal } from './MatchEntryModal';

// Стили-модули в jest не транслируются: достаточно имён классов
// (служебные ключи interop вроде __esModule не подменяем).
jest.mock(
  './Reconciliation.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);
// Обёртка модалки (headlessui, portal) для проверки содержимого не нужна.
jest.mock('@/shared/ui/Modal', () => ({
  Modal: ({ children, title }: { children: ReactNode; title: string }) => (
    <section>
      <h2>{title}</h2>
      {children}
    </section>
  ),
}));

const ORG_BANK = 'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ "СТРОЙХОЛДИНГ"';
const ORG_DP = 'ООО "Стройхолдинг"';

function movement(
  id: string,
  fields: Partial<ReconciliationMovement> = {}
): ReconciliationMovement {
  return {
    id,
    paymentDate: '2026-11-12',
    amount: '25000.00',
    paymentForm: 'INVOICE',
    executorName: null,
    contractNumber: '62с-72',
    customerName: ORG_DP,
    managerName: 'Менеджерова Анна',
    linkedAmount: '0.00',
    remainder: '25000.00',
    ...fields,
  };
}

/** Оплата «по счёту» — часть поступления 31 608 ₽, отмеченного в банке как терминал. */
const invoicePart = (id: string, amount: string) => movement(id, { amount, remainder: amount });
const terminalPayment = (id: string) =>
  movement(id, {
    paymentForm: 'TERMINAL',
    customerName: 'Иванов Иван Иванович',
    amount: '5000.00',
    remainder: '5000.00',
  });

function entry(fields: Partial<ReconciliationEntry> = {}): ReconciliationEntry {
  return {
    id: 'e1',
    entryDate: '2026-11-12',
    bank: 'SBER',
    entryType: 'TERMINAL_QR',
    amount: '31608.00',
    fee: '0.00',
    refund: '0.00',
    total: '31608.00',
    counterparty: ORG_BANK,
    notes: null,
    links: [],
    coveredAmount: '0.00',
    mismatchAmount: '0.00',
    remainingAmount: '31608.00',
    suggestion: null,
    counterpartyMatchIds: [],
    status: 'unmatched',
    ...fields,
  };
}

function renderModal(params: {
  entry?: ReconciliationEntry;
  candidates?: ReconciliationMovement[];
  otherCandidates?: ReconciliationMovement[];
}) {
  const onLink = jest.fn();
  render(
    <MatchEntryModal
      isOpen
      onClose={jest.fn()}
      entry={params.entry ?? entry()}
      candidates={params.candidates ?? []}
      otherCandidates={params.otherCandidates ?? []}
      busy={false}
      canEdit
      canDelete={false}
      onLink={onLink}
      onUnlink={jest.fn()}
      onUnlinkAll={jest.fn()}
    />
  );
  return { onLink };
}

describe('MatchEntryModal', () => {
  const parts = [invoicePart('m1', '25000.00'), invoicePart('m2', '6608.00')];

  it('показывает оплаты другого способа отдельным списком с названием способа', () => {
    renderModal({ candidates: [terminalPayment('t1')], otherCandidates: parts });

    expect(screen.getByText('Тот же способ, что и зачисление')).toBeInTheDocument();
    expect(screen.getByText('Другие способы оплаты')).toBeInTheDocument();
    expect(screen.getAllByText('По счёту')).toHaveLength(2);
    // Контрагент зачисления виден рядом со способом зачисления.
    expect(screen.getByText(new RegExp(`Контрагент: ${ORG_BANK}`))).toBeInTheDocument();
  });

  it('предлагает оплаты контрагента по умолчанию и объясняет несовпадение способа', () => {
    renderModal({
      entry: entry({
        suggestion: { movements: parts, amount: '31608.00', reason: 'day', crossType: true },
        counterpartyMatchIds: ['m1', 'm2'],
      }),
      otherCandidates: parts,
    });

    expect(screen.getAllByText('контрагент')).toHaveLength(2);
    expect(screen.getByText(/способ зачисления определился неверно/i)).toBeInTheDocument();
    const checkboxes = screen.getAllByRole('checkbox') as HTMLInputElement[];
    expect(checkboxes.map((checkbox) => checkbox.checked)).toEqual([true, true]);
  });

  it('фиксирует сверку с оплатами обоих списков', () => {
    const { onLink } = renderModal({
      entry: entry({
        suggestion: { movements: parts, amount: '31608.00', reason: 'day', crossType: true },
      }),
      candidates: [terminalPayment('t1')],
      otherCandidates: parts,
    });

    fireEvent.click(screen.getAllByRole('checkbox')[0]!);
    fireEvent.click(screen.getByRole('button', { name: 'Зафиксировать сверку' }));

    expect(onLink).toHaveBeenCalledWith('e1', ['m1', 'm2', 't1']);
  });

  it('без кандидатов подсказывает, что оплат не найдено', () => {
    renderModal({});

    expect(screen.getByText(/Непокрытых оплат за период не найдено/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Зафиксировать сверку' })).toBeDisabled();
  });
});
