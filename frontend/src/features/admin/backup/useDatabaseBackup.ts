'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  DatabaseBackupCancelledError,
  type DatabaseBackupTarget,
  downloadDatabaseBackup,
} from '@/shared/api/backup/admin-backup';

export type DatabaseBackupStatus = 'idle' | 'downloading' | 'saved' | 'error';

/** Прогресс обновляется не чаще: блоки приходят тысячами за секунду. */
const PROGRESS_INTERVAL_MS = 100;

export interface DatabaseBackupController {
  status: DatabaseBackupStatus;
  receivedBytes: number;
  savedFileName: string;
  savedSizeBytes: number;
  /** directory — в выбранную папку; downloads — браузер сам предложил куда сохранить. */
  savedTo: 'directory' | 'downloads' | null;
  savedDirectoryName: string | null;
  errorMessage: string;
  /** Скачать копию в выбранную папку (без неё — через обычное скачивание). */
  start: (target: DatabaseBackupTarget | null) => Promise<void>;
  cancel: () => void;
  /** Сбросить итог и ошибку: окно закрыли, пользователь всё увидел. Скачивание не трогает. */
  dismiss: () => void;
}

/**
 * Скачивание копии базы: живёт в шапке админки, поэтому не зависит от того,
 * открыто ли окно с прогрессом, и не прерывается при его закрытии.
 */
export function useDatabaseBackup(): DatabaseBackupController {
  const [status, setStatus] = useState<DatabaseBackupStatus>('idle');
  const [receivedBytes, setReceivedBytes] = useState(0);
  const [savedFileName, setSavedFileName] = useState('');
  const [savedSizeBytes, setSavedSizeBytes] = useState(0);
  const [savedTo, setSavedTo] = useState<'directory' | 'downloads' | null>(null);
  const [savedDirectoryName, setSavedDirectoryName] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState('');
  const controllerRef = useRef<AbortController | null>(null);
  const lastProgressAtRef = useRef(0);

  // Кнопку убрали из шапки (выход, смена роли) — не качать вхолостую: сервер тоже остановит pg_dump
  useEffect(() => () => controllerRef.current?.abort(), []);

  const start = useCallback(async (target: DatabaseBackupTarget | null) => {
    if (controllerRef.current) return;
    const controller = new AbortController();
    controllerRef.current = controller;
    setStatus('downloading');
    setErrorMessage('');
    setReceivedBytes(0);
    try {
      const result = await downloadDatabaseBackup({
        signal: controller.signal,
        target,
        onProgress: (bytes) => {
          const now = Date.now();
          if (now - lastProgressAtRef.current < PROGRESS_INTERVAL_MS) return;
          lastProgressAtRef.current = now;
          setReceivedBytes(bytes);
        },
      });
      setSavedFileName(result.fileName);
      setSavedSizeBytes(result.sizeBytes);
      setSavedTo(result.savedTo);
      setSavedDirectoryName(result.directoryName ?? null);
      setStatus('saved');
    } catch (error) {
      if (error instanceof DatabaseBackupCancelledError) {
        setStatus('idle');
        return;
      }
      setErrorMessage(
        error instanceof Error ? error.message : 'Не удалось создать копию базы данных'
      );
      setStatus('error');
    } finally {
      if (controllerRef.current === controller) {
        controllerRef.current = null;
      }
    }
  }, []);

  const cancel = useCallback(() => controllerRef.current?.abort(), []);

  const dismiss = useCallback(() => {
    setStatus((current) => (current === 'downloading' ? current : 'idle'));
    setErrorMessage('');
  }, []);

  return {
    status,
    receivedBytes,
    savedFileName,
    savedSizeBytes,
    savedTo,
    savedDirectoryName,
    errorMessage,
    start,
    cancel,
    dismiss,
  };
}
