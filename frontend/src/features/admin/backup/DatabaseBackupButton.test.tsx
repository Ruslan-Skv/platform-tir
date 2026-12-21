/**
 * Кнопка «скачать копию базы» в шапке админки: клик запускает дамп, пока он идёт — показывает объём
 * и отменяет по повторному нажатию, после — галочку с именем файла, при сбое — окно с текстом ошибки.
 * Заглушки стилей и общих UI-компонентов — jest не транслирует CSS-модули.
 */
import { act, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  DatabaseBackupCancelledError,
  downloadDatabaseBackup,
} from '@/shared/api/backup/admin-backup';

import { DatabaseBackupButton } from './DatabaseBackupButton';

jest.mock(
  './DatabaseBackupButton.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);
jest.mock('@/shared/ui/Button', () => ({
  Button: ({ children, onClick }: { children: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));
jest.mock('@/shared/ui/Modal', () => ({
  Modal: ({
    isOpen,
    title,
    children,
  }: {
    isOpen: boolean;
    title?: React.ReactNode;
    children: React.ReactNode;
  }) =>
    isOpen ? (
      <div role="dialog">
        {title ? <h2>{title}</h2> : null}
        {children}
      </div>
    ) : null,
}));
jest.mock('@/shared/api/backup/admin-backup', () => ({
  downloadDatabaseBackup: jest.fn(),
  DatabaseBackupCancelledError: class extends Error {},
}));

const downloadMock = downloadDatabaseBackup as jest.Mock;

const IDLE_TITLE = 'Скачать копию базы данных (.sql)';
const FILE_NAME = 'platform_tir_2026-12-21_15-30.sql';

function setup() {
  return render(<DatabaseBackupButton className="iconButton" />);
}

describe('DatabaseBackupButton', () => {
  beforeEach(() => {
    downloadMock.mockReset();
  });

  it('в покое предлагает скачать копию', () => {
    setup();

    expect(screen.getByRole('button', { name: IDLE_TITLE })).toBeInTheDocument();
    expect(downloadMock).not.toHaveBeenCalled();
  });

  it('пока дамп качается — объём и отмена по повторному нажатию', async () => {
    let rejectDownload: (error: Error) => void = () => {};
    downloadMock.mockImplementation(
      () =>
        new Promise<{ fileName: string; sizeBytes: number }>((_resolve, reject) => {
          rejectDownload = reject;
        })
    );
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: IDLE_TITLE }));
    const { onProgress, signal } = downloadMock.mock.calls[0][0];
    // Приход очередного блока дампа — обновление состояния извне, поэтому внутри act
    act(() => {
      onProgress(12 * 1024 * 1024);
    });

    const runningButton = await screen.findByRole('button', {
      name: 'Создаётся копия базы данных (12 МБ). Нажмите, чтобы отменить',
    });
    expect(runningButton).toHaveAttribute('aria-busy', 'true');
    expect(screen.getByText('12 МБ')).toBeInTheDocument();

    await user.click(runningButton);
    expect(signal.aborted).toBe(true);

    // Отмена — не ошибка: окно не появляется, кнопка сразу готова к новому запуску
    rejectDownload(new DatabaseBackupCancelledError());
    await waitFor(() =>
      expect(screen.getByRole('button', { name: IDLE_TITLE })).toBeInTheDocument()
    );
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('после скачивания — галочка с именем файла', async () => {
    downloadMock.mockResolvedValue({ fileName: FILE_NAME, sizeBytes: 1 });
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: IDLE_TITLE }));

    expect(
      await screen.findByRole('button', { name: `Копия скачана: ${FILE_NAME}` })
    ).toBeVisible();
  });

  it('ошибка сервера — окно с текстом ошибки, после закрытия кнопка снова готова', async () => {
    downloadMock.mockRejectedValue(new Error('База сейчас занята другой операцией'));
    const user = userEvent.setup();
    setup();

    await user.click(screen.getByRole('button', { name: IDLE_TITLE }));

    expect(await screen.findByText('База сейчас занята другой операцией')).toBeVisible();
    expect(
      screen.getByRole('button', { name: 'Не удалось скачать копию базы данных' })
    ).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'Закрыть' }));

    await waitFor(() =>
      expect(screen.queryByText('База сейчас занята другой операцией')).not.toBeInTheDocument()
    );
    expect(screen.getByRole('button', { name: IDLE_TITLE })).toBeInTheDocument();
  });
});
