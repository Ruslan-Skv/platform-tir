'use client';

import { ArrowDownTrayIcon, CheckIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

import React, { useCallback, useState } from 'react';

import type { DatabaseBackupTarget } from '@/shared/api/backup/admin-backup';
import { pickBackupDirectory } from '@/shared/api/backup/backup-file-target';

import styles from './DatabaseBackupButton.module.css';
import { type BackupTab, DatabaseBackupModal } from './DatabaseBackupModal';
import { formatBytes } from './backup-format';
import { useDatabaseBackup } from './useDatabaseBackup';
import { useDatabaseRestore } from './useDatabaseRestore';

type DatabaseBackupButtonProps = {
  /** Класс кнопки (стиль iconButton шапки админки). */
  className?: string;
  iconClassName?: string;
};

/**
 * Кнопка в шапке админки — окно копии базы: скачать копию всей базы (SQL-дамп) на компьютер
 * или восстановить базу из файла. Ставится только суперадмину: в копии все данные сайта.
 * Скачивание и восстановление идут в самой кнопке — закрытие окна их не прерывает.
 */
export function DatabaseBackupButton({ className, iconClassName }: DatabaseBackupButtonProps = {}) {
  const backup = useDatabaseBackup();
  const restore = useDatabaseRestore();
  const [isOpen, setOpen] = useState(false);
  const [tab, setTab] = useState<BackupTab>('download');
  const [target, setTarget] = useState<DatabaseBackupTarget | null>(null);

  const { step } = restore.state;
  const downloading = backup.status === 'downloading';
  // файл качается на сервер, пишется запасная копия или заменяется база
  const restoreBusy = step === 'uploading' || step === 'safety' || step === 'restoring';
  const working = downloading || restoreBusy;
  const failed = backup.status === 'error' || step === 'failed';
  const size = formatBytes(backup.receivedBytes);

  const open = () => {
    // что-то уже идёт или закончилось — показываем именно это
    if (step !== 'idle') setTab('restore');
    else if (backup.status !== 'idle') setTab('download');
    setOpen(true);
  };

  const close = () => {
    setOpen(false);
    backup.dismiss();
  };

  const pickTarget = useCallback(async () => {
    const directory = await pickBackupDirectory();
    if (directory) setTarget({ directory });
  }, []);

  const title = downloading
    ? `Создаётся копия базы данных (${size})`
    : step === 'restoring'
      ? 'Идёт восстановление базы данных'
      : step === 'safety'
        ? 'Сохраняется текущая копия базы перед восстановлением'
        : step === 'uploading'
          ? 'Файл копии загружается на сервер'
          : backup.status === 'saved'
            ? `Копия скачана: ${backup.savedFileName}`
            : step === 'done'
              ? 'База восстановлена из копии'
              : failed
                ? 'Копия базы данных: требуется внимание'
                : 'Скачать копию базы данных или восстановить из файла';

  return (
    <>
      <span className={styles.host}>
        <button
          type="button"
          className={className}
          onClick={open}
          title={title}
          aria-label={title}
          aria-busy={working || undefined}
        >
          {working ? (
            <span className={styles.spinner} aria-hidden />
          ) : backup.status === 'saved' || step === 'done' ? (
            <CheckIcon className={`${iconClassName ?? ''} ${styles.successIcon}`} aria-hidden />
          ) : failed ? (
            <ExclamationTriangleIcon
              className={`${iconClassName ?? ''} ${styles.errorIcon}`}
              aria-hidden
            />
          ) : (
            <ArrowDownTrayIcon className={iconClassName} aria-hidden />
          )}
        </button>
        {downloading && <span className={styles.size}>{size}</span>}
      </span>

      <DatabaseBackupModal
        isOpen={isOpen}
        tab={tab}
        onTabChange={setTab}
        onClose={close}
        backup={backup}
        restore={restore}
        target={target}
        onPickTarget={pickTarget}
        onClearTarget={() => setTarget(null)}
      />
    </>
  );
}
