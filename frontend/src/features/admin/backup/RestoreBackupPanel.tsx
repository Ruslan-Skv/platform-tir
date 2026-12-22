'use client';

import { CheckIcon } from '@heroicons/react/24/outline';

import React, { useEffect, useRef, useState } from 'react';

import type { DatabaseBackupTarget } from '@/shared/api/backup/admin-backup';
import {
  RESTORE_CHUNK_SIZE,
  RESTORE_FILE_FORMAT_LABEL,
  type RestoreJobRecord,
  type RestoreResult,
} from '@/shared/api/backup/admin-backup-restore';

import styles from './DatabaseBackupModal.module.css';
import { formatBytes, formatDateTime, formatDuration } from './backup-format';
import {
  IndeterminateProgress,
  ProgressBar,
  backupTargetLabel,
  pluralRu,
  useNow,
} from './backup-ui';
import {
  type DatabaseRestoreController,
  RESTORE_CONFIRMATION_WORD,
  type RestoreState,
} from './useDatabaseRestore';

/** Как часто обновляется состояние чужого незавершённого восстановления. */
const LAST_JOB_POLL_MS = 5000;

const FILE_ACCEPT = '.sql,.sql.gz,.gz,.dump,.backup';

const MIGRATIONS = ['миграция', 'миграции', 'миграций'] as const;

type RestoreBackupPanelProps = {
  restore: DatabaseRestoreController;
  /** Папка для запасной копии текущей базы; null — браузер качает в загрузки. */
  target: DatabaseBackupTarget | null;
  /** Копия сейчас скачивается: база занята, восстановление не запустить. */
  downloadRunning: boolean;
};

/** Этапы восстановления в том порядке, в котором их присылает сервер. */
const STAGES = [
  { stage: 'preparing', label: 'Проверка файла и создание временной базы' },
  { stage: 'restoring', label: 'Загрузка данных из копии' },
  { stage: 'switching', label: 'Замена рабочей базы' },
] as const;

/**
 * Вкладка «Восстановить из файла»: выбор файла, загрузка на сервер по частям,
 * подтверждение, ход замены базы и итог. Состояние живёт в шапке (useDatabaseRestore).
 */
export function RestoreBackupPanel({ restore, target, downloadRunning }: RestoreBackupPanelProps) {
  const { state, lastJob } = restore;

  // итог прошлого восстановления виден и после перезагрузки страницы; чужое — дождёмся
  const refreshLastJob = restore.refreshLastJob;
  useEffect(() => {
    void refreshLastJob();
  }, [refreshLastJob]);
  useEffect(() => {
    if (lastJob?.status !== 'running') return;
    const timer = window.setInterval(() => void refreshLastJob(), LAST_JOB_POLL_MS);
    return () => window.clearInterval(timer);
  }, [lastJob?.status, refreshLastJob]);

  switch (state.step) {
    case 'uploading':
      return <RestoreUploading restore={restore} state={state} />;
    case 'ready':
      return (
        <RestoreReady restore={restore} state={state} target={target} blocked={downloadRunning} />
      );
    case 'safety':
      return <RestoreSafety restore={restore} state={state} target={target} />;
    case 'restoring':
      return <RestoreRunning state={state} />;
    case 'done':
      return <RestoreDone result={state.result} />;
    case 'failed':
      return <RestoreFailed restore={restore} state={state} />;
    default:
      return <RestoreIdle restore={restore} state={state} />;
  }
}

