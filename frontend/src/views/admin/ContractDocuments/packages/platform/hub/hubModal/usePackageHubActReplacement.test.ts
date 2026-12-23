/**
 * Замена ошибочно прикреплённого акта в хабе договора (см. usePackageHubActReplacement):
 * подтверждения супер-админа и модалка замены. API заменено заглушками.
 */
import { act, renderHook } from '@testing-library/react';

import type {
  ContractActKind,
  ContractActReplacementGrants,
  ContractDocumentPackage,
} from '@/shared/api/admin-contract-document-packages';

import { usePackageHubActReplacement } from './usePackageHubActReplacement';

jest.mock('@/shared/api/admin-contract-document-packages', () => ({
  unlockContractDocumentPackageActReplacement: jest.fn(),
  lockContractDocumentPackageActReplacement: jest.fn(),
  replaceContractDocumentPackageAct: jest.fn(),
}));

// Модуль уже заменён заглушками: берём из него типизированные mock-функции.
const api = jest.requireMock('@/shared/api/admin-contract-document-packages') as {
  unlockContractDocumentPackageActReplacement: jest.Mock;
  lockContractDocumentPackageActReplacement: jest.Mock;
  replaceContractDocumentPackageAct: jest.Mock;
};

const PACKAGE_ID = 'pkg-wrong-act';
const GRANT = { grantedById: 'admin-1', grantedAt: '2026-12-22T10:00:00.000Z' };

function packageWithGrants(grants: unknown): ContractDocumentPackage {
  return {
    id: PACKAGE_ID,
    kind: 'REPAIR',
    title: null,
    formData: {},
    createdById: null,
    createdAt: '2026-11-01T10:00:00.000Z',
    updatedAt: '2026-12-22T10:00:00.000Z',
    actReplacementGrants: grants as ContractActReplacementGrants,
  };
}

function mount(options: { isOpen?: boolean; onUpdated?: () => void } = {}) {
  const setGrants = jest.fn();
  const reloadFromServer = jest.fn().mockResolvedValue(undefined);
  const onUpdated = options.onUpdated ?? jest.fn();
  const onError = jest.fn();
  const { result, rerender } = renderHook(
    ({ isOpen }: { isOpen: boolean }) =>
      usePackageHubActReplacement({
        packageId: PACKAGE_ID,
        packageKind: 'REPAIR',
        isOpen,
        setGrants,
        actDateInput: (actKind: ContractActKind) =>
          actKind === 'workStart' ? '2026-11-10' : '2026-12-01',
        reloadFromServer,
        onUpdated,
        onError,
      }),
    { initialProps: { isOpen: options.isOpen ?? true } }
  );
  return { result, rerender, setGrants, reloadFromServer, onUpdated, onError };
}

type Mounted = ReturnType<typeof mount>;

/** Открыть модалку замены акта и заполнить дату и файл. */
async function fillReplaceModal(harness: Mounted, actKind: ContractActKind, file: File | null) {
  await act(async () => {
    harness.result.current.openReplaceModal(actKind);
  });
  await act(async () => {
    harness.result.current.setReplaceDate('2026-11-12');
    harness.result.current.setReplaceFile(file);
  });
}

beforeEach(() => {
  jest.clearAllMocks();
  // jsdom без URL.createObjectURL — предпросмотр файла строится через него.
  Object.defineProperty(URL, 'createObjectURL', {
    configurable: true,
    value: jest.fn(() => 'blob:preview'),
  });
  Object.defineProperty(URL, 'revokeObjectURL', { configurable: true, value: jest.fn() });
});

