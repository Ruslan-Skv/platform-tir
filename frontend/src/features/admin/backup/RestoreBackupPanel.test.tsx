/**
 * Вкладка «Восстановить из файла»: выбор файла, ход загрузки, подтверждение замены,
 * запасная копия, этапы восстановления, итог и сбой. Логика — в useDatabaseRestore, здесь — заглушка.
 */
import { fireEvent, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import { RestoreBackupPanel } from './RestoreBackupPanel';
import {
  type DatabaseRestoreController,
  RESTORE_CONFIRMATION_WORD,
  type RestoreState,
} from './useDatabaseRestore';

function mockStyles() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./DatabaseBackupModal.module.css', () => mockStyles());

const FILE = new File(['x'], 'копия.sql');
const INFO = {
  uploadId: 'u1',
  fileName: 'копия.sql',
  sizeBytes: 100 * 1024 * 1024,
  format: 'plain' as const,
  tables: 272,
  hasMigrationsTable: true,
};
const READY: RestoreState = { step: 'ready', file: FILE, info: INFO, error: null };
const RESULT = {
  stage: 'done',
  message: 'База восстановлена',
  fileName: 'копия.sql',
  format: 'plain',
  durationMs: 130_000,
  migrations: { missingInDatabase: ['a', 'b', 'c'], unknownToApp: [] as string[] },
};
const JOB_DONE = {
  status: 'done',
  startedAt: '2026-12-21T10:00:00.000Z',
  finishedAt: '2026-12-21T10:02:00.000Z',
  actorEmail: 'sa@example.com',
  result: RESULT,
  error: null,
};
const FAILURE = {
  stage: 'failed',
  message: 'Дамп не восстановился во временную базу',
  detail: 'ERROR: syntax error',
  databaseReplaced: false,
};
const SAFETY: RestoreState = {
  step: 'safety',
  file: FILE,
  info: INFO,
  receivedBytes: 12 * 1024 * 1024,
  failure: null,
};
const RESTORING: RestoreState = {
  step: 'restoring',
  file: FILE,
  info: INFO,
  progress: { stage: 'restoring', message: 'Данные из файла загружаются во временную базу' },
  startedAt: Date.now() - 130_000,
  disconnected: false,
};
const DANGER_BUTTON = 'Восстановить базу';

function createRestore(
  state: RestoreState,
  overrides: Partial<DatabaseRestoreController> = {}
): DatabaseRestoreController {
  return {
    state,
    lastJob: null,
    selectFile: jest.fn(),
    cancelUpload: jest.fn(),
    reset: jest.fn(),
    restore: jest.fn().mockResolvedValue(undefined),
    restoreAnyway: jest.fn().mockResolvedValue(undefined),
    cancelSafety: jest.fn(),
    retry: jest.fn().mockResolvedValue(undefined),
    refreshLastJob: jest.fn().mockResolvedValue(null),
    ...overrides,
  };
}

function setup(restore: DatabaseRestoreController, downloadRunning = false) {
  render(<RestoreBackupPanel restore={restore} target={null} downloadRunning={downloadRunning} />);
  return restore;
}

describe('RestoreBackupPanel: выбор файла', () => {
  it('объясняет, что будет с базой, и отдаёт выбранный файл на загрузку', () => {
    const restore = setup(createRestore({ step: 'idle', error: null }, { lastJob: JOB_DONE }));

    expect(screen.getByText(/Заменяет все данные сайта содержимым копии/)).toBeInTheDocument();
    expect(screen.getByText(/SQL-дамп \(\.sql, \.sql\.gz\) или архив pg_dump/)).toBeInTheDocument();
    expect(
      screen.getByText(/Последнее восстановление на сервере: .* — успешно, копия\.sql/)
    ).toBeInTheDocument();

    const file = new File(['-- PostgreSQL database dump'], 'копия.sql');
    fireEvent.change(document.querySelector('input[type="file"]') as HTMLElement, {
      target: { files: [file] },
    });

    expect(restore.selectFile).toHaveBeenCalledWith(file);
  });

  it('файл не подошёл или загрузка сорвалась — причина на месте', () => {
    setup(createRestore({ step: 'idle', error: 'Это не дамп PostgreSQL' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Это не дамп PostgreSQL');
  });

  it('открыв вкладкой, узнаёт у сервера о последнем восстановлении', () => {
    const restore = setup(createRestore({ step: 'idle', error: null }));

    expect(restore.refreshLastJob).toHaveBeenCalledTimes(1);
  });
});

describe('RestoreBackupPanel: загрузка файла', () => {
  it('показывает, сколько скачано и из скольких частей; загрузку можно отменить', () => {
    const file = new File(['x'], 'big.sql.gz');
    Object.defineProperty(file, 'size', { value: 62_000_000 });
    const restore = setup(
      createRestore({
        step: 'uploading',
        file,
        uploadedBytes: 20 * 1024 * 1024,
        totalChunks: 3,
      })
    );

    expect(screen.getByText(/big\.sql\.gz · [\d,]+ МБ/)).toBeInTheDocument();
    expect(screen.getByText(/из [\d,]+ МБ · 34% · часть 2 из 3/)).toBeInTheDocument();
    expect(screen.getByRole('progressbar')).toHaveAttribute('aria-valuenow', '34');

    fireEvent.click(screen.getByRole('button', { name: 'Отменить' }));
    expect(restore.cancelUpload).toHaveBeenCalledTimes(1);
  });
});

describe('RestoreBackupPanel: подтверждение', () => {
  it('сводка файла; кнопка включается только после согласия и введённого слова', async () => {
    const user = userEvent.setup();
    const restore = setup(createRestore(READY));

    expect(screen.getByText('копия.sql')).toBeInTheDocument();
    expect(screen.getByText('SQL-дамп')).toBeInTheDocument();
    expect(screen.getByText('100 МБ')).toBeInTheDocument();
    expect(screen.getByText('272')).toBeInTheDocument();
    const button = screen.getByRole('button', { name: DANGER_BUTTON });
    expect(button).toBeDisabled();

    await user.click(screen.getByRole('checkbox', { name: /Я понимаю/ }));
    expect(button).toBeDisabled();

    await user.type(screen.getByRole('textbox'), 'восстановить');
    expect(button).toBeEnabled();

    await user.click(button);
    expect(restore.restore).toHaveBeenCalledWith({ target: null, safetyCopy: true });
  });

  it('запасную копию перед заменой можно не делать', async () => {
    const user = userEvent.setup();
    const restore = setup(createRestore(READY));

    expect(
      screen.getByRole('checkbox', {
        name: /скачать текущую копию базы \(папка загрузок браузера\)/,
      })
    ).toBeChecked();
    await user.click(screen.getByRole('checkbox', { name: /скачать текущую копию базы/ }));
    await user.click(screen.getByRole('checkbox', { name: /Я понимаю/ }));
    await user.type(screen.getByRole('textbox'), RESTORE_CONFIRMATION_WORD);
    await user.click(screen.getByRole('button', { name: DANGER_BUTTON }));

    expect(restore.restore).toHaveBeenCalledWith({ target: null, safetyCopy: false });
  });

  it('пока качается копия базы — восстановление недоступно', async () => {
    const user = userEvent.setup();
    setup(createRestore(READY), true);
    await user.click(screen.getByRole('checkbox', { name: /Я понимаю/ }));
    await user.type(screen.getByRole('textbox'), RESTORE_CONFIRMATION_WORD);

    expect(screen.getByRole('status')).toHaveTextContent(
      'Сначала дождитесь окончания скачивания копии'
    );
    expect(screen.getByRole('button', { name: DANGER_BUTTON })).toBeDisabled();
  });

  it('сервер отказался запускать — его текст рядом с кнопкой; «Назад» убирает файл', () => {
    const restore = setup(
      createRestore({ ...READY, error: 'Копия базы уже создаётся — дождитесь окончания' })
    );

    expect(screen.getByRole('alert')).toHaveTextContent('Копия базы уже создаётся');
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    expect(restore.reset).toHaveBeenCalledTimes(1);
  });

  it('в копии нет таблицы миграций и число таблиц неизвестно — предупреждение и прочерк', () => {
    setup(createRestore({ ...READY, info: { ...INFO, hasMigrationsTable: false, tables: null } }));

    expect(screen.getByText(/В копии нет служебной таблицы миграций/)).toBeInTheDocument();
    expect(screen.getByText('неизвестно (архив pg_dump)')).toBeInTheDocument();
  });
});

describe('RestoreBackupPanel: запасная копия', () => {
  it('показывает ход; отмена возвращает к подтверждению', () => {
    const restore = setup(createRestore(SAFETY));

    expect(screen.getByText(/Получено 12 МБ · папка загрузок браузера/)).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Отмена' }));
    expect(restore.cancelSafety).toHaveBeenCalledTimes(1);
  });

  it('сохранить не удалось: можно вернуться или восстановить без неё', () => {
    const restore = setup(createRestore({ ...SAFETY, failure: 'Нет доступа к выбранной папке' }));

    expect(screen.getByRole('alert')).toHaveTextContent('Нет доступа к выбранной папке');
    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    expect(restore.cancelSafety).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Всё равно восстановить' }));
    expect(restore.restoreAnyway).toHaveBeenCalledTimes(1);
  });
});

describe('RestoreBackupPanel: ход и итог', () => {
  it('показывает этапы — что пройдено и что идёт, — сообщение сервера и сколько прошло', () => {
    setup(createRestore(RESTORING));

    expect(screen.getByRole('status')).toHaveTextContent(
      'Данные из файла загружаются во временную базу'
    );
    expect(screen.getByText(/Прошло 2 мин/)).toBeInTheDocument();
    const [first, second, third] = screen.getAllByRole('listitem');
    expect(first).toHaveClass('stageDone');
    expect(second).toHaveClass('stageActive');
    expect(third).not.toHaveClass('stageDone');
    expect(third).not.toHaveClass('stageActive');
  });

  it('соединение оборвалось — сказано, что восстановление всё равно дойдёт до конца', () => {
    setup(createRestore({ ...RESTORING, disconnected: true }));

    expect(screen.getByRole('status')).toHaveTextContent('восстановление продолжается');
  });

  it('итог: файл, длительность и что делать дальше', () => {
    setup(createRestore({ step: 'done', result: RESULT }));

    expect(screen.getByText('База восстановлена')).toBeInTheDocument();
    expect(screen.getByText('2 мин 10 с')).toBeInTheDocument();
    expect(screen.getByText(/в ней нет 3 миграции/)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Обновить страницу' })).toBeInTheDocument();
  });

  it('копия новее приложения — подсказка обновиться', () => {
    setup(
      createRestore({
        step: 'done',
        result: {
          ...RESULT,
          migrations: { missingInDatabase: [], unknownToApp: ['1', '2', '3', '4', '5'] },
        },
      })
    );

    expect(screen.getByText(/в ней 5 миграций, которых нет в текущем коде/)).toBeInTheDocument();
  });

  it('сбой до замены базы: причина, подробности и повтор', () => {
    const restore = setup(createRestore({ step: 'failed', failure: FAILURE, canRetry: true }));

    expect(screen.getByRole('alert')).toHaveTextContent(FAILURE.message);
    expect(screen.getByText(/Рабочая база не изменилась/)).toBeInTheDocument();
    expect(screen.getByText('ERROR: syntax error')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(restore.retry).toHaveBeenCalledTimes(1);
  });

  it('сбой после удаления рабочей базы: повторить нельзя, сказано, что делать', () => {
    setup(
      createRestore({
        step: 'failed',
        failure: { ...FAILURE, databaseReplaced: true, detail: '' },
        canRetry: false,
      })
    );

    expect(screen.queryByRole('button', { name: 'Повторить' })).not.toBeInTheDocument();
    expect(screen.getByText(/Прежняя база уже удалена/)).toBeInTheDocument();
  });
});