function RestoreIdle({
  restore,
  state,
}: {
  restore: DatabaseRestoreController;
  state: Extract<RestoreState, { step: 'idle' }>;
}) {
  const inputRef = useRef<HTMLInputElement>(null);

  return (
    <div className={styles.panel}>
      <p className={styles.lead}>
        Заменяет все данные сайта содержимым копии. Всё, что появилось после её создания, — заказы,
        договоры, пользователи, изменения, — исчезнет.
      </p>

      <input
        ref={inputRef}
        type="file"
        accept={FILE_ACCEPT}
        hidden
        aria-hidden="true"
        tabIndex={-1}
        onChange={(event) => {
          const file = event.target.files?.[0];
          event.target.value = ''; // тот же файл можно выбрать снова после сбоя
          if (file) restore.selectFile(file);
        }}
      />
      <div className={styles.box}>
        <div className={styles.targetRow}>
          <button
            type="button"
            className={styles.fileButton}
            onClick={() => inputRef.current?.click()}
          >
            Выбрать файл копии
          </button>
          <span className={styles.hint}>
            SQL-дамп (.sql, .sql.gz) или архив pg_dump (.dump) — до 4 ГБ
          </span>
        </div>
        <p className={styles.hint}>
          Файл загружается на сервер по частям и проверяется. Пока он загружается, база не меняется:
          сайт работает как обычно.
        </p>
      </div>

      {state.error && (
        <p className={`${styles.message} ${styles.messageError}`} role="alert">
          {state.error}
        </p>
      )}
      <LastRestoreNote job={restore.lastJob} />
    </div>
  );
}

function LastRestoreNote({ job }: { job: RestoreJobRecord | null }) {
  if (!job) return null;
  const outcome =
    job.status === 'running'
      ? 'идёт'
      : job.status === 'done'
        ? `успешно, ${job.result?.fileName ?? ''}`.trimEnd()
        : `не удалось: ${job.error?.message ?? 'причина неизвестна'}`;
  return (
    <p className={styles.hint}>
      Последнее восстановление на сервере: {formatDateTime(job.startedAt)} — {outcome}
      {job.actorEmail ? ` (${job.actorEmail})` : ''}
    </p>
  );
}

function RestoreUploading({
  restore,
  state,
}: {
  restore: DatabaseRestoreController;
  state: Extract<RestoreState, { step: 'uploading' }>;
}) {
  const percent = state.file.size > 0 ? (state.uploadedBytes / state.file.size) * 100 : 0;
  const chunk = Math.min(
    state.totalChunks,
    Math.floor(state.uploadedBytes / RESTORE_CHUNK_SIZE) + 1
  );
  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>Файл загружается на сервер</h3>
      <p className={styles.statusLine}>
        {state.file.name} · {formatBytes(state.file.size)}
      </p>
      <ProgressBar value={state.uploadedBytes} max={state.file.size} label="Загрузка файла копии" />
      <p className={styles.statusLine} role="status">
        {formatBytes(state.uploadedBytes)} из {formatBytes(state.file.size)} · {Math.round(percent)}
        %{state.totalChunks > 1 && ` · часть ${chunk} из ${state.totalChunks}`}
      </p>
      <p className={styles.hint}>
        Сайт работает как обычно. Не закрывайте вкладку до окончания загрузки.
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonSecondary}`}
          onClick={restore.cancelUpload}
        >
          Отменить
        </button>
      </div>
    </div>
  );
}

function RestoreReady({
  restore,
  state,
  target,
  blocked,
}: {
  restore: DatabaseRestoreController;
  state: Extract<RestoreState, { step: 'ready' }>;
  target: DatabaseBackupTarget | null;
  blocked: boolean;
}) {
  const [safetyCopy, setSafetyCopy] = useState(true);
  const [understood, setUnderstood] = useState(false);
  const [word, setWord] = useState('');
  const { file, info } = state;
  const confirmed = word.trim().toUpperCase() === RESTORE_CONFIRMATION_WORD;

  const submit = () => {
    if (!understood || !confirmed || blocked) return;
    setWord('');
    void restore.restore({ target, safetyCopy });
  };

  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>Файл загружен и проверен</h3>
      <dl className={styles.factList}>
        <dt>Файл</dt>
        <dd>{file.name}</dd>
        <dt>Формат</dt>
        <dd>{RESTORE_FILE_FORMAT_LABEL[info.format]}</dd>
        <dt>Размер</dt>
        <dd>{formatBytes(info.sizeBytes)}</dd>
        <dt>Таблиц в копии</dt>
        <dd>{info.tables === null ? 'неизвестно (архив pg_dump)' : info.tables}</dd>
      </dl>
      {info.hasMigrationsTable === false && (
        <p className={`${styles.message} ${styles.messageWarning}`}>
          В копии нет служебной таблицы миграций — возможно, это база другого приложения, а не этого
          сайта.
        </p>
      )}

      <p className={styles.dangerBox}>
        <strong>Все данные сайта будут заменены данными из этой копии.</strong> Отменить
        восстановление нельзя: вернуться к нынешним данным можно только из другой копии.
      </p>

      {state.error && (
        <p className={`${styles.message} ${styles.messageError}`} role="alert">
          {state.error}
        </p>
      )}
      {blocked && (
        <p className={`${styles.message} ${styles.messageWarning}`} role="status">
          Сначала дождитесь окончания скачивания копии: база занята.
        </p>
      )}

      <form
        className={styles.panel}
        onSubmit={(event) => {
          event.preventDefault();
          submit();
        }}
      >
        <div className={styles.checkList}>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={safetyCopy}
              onChange={(event) => setSafetyCopy(event.target.checked)}
            />
            Перед заменой скачать текущую копию базы ({backupTargetLabel(target)})
          </label>
          <label className={styles.checkbox}>
            <input
              type="checkbox"
              checked={understood}
              onChange={(event) => setUnderstood(event.target.checked)}
            />
            Я понимаю, что текущие данные сайта будут удалены
          </label>
        </div>
        <label className={styles.confirmField}>
          <span>
            Для подтверждения введите слово <strong>{RESTORE_CONFIRMATION_WORD}</strong>
          </span>
          <input
            type="text"
            value={word}
            onChange={(event) => setWord(event.target.value)}
            autoComplete="off"
            autoCapitalize="characters"
            spellCheck={false}
            placeholder={RESTORE_CONFIRMATION_WORD}
          />
        </label>
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonSecondary}`}
            onClick={restore.reset}
          >
            Назад
          </button>
          <button
            type="submit"
            className={`${styles.button} ${styles.buttonDanger}`}
            disabled={!understood || !confirmed || blocked}
          >
            Восстановить базу
          </button>
        </div>
      </form>
    </div>
  );
}