describe('usePackageHubActReplacement — модалка замены акта', () => {
  it('открывается с датой заменяемого акта и без ошибки', async () => {
    const harness = mount();
    await act(async () => {
      harness.result.current.openReplaceModal('contractClose');
    });

    expect(harness.result.current.replaceAct).toBe('contractClose');
    expect(harness.result.current.replaceDate).toBe('2026-12-01');
    expect(harness.result.current.replaceFile).toBeNull();
    expect(harness.result.current.replaceError).toBeNull();
  });

  it('без даты акт не заменяет — подсказка в окне', async () => {
    const harness = mount();
    await fillReplaceModal(
      harness,
      'workStart',
      new File(['photo'], 'right.jpg', { type: 'image/jpeg' })
    );
    await act(async () => {
      harness.result.current.setReplaceDate('  ');
    });

    await act(async () => {
      await harness.result.current.confirmReplace();
    });

    expect(harness.result.current.replaceError).toBe('Укажите дату по акту.');
    expect(api.replaceContractDocumentPackageAct).not.toHaveBeenCalled();
  });

  it('без файла акт не заменяет — подсказка в окне', async () => {
    const harness = mount();
    await fillReplaceModal(harness, 'workStart', null);

    await act(async () => {
      await harness.result.current.confirmReplace();
    });

    expect(harness.result.current.replaceError).toBe('Прикрепите фотографию верного акта.');
    expect(api.replaceContractDocumentPackageAct).not.toHaveBeenCalled();
  });

  it('отправляет вид акта, дату и файл одним запросом, затем перезагружает хаб с сервера', async () => {
    const harness = mount();
    const file = new File(['photo'], 'right.jpg', { type: 'image/jpeg' });
    api.replaceContractDocumentPackageAct.mockResolvedValue(packageWithGrants(null));
    await fillReplaceModal(harness, 'workStart', file);

    await act(async () => {
      await harness.result.current.confirmReplace();
    });

    expect(api.replaceContractDocumentPackageAct).toHaveBeenCalledWith(PACKAGE_ID, 'workStart', {
      signedAt: '2026-11-12',
      file,
    });
    // Окно закрыто, редактор и хаб перечитали договор.
    expect(harness.result.current.replaceAct).toBeNull();
    expect(harness.onUpdated).toHaveBeenCalledTimes(1);
    expect(harness.reloadFromServer).toHaveBeenCalledTimes(1);
    expect(harness.result.current.replaceBusy).toBe(false);
  });

  it('ошибка сервера остаётся в окне замены, хаб сверяется с сервером', async () => {
    const harness = mount();
    api.replaceContractDocumentPackageAct.mockRejectedValue(
      new Error('Замена акта начала работ для этого договора не открыта.')
    );
    await fillReplaceModal(harness, 'workStart', new File(['photo'], 'right.jpg'));

    await act(async () => {
      await harness.result.current.confirmReplace();
    });

    expect(harness.result.current.replaceAct).toBe('workStart');
    expect(harness.result.current.replaceError).toBe(
      'Замена акта начала работ для этого договора не открыта.'
    );
    expect(harness.onUpdated).not.toHaveBeenCalled();
    expect(harness.reloadFromServer).toHaveBeenCalledTimes(1);
  });

  it('отмена закрывает окно и сбрасывает выбор', async () => {
    const harness = mount();
    await fillReplaceModal(harness, 'workStart', new File(['photo'], 'right.jpg'));

    await act(async () => {
      harness.result.current.closeReplaceModal();
    });

    expect(harness.result.current.replaceAct).toBeNull();
    expect(harness.result.current.replaceDate).toBe('');
    expect(harness.result.current.replaceFile).toBeNull();
  });
});

describe('usePackageHubActReplacement — открыть / закрыть замену (супер-админ)', () => {
  it('открытие отправляет вид акта и записывает разрешения из ответа сервера', async () => {
    const harness = mount();
    api.unlockContractDocumentPackageActReplacement.mockResolvedValue(
      packageWithGrants({ workStart: GRANT })
    );
    await act(async () => {
      harness.result.current.requestUnlock('workStart');
    });
    expect(harness.result.current.unlockConfirmMessage).toBe(
      'Менеджер сможет один раз заменить акта начала работ — указать верную дату и прикрепить фото. После замены разрешение закроется.'
    );

    await act(async () => {
      await harness.result.current.confirmUnlock();
    });

    expect(api.unlockContractDocumentPackageActReplacement).toHaveBeenCalledWith(PACKAGE_ID, [
      'workStart',
    ]);
    expect(harness.setGrants).toHaveBeenCalledWith({ workStart: GRANT });
    expect(harness.result.current.unlockPendingAct).toBeNull();
    expect(harness.onError).not.toHaveBeenCalled();
  });

  it('закрытие отправляет вид акта и записывает остаток разрешений', async () => {
    const harness = mount();
    api.lockContractDocumentPackageActReplacement.mockResolvedValue(packageWithGrants(null));
    await act(async () => {
      harness.result.current.requestLock('contractClose');
    });
    expect(harness.result.current.lockConfirmMessage).toMatch('закроется');

    await act(async () => {
      await harness.result.current.confirmLock();
    });

    expect(api.lockContractDocumentPackageActReplacement).toHaveBeenCalledWith(PACKAGE_ID, [
      'contractClose',
    ]);
    expect(harness.setGrants).toHaveBeenCalledWith({});
    expect(harness.result.current.lockPendingAct).toBeNull();
  });

  it('ошибка сервера при открытии показывается в хабе, разрешения не меняются', async () => {
    const harness = mount();
    api.unlockContractDocumentPackageActReplacement.mockRejectedValue(
      new Error('Акт начала работ подписан по ЭП — замена файла недоступна')
    );
    await act(async () => {
      harness.result.current.requestUnlock('workStart');
    });

    await act(async () => {
      await harness.result.current.confirmUnlock();
    });

    expect(harness.onError).toHaveBeenCalledWith(
      'Акт начала работ подписан по ЭП — замена файла недоступна'
    );
    expect(harness.setGrants).not.toHaveBeenCalled();
    expect(harness.result.current.unlockPendingAct).toBeNull();
  });
});

describe('usePackageHubActReplacement — закрытие хаба', () => {
  it('сбрасывает неподтверждённое открытие замены и окно замены', async () => {
    const harness = mount();
    await fillReplaceModal(harness, 'workStart', new File(['photo'], 'right.jpg'));
    await act(async () => {
      harness.result.current.requestUnlock('contractClose');
    });

    harness.rerender({ isOpen: false });

    expect(harness.result.current.replaceAct).toBeNull();
    expect(harness.result.current.replaceFile).toBeNull();
    expect(harness.result.current.unlockPendingAct).toBeNull();
  });
});
