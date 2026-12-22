/**
 * Кнопка копии базы в шапке админки: клик открывает окно с двумя вкладками. Скачивание и
 * восстановление идут в самой кнопке — закрытие окна их не прерывает, шапка показывает ход.
 * Заглушки стилей и общих UI-компонентов — jest не транслирует CSS-модули.
 */
import { act, fireEvent, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  DatabaseBackupCancelledError,
  downloadDatabaseBackup,
} from '@/shared/api/backup/admin-backup';
import {
  completeRestoreUpload,
  fetchLastRestoreJob,
  startRestoreUpload,
  streamDatabaseRestore,
  uploadRestoreChunk,
} from '@/shared/api/backup/admin-backup-restore';
import { pickBackupDirectory } from '@/shared/api/backup/backup-file-target';

import { DatabaseBackupButton } from './DatabaseBackupButton';

function mockStyles() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./DatabaseBackupButton.module.css', () => mockStyles());
jest.mock('./DatabaseBackupModal.module.css', () => mockStyles());
jest.mock('@/shared/ui/Modal', () => ({
  Modal: ({
    isOpen,
    onClose,
    title,
    children,
  }: {
    isOpen: boolean;
    onClose: () => void;
    title?: React.ReactNode;
    children: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog">
        <h2>{title}</h2>
        <button type="button" aria-label="Закрыть модальное окно" onClick={onClose}>
          ×
        </button>
        {children}
      </div>
    ) : null,
}));
jest.mock('@/shared/api/backup/admin-backup', () => ({
  downloadDatabaseBackup: jest.fn(),
  DatabaseBackupCancelledError: class extends Error {},
}));
jest.mock('@/shared/api/backup/backup-file-target', () => ({
  supportsDirectoryPicker: jest.fn().mockReturnValue(true),
  pickBackupDirectory: jest.fn(),
}));
jest.mock('@/shared/api/backup/admin-backup-restore', () => ({
  RESTORE_CHUNK_SIZE: 20 * 1024 * 1024,
  MAX_RESTORE_FILE_BYTES: 4 * 1024 ** 3,
  RESTORE_FILE_FORMAT_LABEL: { plain: 'SQL-дамп', gzip: 'gzip', custom: 'custom' },
  DatabaseRestoreError: class extends Error {},
  RestoreRequestError: class extends Error {},
  startRestoreUpload: jest.fn(),
  uploadRestoreChunk: jest.fn(),
  completeRestoreUpload: jest.fn(),
  cancelRestoreUpload: jest.fn(),
  fetchLastRestoreJob: jest.fn(),
  streamDatabaseRestore: jest.fn(),
}));

const downloadMock = downloadDatabaseBackup as jest.Mock;
const pickDirectoryMock = pickBackupDirectory as jest.Mock;

const OPEN_TITLE = 'Скачать копию базы данных или восстановить из файла';
const FILE_NAME = 'platform_tir_2026-12-21_15-30.sql';
const DIRECTORY = { kind: 'directory', name: 'Резервные копии' };
const DUMP = new File(['-- PostgreSQL database dump'], 'копия.sql');
const RESULT = {
  stage: 'done',
  message: 'База восстановлена',
  fileName: 'копия.sql',
  format: 'plain',
  durationMs: 5000,
  migrations: null,
};

type User = ReturnType<typeof userEvent.setup>;

function setup() {
  return render(<DatabaseBackupButton className="iconButton" />);
}

/** Открыть окно копии кликом по кнопке в шапке. */
async function openPanel(user: User, title = OPEN_TITLE) {
  await user.click(screen.getByRole('button', { name: title }));
}

/** Выбрать файл дампа на вкладке восстановления и дождаться его проверки сервером. */
async function uploadDump(user: User) {
  await openPanel(user);
  await user.click(screen.getByRole('tab', { name: 'Восстановить из файла' }));
  fireEvent.change(document.querySelector('input[type="file"]') as HTMLElement, {
    target: { files: [DUMP] },
  });
  expect(await screen.findByText('Файл загружен и проверен')).toBeInTheDocument();
}

/** Подтвердить замену базы без запасной копии. */
async function confirmRestore(user: User) {
  await user.click(screen.getByRole('checkbox', { name: /Я понимаю/ }));
  await user.type(screen.getByRole('textbox'), 'восстановить');
  await user.click(screen.getByRole('checkbox', { name: /скачать текущую копию базы/ }));
  await user.click(screen.getByRole('button', { name: 'Восстановить базу' }));
}

beforeEach(() => {
  downloadMock.mockReset();
  pickDirectoryMock.mockReset();
  (startRestoreUpload as jest.Mock).mockResolvedValue({
    uploadId: 'u1',
    chunkSize: 1024,
    totalChunks: 1,
  });
  (uploadRestoreChunk as jest.Mock).mockResolvedValue([]);
  (completeRestoreUpload as jest.Mock).mockResolvedValue({
    uploadId: 'u1',
    fileName: 'копия.sql',
    sizeBytes: DUMP.size,
    format: 'plain',
    tables: 272,
    hasMigrationsTable: true,
  });
  (streamDatabaseRestore as jest.Mock).mockResolvedValue(RESULT);
  (fetchLastRestoreJob as jest.Mock).mockResolvedValue(null);
});

describe('DatabaseBackupButton: скачивание копии', () => {
  it('в покое кнопка открывает окно копии; скачивание запускается кнопкой в окне', async () => {
    const user = userEvent.setup();
    downloadMock.mockImplementation(() => new Promise(() => undefined));
    setup();

    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await openPanel(user);

    expect(screen.getByRole('tab', { name: 'Скачать копию' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(downloadMock).not.toHaveBeenCalled();

    await user.click(screen.getByRole('button', { name: 'Скачать копию (.sql)' }));

    expect(downloadMock).toHaveBeenCalledTimes(1);
    expect(screen.getByRole('button', { name: /Создаётся копия базы данных/ })).toHaveAttribute(
      'aria-busy',
      'true'
    );
  });

  it('закрытие окна не отменяет скачивание; повторное нажатие показывает ход, отмена — кнопкой в окне', async () => {
    let rejectDownload: (error: Error) => void = () => undefined;
    downloadMock.mockImplementation(
      () =>
        new Promise((_resolve, reject) => {
          rejectDownload = reject;
        })
    );
    const user = userEvent.setup();
    setup();

    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Скачать копию (.sql)' }));
    await user.click(screen.getByRole('button', { name: 'Закрыть модальное окно' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(downloadMock.mock.calls[0][0].signal.aborted).toBe(false);
    const running = screen.getByRole('button', { name: /Создаётся копия базы данных/ });
    expect(running).toHaveAttribute('aria-busy', 'true');

    await user.click(running);
    expect(screen.getByText(/Копия создаётся и сохраняется/)).toBeInTheDocument();
    act(() => {
      downloadMock.mock.calls[0][0].onProgress(12 * 1024 * 1024);
    });
    expect(await screen.findByText('Получено 12 МБ')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Отменить' }));
    expect(downloadMock.mock.calls[0][0].signal.aborted).toBe(true);
    // Отмена — не ошибка: окно снова предлагает скачать
    rejectDownload(new DatabaseBackupCancelledError());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: 'Скачать копию (.sql)' })).toBeInTheDocument()
    );
    expect(screen.queryByRole('alert')).not.toBeInTheDocument();
  });

  it('после скачивания — галочка в шапке и итог в окне; закрытие окна возвращает кнопку в покой', async () => {
    downloadMock.mockResolvedValue({ fileName: FILE_NAME, sizeBytes: 1024, savedTo: 'downloads' });
    const user = userEvent.setup();
    setup();

    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Скачать копию (.sql)' }));

    expect(await screen.findByText('Копия сохранена')).toBeInTheDocument();
    expect(screen.getByText(FILE_NAME)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: `Копия скачана: ${FILE_NAME}` })).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Готово' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(screen.getByRole('button', { name: OPEN_TITLE })).toBeInTheDocument();
  });

  it('ошибка сервера — окно с текстом ошибки, повтор снова запускает скачивание', async () => {
    downloadMock
      .mockRejectedValueOnce(new Error('База сейчас занята другой операцией'))
      .mockResolvedValueOnce({ fileName: FILE_NAME, sizeBytes: 1024, savedTo: 'downloads' });
    const user = userEvent.setup();
    setup();

    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Скачать копию (.sql)' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'База сейчас занята другой операцией'
    );
    expect(
      screen.getByRole('button', { name: 'Копия базы данных: требуется внимание' })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Копия сохранена')).toBeInTheDocument();
  });

  it('выбранная папка используется для копии', async () => {
    pickDirectoryMock.mockResolvedValue(DIRECTORY);
    downloadMock.mockResolvedValue({
      fileName: FILE_NAME,
      sizeBytes: 1024,
      savedTo: 'directory',
      directoryName: 'Резервные копии',
    });
    const user = userEvent.setup();
    setup();

    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Выбрать папку' }));
    expect(await screen.findByText('папка «Резервные копии»')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Скачать копию (.sql)' }));
    expect(downloadMock.mock.calls[0][0]).toMatchObject({ target: { directory: DIRECTORY } });
  });

  it('диалог папки закрыли без выбора — копия идёт в загрузки', async () => {
    pickDirectoryMock.mockResolvedValue(null);
    const user = userEvent.setup();
    setup();

    await openPanel(user);
    await user.click(screen.getByRole('button', { name: 'Выбрать папку' }));

    expect(screen.getByText('папка загрузок браузера')).toBeInTheDocument();
  });
});

describe('DatabaseBackupButton: восстановление из файла', () => {
  it('на второй вкладке выбранный файл уходит на сервер и ждёт подтверждения', async () => {
    const user = userEvent.setup();
    setup();

    await uploadDump(user);

    expect(screen.getByRole('tabpanel')).toHaveTextContent(
      'Все данные сайта будут заменены данными из этой копии'
    );
    expect((startRestoreUpload as jest.Mock).mock.calls[0].slice(0, 2)).toEqual([
      'копия.sql',
      DUMP.size,
    ]);
    expect(uploadRestoreChunk).toHaveBeenCalledTimes(1);
    expect(completeRestoreUpload).toHaveBeenCalledWith('u1', expect.any(AbortSignal));
    expect(streamDatabaseRestore).not.toHaveBeenCalled();
  });

  it('после подтверждения база заменяется; шапка показывает ход и итог', async () => {
    let finish: (result: typeof RESULT) => void = () => undefined;
    (streamDatabaseRestore as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const user = userEvent.setup();
    setup();
    await uploadDump(user);
    await confirmRestore(user);

    expect(await screen.findByText('Идёт восстановление базы')).toBeInTheDocument();
    expect(streamDatabaseRestore).toHaveBeenCalledWith(
      'u1',
      expect.any(Function),
      expect.any(AbortSignal)
    );
    expect(downloadMock).not.toHaveBeenCalled();
    expect(screen.getByRole('button', { name: 'Идёт восстановление базы данных' })).toHaveAttribute(
      'aria-busy',
      'true'
    );

    await act(async () => {
      finish(RESULT);
    });
    expect(await screen.findByText('База восстановлена')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'База восстановлена из копии' })).toBeInTheDocument();
  });

  it('окно закрыли во время восстановления: повторное открытие — на его вкладке, с ходом', async () => {
    let finish: (result: typeof RESULT) => void = () => undefined;
    (streamDatabaseRestore as jest.Mock).mockImplementation(
      () =>
        new Promise((resolve) => {
          finish = resolve;
        })
    );
    const user = userEvent.setup();
    setup();
    await uploadDump(user);
    await confirmRestore(user);
    expect(await screen.findByText('Идёт восстановление базы')).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Закрыть модальное окно' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    await openPanel(user, 'Идёт восстановление базы данных');

    expect(screen.getByRole('tab', { name: 'Восстановить из файла' })).toHaveAttribute(
      'aria-selected',
      'true'
    );
    expect(screen.getByText('Идёт восстановление базы')).toBeInTheDocument();

    await act(async () => {
      finish(RESULT);
    });
  });
});
