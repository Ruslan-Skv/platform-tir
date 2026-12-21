'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

import {
  DatabaseBackupCancelledError,
  downloadDatabaseBackup,
} from '@/shared/api/backup/admin-backup';

export type DatabaseBackupStatus = 'idle' | 'downloading' | 'saved' | 'error';

/** Галочка «скачано» держится на кнопке недолго — потом кнопка снова готова. */
const SAVED_RESET_MS = 5000;

/** Прогресс обновляется не чаще: блоки приходят тысячами за секунду. */
const PROGRESS_INTERVAL_MS = 100;

export function useDatabaseBackup() {
  const [status, setStatus] = useState<DatabaseBackupStatus>('idle');
  const [receivedBytes, setReceivedBytes] = useState(0);
  const [savedFileName, setSavedFileName] = useState('');
  const [errorMessage, setErrorMessage] = useState('');
  const controllerRef = useRef<AbortController | null>(null);
  const lastProgressAtRef = useRef(0);
  const savedTimerRef = useRef<number | null>(null);

  const clearSavedTimer = useCallback(() => {
    if (savedTimerRef.current === null) return;
    window.clearTimeout(savedTimerRef.current);
    savedTimerRef.current = null;
  }, []);

  // Кнопку убрали из шапки (выход, смена роли) — не качать вхолостую: сервер тоже остановит pg_dump
  useEffect(
    () => () => {
      controllerRef.current?.abort();
      clearSavedTimer();
    },
    [clearSavedTimer]
  );

  const download = useCallback(async () => {
    if (controllerRef.current) return;
    clearSavedTimer();
    const controller = new AbortController();
    controllerRef.current = controller;
    setStatus('downloading');
    setReceivedBytes(0);
    setErrorMessage('');
    try {
      const { fileName } = await downloadDatabaseBackup({
        signal: controller.signal,
        onProgress: (bytes) => {
          const now = Date.now();
          if (now - lastProgressAtRef.current < PROGRESS_INTERVAL_MS) return;
          lastProgressAtRef.current = now;
          setReceivedBytes(bytes);
        },
      });
      setSavedFileName(fileName);
      setStatus('saved');
      savedTimerRef.current = window.setTimeout(
        () => setStatus((current) => (current === 'saved' ? 'idle' : current)),
        SAVED_RESET_MS
      );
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
  }, [clearSavedTimer]);

  const cancel = useCallback(() => controllerRef.current?.abort(), []);

  const dismissError = useCallback(() => {
    setErrorMessage('');
    setStatus('idle');
  }, []);

  return { status, receivedBytes, savedFileName, errorMessage, download, cancel, dismissError };
}