function RestoreSafety({
  restore,
  state,
  target,
}: {
  restore: DatabaseRestoreController;
  state: Extract<RestoreState, { step: 'safety' }>;
  target: DatabaseBackupTarget | null;
}) {
  if (state.failure) {
    return (
      <div className={styles.panel}>
        <h3 className={styles.title}>Текущую копию сохранить не удалось</h3>
        <p className={`${styles.message} ${styles.messageError}`} role="alert">
          {state.failure}
        </p>
        <p className={styles.hint}>
          Без запасной копии вернуться к нынешним данным будет нечем. Если база пуста или повреждена
          (например, после аварии), можно продолжить без неё.
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonSecondary}`}
            onClick={restore.cancelSafety}
          >
            Назад
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonDanger}`}
            onClick={() => void restore.restoreAnyway()}
          >
            Всё равно восстановить
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>Сохраняется текущая копия базы…</h3>
      <IndeterminateProgress label="Скачивание текущей копии" />
      <p className={styles.statusLine} role="status">
        Получено {formatBytes(state.receivedBytes)} · {backupTargetLabel(target)}
      </p>
      <p className={styles.hint}>
        На случай, если к нынешним данным придётся вернуться. База пока не меняется; как только
        копия сохранится, начнётся восстановление.
      </p>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonSecondary}`}
          onClick={restore.cancelSafety}
        >
          Отмена
        </button>
      </div>
    </div>
  );
}

function RestoreRunning({ state }: { state: Extract<RestoreState, { step: 'restoring' }> }) {
  const now = useNow(true);
  const current = STAGES.findIndex((stage) => stage.stage === state.progress.stage);
  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>Идёт восстановление базы</h3>
      <ol className={styles.stages}>
        {STAGES.map((stage, index) => {
          const className =
            index < current || current === -1
              ? styles.stageDone
              : index === current
                ? styles.stageActive
                : undefined;
          return (
            <li key={stage.stage} className={`${styles.stage} ${className ?? ''}`.trim()}>
              <span className={styles.stageMark} aria-hidden />
              {stage.label}
            </li>
          );
        })}
      </ol>
      <p className={styles.statusLine} role="status">
        {state.disconnected
          ? 'Соединение с сервером оборвалось, восстановление продолжается — дожидаемся итога…'
          : state.progress.message}
      </p>
      <p className={styles.hint}>
        Прошло {formatDuration(now - state.startedAt)}. Сайт работает как обычно — он станет
        недоступен на несколько секунд только при замене базы. Итог появится здесь и после закрытия
        окна: восстановление всегда доходит до конца на сервере.
      </p>
    </div>
  );
}

function RestoreDone({ result }: { result: RestoreResult }) {
  return (
    <div className={styles.panel}>
      <p className={`${styles.message} ${styles.messageSuccess}`}>
        <CheckIcon className={styles.icon} aria-hidden />
        База восстановлена
      </p>
      <dl className={styles.factList}>
        <dt>Файл</dt>
        <dd>{result.fileName}</dd>
        <dt>Формат</dt>
        <dd>{RESTORE_FILE_FORMAT_LABEL[result.format]}</dd>
        <dt>Длительность</dt>
        <dd>{formatDuration(result.durationMs)}</dd>
      </dl>
      <ul className={styles.hintList}>
        <li>
          В админку нужно войти заново: аккаунты и пароли теперь те, что были на момент создания
          копии.
        </li>
        {result.migrations && result.migrations.missingInDatabase.length > 0 && (
          <li>
            Копия старее этой версии приложения: в ней нет{' '}
            {pluralRu(result.migrations.missingInDatabase.length, MIGRATIONS)}. Перезапустите
            backend — при старте он применит их сам.
          </li>
        )}
        {result.migrations && result.migrations.unknownToApp.length > 0 && (
          <li>
            Копия сделана более новой версией приложения: в ней{' '}
            {pluralRu(result.migrations.unknownToApp.length, MIGRATIONS)}, которых нет в текущем
            коде. Обновите приложение до той же версии.
          </li>
        )}
        <li>
          Поиск товаров (Elasticsearch) не восстанавливается из копии: если состав товаров
          изменился, перестройте индекс.
        </li>
      </ul>
      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonPrimary}`}
          onClick={() => window.location.reload()}
        >
          Обновить страницу
        </button>
      </div>
    </div>
  );
}

