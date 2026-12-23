/**
 * Окно замены ошибочно прикреплённого акта (см. PackageHubActReplaceModal): дата и файл
 * верного акта, ошибка сервера остаётся в окне. Общая модалка заменена заглушкой.
 */
import { fireEvent, render, screen } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { ContractActKind } from '@/shared/api/admin-contract-document-packages';

import { PackageHubActReplaceModal } from './PackageHubActReplaceModal';
import type { PackageHubState } from './usePackageHub';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('@/views/admin/CRM/Customers/modals/AddCrmCustomerModal.module.css', mockCssProxy);
jest.mock('@/views/admin/ContractDocuments/styles/hub-modals.module.css', mockCssProxy);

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

function mountModal(input: {
  replaceAct: ContractActKind | null;
  packageKind?: PackageHubState['packageKind'];
  replaceDate?: string;
  replaceError?: string | null;
  replaceBusy?: boolean;
  actionsDisabled?: boolean;
  actionsTitle?: string;
}) {
  const actReplacement = {
    replaceAct: input.replaceAct,
    replaceDate: input.replaceDate ?? '',
    setReplaceDate: jest.fn(),
    replaceFile: null,
    setReplaceFile: jest.fn(),
    replaceFileInputRef: { current: null },
    replaceFilePreview: null,
    replaceBusy: input.replaceBusy ?? false,
    replaceError: input.replaceError ?? null,
    confirmReplace: jest.fn(),
    closeReplaceModal: jest.fn(),
    busy: input.replaceBusy ?? false,
  };
  const hub = {
    packageKind: input.packageKind ?? 'REPAIR',
    actReplacement,
  } as unknown as PackageHubState;
  render(
    <PackageHubActReplaceModal
      hub={hub}
      actionsDisabled={input.actionsDisabled}
      actionsTitle={input.actionsTitle}
    />
  );
  return { actReplacement };
}

describe('PackageHubActReplaceModal', () => {
  it('пока акт не выбран — окно закрыто', () => {
    mountModal({ replaceAct: null });

    expect(screen.queryByRole('dialog')).toBeNull();
  });

  it('заголовок называет заменяемый акт, дата подставлена и ограничена сегодняшним днём', () => {
    mountModal({ replaceAct: 'workStart', replaceDate: '2026-11-10' });

    expect(screen.getByRole('dialog', { name: 'Замена акта начала работ' })).toBeInTheDocument();
    const date = screen.getByLabelText('Дата по акту');
    expect(date).toHaveValue('2026-11-10');
    expect(date).toHaveAttribute('type', 'date');
    // Граница — сегодняшний день (акт не может быть подписан в будущем).
    expect(date).toHaveAttribute('max', expect.stringMatching(/^\d{4}-\d{2}-\d{2}$/));
    expect(screen.getByRole('button', { name: 'Заменить акт' })).toBeEnabled();
  });

  it('товарное направление — «Замена акта приёмки-передачи»', () => {
    mountModal({ replaceAct: 'contractClose', packageKind: 'WINDOWS' });

    expect(
      screen.getByRole('dialog', { name: 'Замена акта приёмки-передачи' })
    ).toBeInTheDocument();
  });

  it('клик по «Заменить акт» отправляет форму, «Отмена» закрывает окно', () => {
    const { actReplacement } = mountModal({ replaceAct: 'contractClose' });

    fireEvent.click(screen.getByRole('button', { name: 'Заменить акт' }));
    expect(actReplacement.confirmReplace).toHaveBeenCalledTimes(1);

    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(actReplacement.closeReplaceModal).toHaveBeenCalledTimes(1);
  });

  it('ошибка сервера показывается в окне', () => {
    mountModal({
      replaceAct: 'workStart',
      replaceError: 'Дата акта не может быть в будущем: укажите дату подписания акта',
    });

    expect(screen.getByRole('alert')).toHaveTextContent(
      'Дата акта не может быть в будущем: укажите дату подписания акта'
    );
  });

  it('во время сохранения кнопки недоступны, в тексте — «Сохранение…»', () => {
    const { actReplacement } = mountModal({ replaceAct: 'workStart', replaceBusy: true });

    expect(screen.getByRole('button', { name: 'Сохранение…' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Отмена' })).toBeDisabled();
    // Закрытие окна во время запроса игнорируется.
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть модальное окно' }));
    expect(actReplacement.closeReplaceModal).not.toHaveBeenCalled();
  });

  it('при заблокированных этапах замена недоступна — с пояснением', () => {
    mountModal({
      replaceAct: 'workStart',
      actionsDisabled: true,
      actionsTitle: 'Сначала сохраните изменения на вкладке «Данные»',
    });

    const button = screen.getByRole('button', { name: 'Заменить акт' });
    expect(button).toBeDisabled();
    expect(button).toHaveAttribute('title', 'Сначала сохраните изменения на вкладке «Данные»');
  });
});
