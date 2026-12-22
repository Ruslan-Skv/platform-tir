'use client';

import { useCallback, useEffect, useReducer, useRef, useState } from 'react';

import {
  DatabaseBackupCancelledError,
  type DatabaseBackupTarget,
  downloadDatabaseBackup,
} from '@/shared/api/backup/admin-backup';
import {
  DatabaseRestoreError,
  MAX_RESTORE_FILE_BYTES,
  type RestoreFailureEvent,
  type RestoreJobRecord,
  type RestoreProgressEvent,
  RestoreRequestError,
  type RestoreResult,
  type RestoreUploadInfo,
  cancelRestoreUpload,
  completeRestoreUpload,
  fetchLastRestoreJob,
  startRestoreUpload,
  streamDatabaseRestore,
  uploadRestoreChunk,
} from '@/shared/api/backup/admin-backup-restore';
import { TimeoutError } from '@/shared/lib/fetch-with-timeout';

/** Слово, которое нужно ввести для подтверждения, — чтобы замена базы не случилась одним кликом. */
export const RESTORE_CONFIRMATION_WORD = 'ВОССТАНОВИТЬ';

/** Дампы, которые сервер умеет восстанавливать. */
const RESTORE_FILE_PATTERN = /\.(sql|sql\.gz|gz|dump|backup)$/i;

/** Попытки отправить одну часть. */
const CHUNK_ATTEMPTS = 4;

/** Паузы ожидания; в тестах укорачиваются. */
export const RESTORE_TIMING = {
  /** Пауза перед повтором части (удваивается). */
  retryDelayMs: 1000,
  /** Поток событий оборвался: как часто спрашивать итог на сервере. */
  followIntervalMs: 3000,
  /** Если за это время на сервере не появилось восстановления — запрос до него не дошёл. */
  followStartWaitMs: 60_000,
  /** Дольше этого восстановления не бывает: столько же длится таймаут на сервере. */
  followTimeoutMs: 2 * 60 * 60_000,
};

export type RestoreStep =
  | 'idle'
  | 'uploading'
  | 'ready'
  | 'safety'
  | 'restoring'
  | 'done'
  | 'failed';

export type RestoreState =
  /** Файл не выбран; error — почему выбранный файл не подошёл или почему загрузка сорвалась. */
  | { step: 'idle'; error: string | null }
  | { step: 'uploading'; file: File; uploadedBytes: number; totalChunks: number }
  /** Файл на сервере и проверен — ждёт подтверждения; error — почему сервер отказался начать. */
  | { step: 'ready'; file: File; info: RestoreUploadInfo; error: string | null }
  /** Перед заменой сохраняется текущая копия; failure — сохранить её не удалось. */
  | {
      step: 'safety';
      file: File;
      info: RestoreUploadInfo;
      receivedBytes: number;
      failure: string | null;
    }
  /** disconnected — поток событий оборвался, итог читается из состояния на сервере. */
  | {
      step: 'restoring';
      file: File;
      info: RestoreUploadInfo;
      progress: RestoreProgressEvent;
      startedAt: number;
      disconnected: boolean;
    }
  | { step: 'done'; result: RestoreResult }
  /** canRetry — рабочая база не тронута, файл ещё на сервере. */
  | { step: 'failed'; failure: RestoreFailureEvent; canRetry: boolean };

type Action =
  | { type: 'idle'; error?: string | null }
  | { type: 'select'; file: File }
  | { type: 'session'; totalChunks: number }
  | { type: 'progress'; uploadedBytes: number }
  | { type: 'ready'; info: RestoreUploadInfo }
  | { type: 'backToReady' }
  | { type: 'safety' }
  | { type: 'safetyProgress'; bytes: number }
  | { type: 'safetyFailed'; message: string }
  | { type: 'restoring'; file: File; info: RestoreUploadInfo }
  | { type: 'stage'; event: RestoreProgressEvent }
  | { type: 'disconnected' }
  | { type: 'refused'; message: string }
  | { type: 'done'; result: RestoreResult }
  | { type: 'failed'; failure: RestoreFailureEvent };