function RestoreFailed({
  restore,
  state,
}: {
  restore: DatabaseRestoreController;
  state: Extract<RestoreState, { step: 'failed' }>;
}) {
  const { failure, canRetry } = state;
  return (
    <div className={styles.panel}>
      <h3 className={styles.title}>Восстановить базу не удалось</h3>
      <p className={`${styles.message} ${styles.messageError}`} role="alert">
        {failure.message}
      </p>
      {failure.databaseReplaced ? (
        <p className={styles.messageDanger}>
          Прежняя база уже удалена. Не удаляйте базу, названную в сообщении, — в ней данные из
          копии. Обратитесь к администратору сервера.
        </p>
      ) : (
        <p className={styles.hint}>
          Рабочая база не изменилась — сайт работает с прежними данными.
        </p>
      )}
      {failure.detail && (
        <details className={styles.details}>
          <summary>Технические подробности</summary>
          <pre>{failure.detail}</pre>
        </details>
      )}
      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonSecondary}`}
          onClick={restore.reset}
        >
          Закрыть
        </button>
        {canRetry && (
          <button
            type="button"
            className={`${styles.button} ${styles.buttonDanger}`}
            onClick={() => void restore.retry()}
          >
            Повторить
          </button>
        )}
      </div>
    </div>
  );
}
