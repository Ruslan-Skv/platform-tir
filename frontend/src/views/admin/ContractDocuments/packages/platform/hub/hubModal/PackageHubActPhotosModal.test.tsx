/**
 * «Фото актов»: действия по замене ошибочно прикреплённого акта (см. PackageHubActPhotosModal).
 * Открыть замену может только супер-админ; заменить акт — любой, кому замену открыли.
 * Общая модалка заменена заглушкой.
 */
import { fireEvent, render, screen } from '@testing-library/react';

import type { ReactNode } from 'react';

import type {
  ContractActKind,
  ContractActReplacementGrants,
} from '@/shared/api/admin-contract-document-packages';

import { PackageHubActPhotosModal } from './PackageHubActPhotosModal';
import type { PackageAttachedActPhoto } from './actReplacement';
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

// Показывается только открытое окно: контент — как в реальной модалке, без анимаций Headless UI.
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

const GRANT = { grantedById: 'admin-1', grantedAt: '2026-12-22T10:00:00.000Z' };

function attachedAct(kind: ContractActKind, src: string): PackageAttachedActPhoto {
  return {
    kind,
    title: kind === 'workStart' ? 'Акт начала работ' : 'Акт сдачи-приёмки (закрытие договора)',
    dateLabel: '10.11.2026',
    dateInput: '2026-11-10',
    src,
  };
}

const WORK_START = attachedAct('workStart', '/uploads/acts/work-start.jpg');
const CONTRACT_CLOSE = attachedAct('contractClose', '/uploads/acts/contract-close.jpg');

function mountModal(
  input: {
    isSuperAdmin?: boolean;
    grants?: ContractActReplacementGrants;
    acts?: PackageAttachedActPhoto[];
  } = {},
  modalProps: { actionsDisabled?: boolean; actionsTitle?: string } = {}
) {
  const actReplacement = {
    openReplaceModal: jest.fn(),
    requestUnlock: jest.fn(),
    requestLock: jest.fn(),
    busy: false,
  };
  const hub = {
    actPhotosModalOpen: true,
    setActPhotosModalOpen: jest.fn(),
    packageKind: 'REPAIR',
    attachedActPhotos: input.acts ?? [WORK_START, CONTRACT_CLOSE],
    actReplacementGrants: input.grants ?? {},
    isSuperAdmin: input.isSuperAdmin ?? false,
    actReplacement,
  } as unknown as PackageHubState;
  render(<PackageHubActPhotosModal hub={hub} {...modalProps} />);
  return { actReplacement };
}

const replaceButton = () => screen.getByRole('button', { name: 'Заменить акт начала работ' });

describe('PackageHubActPhotosModal — открыть замену (супер-админ)', () => {
  it('у каждого прикреплённого акта есть «Открыть замену»', () => {
    const { actReplacement } = mountModal({ isSuperAdmin: true });

    const buttons = screen.getAllByRole('button', { name: 'Открыть замену' });
    expect(buttons).toHaveLength(2);
    fireEvent.click(buttons[0]);

    expect(actReplacement.requestUnlock).toHaveBeenCalledWith('workStart');
    // Пока замена не открыта — заменить акт нельзя.
    expect(screen.queryByRole('button', { name: /Заменить акт/ })).toBeNull();
  });

  it('по открытой замене предлагает заменить акт и даёт её закрыть', () => {
    const { actReplacement } = mountModal({ isSuperAdmin: true, grants: { workStart: GRANT } });

    fireEvent.click(replaceButton());
    expect(actReplacement.openReplaceModal).toHaveBeenCalledWith('workStart');

    // Второй акт без разрешения — для него всё ещё «Открыть замену».
    expect(screen.getAllByRole('button', { name: 'Открыть замену' })).toHaveLength(1);
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть замену' }));
    expect(actReplacement.requestLock).toHaveBeenCalledWith('workStart');
    expect(
      screen.getByText('Замена открыта — можно один раз прикрепить верный акт.')
    ).toBeInTheDocument();
  });
});

describe('PackageHubActPhotosModal — менеджер', () => {
  it('без открытой замены — только подсказка, что замену открывает супер-админ', () => {
    mountModal();

    expect(screen.queryByRole('button', { name: 'Открыть замену' })).toBeNull();
    expect(screen.queryByRole('button', { name: /Заменить акт/ })).toBeNull();
    expect(
      screen.getByText(
        'Если акт начала работ прикреплён ошибочно — попросите супер-администратора открыть замену.'
      )
    ).toBeInTheDocument();
  });

  it('по открытой замене может заменить акт, но не закрыть её', () => {
    const { actReplacement } = mountModal({
      grants: { contractClose: GRANT },
    });

    fireEvent.click(screen.getByRole('button', { name: 'Заменить акт сдачи-приёмки' }));
    expect(actReplacement.openReplaceModal).toHaveBeenCalledWith('contractClose');
    expect(screen.queryByRole('button', { name: 'Закрыть замену' })).toBeNull();
    expect(screen.queryByRole('button', { name: 'Открыть замену' })).toBeNull();
  });

  it('при заблокированных этапах замена недоступна — с пояснением', () => {
    mountModal(
      { grants: { workStart: GRANT } },
      { actionsDisabled: true, actionsTitle: 'Сначала сохраните изменения' }
    );

    expect(replaceButton()).toBeDisabled();
    expect(replaceButton()).toHaveAttribute('title', 'Сначала сохраните изменения');
  });
});

describe('PackageHubActPhotosModal — акт, подписанный по ЭП', () => {
  it('нельзя заменить даже по открытой замене: файл принадлежит подписи', () => {
    mountModal({
      isSuperAdmin: true,
      grants: { workStart: GRANT },
      acts: [attachedAct('workStart', '/uploads/signing/act-start.pdf')],
    });

    expect(
      screen.getByText('Акт подписан электронно — открыть PDF с отметкой ЭП')
    ).toBeInTheDocument();
    expect(
      screen.queryByRole('button', { name: /Открыть замену|Заменить акт|Закрыть замену/ })
    ).toBeNull();
  });
});