const INITIAL_STATE: RestoreState = { step: 'idle', error: null };

/** Первое событие потока — сервер присылает то же самое до начала работы. */
const FIRST_PROGRESS: RestoreProgressEvent = { stage: 'preparing', message: 'Проверка файла' };

function reduce(state: RestoreState, action: Action): RestoreState {
  switch (action.type) {
    case 'idle':
      return { step: 'idle', error: action.error ?? null };
    case 'select':
      return { step: 'uploading', file: action.file, uploadedBytes: 0, totalChunks: 0 };
    case 'session':
      return state.step === 'uploading' ? { ...state, totalChunks: action.totalChunks } : state;
    case 'progress':
      return state.step === 'uploading' ? { ...state, uploadedBytes: action.uploadedBytes } : state;
    case 'ready':
      return state.step === 'uploading'
        ? { step: 'ready', file: state.file, info: action.info, error: null }
        : state;
    case 'backToReady':
      return state.step === 'safety'
        ? { step: 'ready', file: state.file, info: state.info, error: null }
        : state;
    case 'safety':
      return state.step === 'ready'
        ? { step: 'safety', file: state.file, info: state.info, receivedBytes: 0, failure: null }
        : state;
    case 'safetyProgress':
      return state.step === 'safety' ? { ...state, receivedBytes: action.bytes } : state;
    case 'safetyFailed':
      return state.step === 'safety' ? { ...state, failure: action.message } : state;
    case 'restoring':
      return state.step === 'ready' || state.step === 'safety' || state.step === 'failed'
        ? {
            step: 'restoring',
            file: action.file,
            info: action.info,
            progress: FIRST_PROGRESS,
            startedAt: Date.now(),
            disconnected: false,
          }
        : state;
    case 'stage':
      return state.step === 'restoring'
        ? { ...state, progress: action.event, disconnected: false }
        : state;
    case 'disconnected':
      return state.step === 'restoring' ? { ...state, disconnected: true } : state;
    case 'refused':
      // сервер отказался запускать восстановление: база не изменилась, файл ждёт нового подтверждения
      return state.step === 'restoring'
        ? { step: 'ready', file: state.file, info: state.info, error: action.message }
        : state;
    case 'done':
      return state.step === 'restoring' ? { step: 'done', result: action.result } : state;
    case 'failed':
      return state.step === 'restoring'
        ? { step: 'failed', failure: action.failure, canRetry: !action.failure.databaseReplaced }
        : state;
  }
}

