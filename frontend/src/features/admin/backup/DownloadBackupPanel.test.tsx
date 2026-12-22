/**
 * Вкладка «Скачать копию»: куда сохранить (папка или загрузки), ход скачивания, итог и ошибка.
 * Само скачивание — в useDatabaseBackup, здесь — заглушка.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import type { DatabaseBackupTarget } from '@/shared/api/backup/admin-backup';
import { supportsDirectoryPicker } from '@/shared/api/backup/backup-file-target';

import { DownloadBackupPanel } from './DownloadBackupPanel';
import type { DatabaseBackupController, DatabaseBackupStatus } from './useDatabaseBackup';

function mockStyles() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./DatabaseBackupModal.module.css', () => mockStyles());
jest.mock('@/shared/api/backup/backup-file-target', () => ({
  supportsDirectoryPicker: jest.fn().mockReturnValue(true),
}));

const TARGET: DatabaseBackupTarget = {
  directory: { kind: 'directory', name: 'Резервные копии' } as DatabaseBackupTarget['directory'],
};

function createBackup(
  status: DatabaseBackupStatus,
  overrides: Partial<DatabaseBackupController> = {}
): DatabaseBackupController {
  return {
    status,
    receivedBytes: 0,
    savedFileName: '',
    savedSizeBytes: 0,
    savedTo: null,
    savedDirectoryName: null,
    errorMessage: '',
    start: jest.fn().mockResolvedValue(undefined),
    cancel: jest.fn(),
    dismiss: jest.fn(),
    ...overrides,
  };
}

function setup(
  backup: DatabaseBackupController,
  options: {
    target?: DatabaseBackupTarget | null;
    restoreRunning?: boolean;
    onPickTarget?: jest.Mock;
  } = {}
) {
  const props = {
    onPickTarget: options.onPickTarget ?? jest.fn().mockResolvedValue(undefined),
    onClearTarget: jest.fn(),
    onDone: jest.fn(),
  };
  render(
    <DownloadBackupPanel
      backup={backup}
      target={options.target ?? null}
      onPickTarget={props.onPickTarget}
      onClearTarget={props.onClearTarget}
      restoreRunning={options.restoreRunning ?? false}
      onDone={props.onDone}
    />
  );
  return props;
}

beforeEach(() => {
  (supportsDirectoryPicker as jest.Mock).mockReturnValue(true);
});

describe('DownloadBackupPanel', () => {
  it('по умолчанию файл уходит в загрузки; кнопка в окне запускает скачивание', async () => {
    const user = userEvent.setup();
    const backup = createBackup('idle');
    setup(backup);

    expect(screen.getByText('папка загрузок браузера')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Скачать копию (.sql)' }));
    expect(backup.start).toHaveBeenCalledWith(null);
  });

  it('папку можно выбрать; выбранная показана и сбрасывается обратно на загрузки', async () => {
    const user = userEvent.setup();
    const props = setup(createBackup('idle'), { target: TARGET });

    expect(screen.getByText('папка «Резервные копии»')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Выбрать папку' }));
    expect(props.onPickTarget).toHaveBeenCalledTimes(1);
    await user.click(screen.getByRole('button', { name: 'Сохранять в загрузки' }));
    expect(props.onClearTarget).toHaveBeenCalledTimes(1);
  });

  it('браузер не дал выбрать папку — объяснено, куда попадёт файл', async () => {
    const user = userEvent.setup();
    setup(createBackup('idle'), {
      onPickTarget: jest.fn().mockRejectedValue(new DOMException('denied', 'NotAllowedError')),
    });

    await user.click(screen.getByRole('button', { name: 'Выбрать папку' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Браузер не разрешил выбрать папку');
  });

  it('в браузере без выбора папки сказано, что файл сохранится в загрузки', () => {
    (supportsDirectoryPicker as jest.Mock).mockReturnValue(false);
    setup(createBackup('idle'));

    expect(screen.queryByRole('button', { name: 'Выбрать папку' })).not.toBeInTheDocument();
    expect(screen.getByText(/В Chrome и Edge папку можно выбрать/)).toBeInTheDocument();
  });

  it('ход скачивания: сколько получено; можно отменить', () => {
    const backup = createBackup('downloading', { receivedBytes: 12 * 1024 * 1024 });
    setup(backup);

    expect(screen.getByText('Получено 12 МБ')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
    expect(backup.cancel).toHaveBeenCalledTimes(1);
  });

  it('итог: имя, размер и куда сохранено; можно скачать ещё раз или закрыть', async () => {
    const user = userEvent.setup();
    const backup = createBackup('saved', {
      savedFileName: 'platform_tir_2026-12-21_15-30.sql',
      savedSizeBytes: 148 * 1024 * 1024,
      savedTo: 'directory',
      savedDirectoryName: 'Резервные копии',
    });
    const props = setup(backup, { target: TARGET });

    expect(screen.getByText('platform_tir_2026-12-21_15-30.sql')).toBeInTheDocument();
    expect(screen.getByText('148 МБ')).toBeInTheDocument();
    expect(screen.getByText('папка «Резервные копии»')).toBeInTheDocument();
    await user.click(screen.getByRole('button', { name: 'Скачать ещё раз' }));
    expect(backup.start).toHaveBeenCalledWith(TARGET);
    await user.click(screen.getByRole('button', { name: 'Готово' }));
    expect(props.onDone).toHaveBeenCalledTimes(1);
  });

  it('ошибка — текст на месте, повтор запускает скачивание заново', async () => {
    const user = userEvent.setup();
    const backup = createBackup('error', { errorMessage: 'База сейчас занята другой операцией' });
    setup(backup);

    expect(screen.getByRole('alert')).toHaveTextContent('База сейчас занята другой операцией');
    await user.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(backup.start).toHaveBeenCalledWith(null);
  });

  it('пока идёт восстановление базы — копию не создать', () => {
    const backup = createBackup('idle');
    setup(backup, { restoreRunning: true });

    expect(screen.getByRole('button', { name: 'Скачать копию (.sql)' })).toBeDisabled();
    expect(screen.getByRole('status')).toHaveTextContent('Идёт восстановление базы');
  });
});