function messageOf(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

function abortError(): DOMException {
  return new DOMException('Действие отменено', 'AbortError');
}

function isAborted(signal: AbortSignal | undefined, error: unknown): boolean {
  return Boolean(signal?.aborted) || (error instanceof Error && error.name === 'AbortError');
}

/** Пауза, которую можно прервать отменой. */
function pause(ms: number, signal: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const onAbort = () => {
      clearTimeout(timer);
      reject(abortError());
    };
    const timer = setTimeout(() => {
      signal.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    if (signal.aborted) onAbort();
    else signal.addEventListener('abort', onAbort, { once: true });
  });
}

/** Почему файл не подходит для восстановления; null — подходит. */
export function validateRestoreFile(file: File): string | null {
  if (file.size === 0) return 'Файл пуст';
  if (file.size > MAX_RESTORE_FILE_BYTES) {
    return 'Файл больше 4 ГБ — восстановите его на сервере скриптом';
  }
  if (!RESTORE_FILE_PATTERN.test(file.name)) {
    return 'Поддерживаются дампы PostgreSQL: .sql, .sql.gz и .dump (архив pg_dump)';
  }
  return null;
}

/** Одна часть файла; при сбое сети или перегрузке сервера отправляется повторно. */
async function sendChunk(
  file: File,
  uploadId: string,
  chunkSize: number,
  index: number,
  signal: AbortSignal
): Promise<number[]> {
  const start = index * chunkSize;
  const chunk = file.slice(start, Math.min(start + chunkSize, file.size));
  for (let attempt = 1; ; attempt += 1) {
    try {
      return await uploadRestoreChunk(uploadId, index, chunk, signal);
    } catch (error) {
      const lost = error instanceof RestoreRequestError && error.status === 404;
      const temporary =
        error instanceof TypeError ||
        error instanceof TimeoutError ||
        (error instanceof RestoreRequestError && (error.status === 429 || error.status >= 500));
      if (signal.aborted || lost || !temporary || attempt >= CHUNK_ATTEMPTS) throw error;
      await pause(RESTORE_TIMING.retryDelayMs * 2 ** (attempt - 1), signal);
    }
  }
}

/** Файл уходит на сервер по частям и там проверяется; итог — сводка дампа. */
async function uploadDumpFile(
  file: File,
  signal: AbortSignal,
  on: {
    session: (uploadId: string, totalChunks: number) => void;
    progress: (bytes: number) => void;
  }
): Promise<RestoreUploadInfo> {
  const session = await startRestoreUpload(file.name, file.size, signal);
  on.session(session.uploadId, session.totalChunks);
  let missing: number[] = [];
  for (let index = 0; index < session.totalChunks; index += 1) {
    missing = await sendChunk(file, session.uploadId, session.chunkSize, index, signal);
    on.progress(Math.min(file.size, (index + 1) * session.chunkSize));
  }
  // сверка с сервером: какой-то части не хватило — дослать
  for (let round = 0; missing.length > 0 && round < 2; round += 1) {
    const absent = [...missing];
    for (const index of absent) {
      missing = await sendChunk(file, session.uploadId, session.chunkSize, index, signal);
    }
  }
  return completeRestoreUpload(session.uploadId, signal);
}

/** Запрос до сервера не дошёл: восстановление не начиналось, база не изменилась. */
const NOT_STARTED_FAILURE: RestoreFailureEvent = {
  stage: 'failed',
  message:
    'Соединение с сервером оборвалось, и восстановление не началось. Проверьте соединение и повторите',
  detail: '',
  databaseReplaced: false,
};

/**
 * Поток событий оборвался: восстановление нельзя прервать, оно дойдёт до конца на сервере.
 * Ждём в состоянии на сервере нового восстановления (не того, что было до запроса) и его итога.
 */
async function followRestoreJob(
  previousStartedAt: string | null,
  signal: AbortSignal
): Promise<RestoreJobRecord> {
  const startDeadline = Date.now() + RESTORE_TIMING.followStartWaitMs;
  const deadline = Date.now() + RESTORE_TIMING.followTimeoutMs;
  for (;;) {
    await pause(RESTORE_TIMING.followIntervalMs, signal);
    const job = await fetchLastRestoreJob().catch(() => null);
    if (job && job.startedAt !== previousStartedAt && job.status !== 'running') return job;
    if (!job || job.startedAt === previousStartedAt) {
      if (Date.now() > startDeadline) throw new DatabaseRestoreError(NOT_STARTED_FAILURE);
    } else if (Date.now() > deadline) {
      throw new DatabaseRestoreError({
        ...NOT_STARTED_FAILURE,
        message: 'Восстановление идёт дольше двух часов — проверьте данные сайта позже',
      });
    }
  }
}

export interface DatabaseRestoreController {
  state: RestoreState;
  /** Последнее восстановление на сервере — итог виден и после перезагрузки страницы. */
  lastJob: RestoreJobRecord | null;
  /** Проверить файл и начать его загрузку; неподходящий файл — сообщение без загрузки. */
  selectFile: (file: File) => void;
  cancelUpload: () => void;
  /** Сбросить всё к выбору файла (файл с сервера удаляется, если восстановление не начато). */
  reset: () => void;
  /** Заменить базу: сначала по желанию сохранить текущую копию в выбранную папку. */
  restore: (options: { target: DatabaseBackupTarget | null; safetyCopy: boolean }) => Promise<void>;
  /** Текущую копию сохранить не удалось — продолжить без неё. */
  restoreAnyway: () => Promise<void>;
  /** Назад к подтверждению: база ещё не тронута — и пока копия качается, и если она не сохранилась. */
  cancelSafety: () => void;
  /** Повторить после сбоя: рабочая база не изменилась, файл ещё на сервере. */
  retry: () => Promise<void>;
  refreshLastJob: () => Promise<RestoreJobRecord | null>;
}

/**
 * Восстановление базы из файла дампа. Живёт в шапке админки: закрытие окна ничего не прерывает,
 * а само восстановление отменить нельзя — оно всегда доходит до конца на сервере.
 */
export function useDatabaseRestore(): DatabaseRestoreController {
  const [state, dispatch] = useReducer(reduce, INITIAL_STATE);
  const [lastJob, setLastJob] = useState<RestoreJobRecord | null>(null);

  const stateRef = useRef(state);
  useEffect(() => {
    stateRef.current = state;
  }, [state]);

  const uploadIdRef = useRef<string | null>(null);
  const fileRef = useRef<File | null>(null);
  const infoRef = useRef<RestoreUploadInfo | null>(null);
  const uploadControllerRef = useRef<AbortController | null>(null);
  const safetyControllerRef = useRef<AbortController | null>(null);
  const restoreControllerRef = useRef<AbortController | null>(null);

  const refreshLastJob = useCallback(async () => {
    const job = await fetchLastRestoreJob().catch(() => null);
    if (job) setLastJob(job);
    return job;
  }, []);

  /** Прекратить загрузку и удалить файл с сервера. */
  const dropUpload = useCallback(async () => {
    uploadControllerRef.current?.abort();
    uploadControllerRef.current = null;
    const uploadId = uploadIdRef.current;
    uploadIdRef.current = null;
    fileRef.current = null;
    infoRef.current = null;
    if (uploadId) await cancelRestoreUpload(uploadId);
  }, []);

  // Кнопку убрали из шапки (выход, смена роли): недогруженный файл не должен оставаться на сервере
  useEffect(
    () => () => {
      uploadControllerRef.current?.abort();
      safetyControllerRef.current?.abort();
      restoreControllerRef.current?.abort();
      // во время восстановления файл читается с диска — его трогать нельзя
      if (stateRef.current.step !== 'restoring') void dropUpload();
    },
    [dropUpload]
  );

  const backToIdle = useCallback(
    async (error?: string | null) => {
      await dropUpload();
      dispatch({ type: 'idle', error });
    },
    [dropUpload]
  );

  const cancelUpload = useCallback(() => {
    void backToIdle();
  }, [backToIdle]);

  const reset = useCallback(() => {
    safetyControllerRef.current?.abort();
    void backToIdle();
  }, [backToIdle]);

  const selectFile = useCallback(
    (file: File) => {
      const invalid = validateRestoreFile(file);
      if (invalid) {
        dispatch({ type: 'idle', error: invalid });
        return;
      }
      void (async () => {
        // прежний файл, если он ждал подтверждения, больше не нужен
        if (uploadIdRef.current) await dropUpload();
        const controller = new AbortController();
        uploadControllerRef.current = controller;
        fileRef.current = file;
        dispatch({ type: 'select', file });
        try {
          const info = await uploadDumpFile(file, controller.signal, {
            session: (uploadId, totalChunks) => {
              uploadIdRef.current = uploadId;
              dispatch({ type: 'session', totalChunks });
            },
            progress: (bytes) => dispatch({ type: 'progress', uploadedBytes: bytes }),
          });
          infoRef.current = info;
          dispatch({ type: 'ready', info });
        } catch (error) {
          if (isAborted(controller.signal, error)) return; // итоговое состояние выставит отмена
          await backToIdle(messageOf(error, 'Файл не загрузился на сервер'));
        } finally {
          if (uploadControllerRef.current === controller) uploadControllerRef.current = null;
        }
      })();
    },
    [backToIdle, dropUpload]
  );

  const runRestore = useCallback(async () => {
    const { step } = stateRef.current;
    if (step !== 'ready' && step !== 'safety' && step !== 'failed') return;
    const uploadId = uploadIdRef.current;
    const file = fileRef.current;
    const info = infoRef.current;
    if (!uploadId || !file || !info) {
      await backToIdle('Файла больше нет на сервере — выберите его заново');
      return;
    }

    const controller = new AbortController();
    restoreControllerRef.current = controller;
    // какое восстановление было последним до запроса: после обрыва потока ждём уже другое
    const previousStartedAt = (await fetchLastRestoreJob().catch(() => null))?.startedAt ?? null;
    if (controller.signal.aborted) return;
    dispatch({ type: 'restoring', file, info });

    try {
      const result = await streamDatabaseRestore(
        uploadId,
        (event) => dispatch({ type: 'stage', event }),
        controller.signal
      );
      uploadIdRef.current = null; // сервер удалил файл после восстановления
      dispatch({ type: 'done', result });
      return;
    } catch (error) {
      if (controller.signal.aborted) return; // итог покажет «последнее восстановление»
      if (error instanceof DatabaseRestoreError) {
        dispatch({ type: 'failed', failure: error.failure });
        return;
      }
      if (error instanceof RestoreRequestError) {
        if (error.status === 404) uploadIdRef.current = null;
        if (error.status === 404) dispatch({ type: 'idle', error: error.message });
        else dispatch({ type: 'refused', message: error.message });
        return;
      }
    }

    // запрос ушёл, но события не доходят: восстановление идёт на сервере — дожидаемся итога
    dispatch({ type: 'disconnected' });
    const outcome = await followRestoreJob(previousStartedAt, controller.signal).catch(
      (followError: unknown): RestoreJobRecord | RestoreFailureEvent =>
        followError instanceof DatabaseRestoreError
          ? followError.failure
          : { ...NOT_STARTED_FAILURE, detail: messageOf(followError, '') }
    );
    if (controller.signal.aborted) return;
    if ('status' in outcome) {
      if (outcome.status === 'done' && outcome.result) {
        uploadIdRef.current = null;
        dispatch({ type: 'done', result: outcome.result });
      } else {
        dispatch({
          type: 'failed',
          failure: outcome.error ?? {
            ...NOT_STARTED_FAILURE,
            message: 'Сервер не сообщил итог восстановления — проверьте данные сайта',
          },
        });
      }
    } else {
      dispatch({ type: 'failed', failure: outcome });
    }
  }, [backToIdle]);

  const restore = useCallback(
    async (options: { target: DatabaseBackupTarget | null; safetyCopy: boolean }) => {
      if (stateRef.current.step !== 'ready') return;
      if (options.safetyCopy) {
        const controller = new AbortController();
        safetyControllerRef.current = controller;
        dispatch({ type: 'safety' });
        try {
          await downloadDatabaseBackup({
            target: options.target,
            signal: controller.signal,
            onProgress: (bytes) => dispatch({ type: 'safetyProgress', bytes }),
          });
        } catch (error) {
          if (safetyControllerRef.current === controller) safetyControllerRef.current = null;
          // отменено кнопкой: база ещё не тронута, возврат к подтверждению
          if (
            isAborted(controller.signal, error) ||
            error instanceof DatabaseBackupCancelledError
          ) {
            dispatch({ type: 'backToReady' });
          } else {
            dispatch({
              type: 'safetyFailed',
              message: messageOf(error, 'Не удалось сохранить текущую копию базы'),
            });
          }
          return;
        }
        // копия успела докачаться, но пользователь уже передумал
        if (controller.signal.aborted) return;
        safetyControllerRef.current = null;
      }
      await runRestore();
    },
    [runRestore]
  );

  const restoreAnyway = useCallback(() => runRestore(), [runRestore]);
  const retry = useCallback(() => runRestore(), [runRestore]);

  /** Назад к подтверждению: и пока копия качается (запрос обрывается), и если она не сохранилась. */
  const cancelSafety = useCallback(() => {
    safetyControllerRef.current?.abort();
    safetyControllerRef.current = null;
    dispatch({ type: 'backToReady' });
  }, []);

  return {
    state,
    lastJob,
    selectFile,
    cancelUpload,
    reset,
    restore,
    restoreAnyway,
    cancelSafety,
    retry,
    refreshLastJob,
  };
}
