'use client';

import { CheckIcon } from '@heroicons/react/24/outline';

import React, { useState } from 'react';

import type { DatabaseBackupTarget } from '@/shared/api/backup/admin-backup';
import { supportsDirectoryPicker } from '@/shared/api/backup/backup-file-target';

import styles from './DatabaseBackupModal.module.css';
import { formatBytes } from './backup-format';
import { IndeterminateProgress, backupTargetLabel } from './backup-ui';
import type { DatabaseBackupController } from './useDatabaseBackup';

type DownloadBackupPanelProps = {
  backup: DatabaseBackupController;
  /** Папка, выбранная для сохранения; null — браузер качает в папку загрузок. */
  target: DatabaseBackupTarget | null;
  onPickTarget: () => Promise<void>;
  onClearTarget: () => void;
  /** Идёт восстановление базы: сервер занят, копию создать нельзя. */
  restoreRunning: boolean;
  onDone: () => void;
};

/**
 * Вкладка «Скачать копию»: куда сохранить, ход скачивания, итог или ошибка.
 * Само скачивание живёт в шапке (useDatabaseBackup) — закрытие окна его не прерывает.
 */
export function DownloadBackupPanel({
  backup,
  target,
  onPickTarget,
  onClearTarget,
  restoreRunning,
  onDone,
}: DownloadBackupPanelProps) {
  const { status } = backup;

  if (status === 'downloading') {
    return (
      <div className={styles.panel}>
        <h3 className={styles.title}>Копия создаётся и сохраняется на ваш компьютер…</h3>
        <IndeterminateProgress label="Скачивание копии базы" />
        <p className={styles.statusLine} role="status">
          Получено {formatBytes(backup.receivedBytes)}
        </p>
        <p className={styles.hint}>
          Куда: {backupTargetLabel(target)}. Не закрывайте вкладку до окончания скачивания.
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonSecondary}`}
            onClick={backup.cancel}
          >
            Отменить
          </button>
        </div>
      </div>
    );
  }

  if (status === 'saved') {
    return (
      <div className={styles.panel}>
        <p className={`${styles.message} ${styles.messageSuccess}`}>
          <CheckIcon className={styles.icon} aria-hidden />
          Копия сохранена
        </p>
        <dl className={styles.factList}>
          <dt>Файл</dt>
          <dd>{backup.savedFileName}</dd>
          <dt>Размер</dt>
          <dd>{formatBytes(backup.savedSizeBytes)}</dd>
          <dt>Куда</dt>
          <dd>
            {backup.savedTo === 'directory' && backup.savedDirectoryName
              ? `папка «${backup.savedDirectoryName}»`
              : 'папка загрузок браузера'}
          </dd>
        </dl>
        <p className={styles.hint}>
          Храните копию вне сервера. Через неё данные можно вернуть на вкладке «Восстановить из
          файла».
        </p>
        <div className={styles.actions}>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonSecondary}`}
            onClick={onDone}
          >
            Готово
          </button>
          <button
            type="button"
            className={`${styles.button} ${styles.buttonPrimary}`}
            onClick={() => void backup.start(target)}
            disabled={restoreRunning}
          >
            Скачать ещё раз
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.panel}>
      {status === 'error' ? (
        <>
          <h3 className={styles.title}>Не удалось скачать копию базы данных</h3>
          <p className={`${styles.message} ${styles.messageError}`} role="alert">
            {backup.errorMessage}
          </p>
        </>
      ) : (
        <>
          <p className={styles.lead}>
            Полная копия базы данных — один SQL-файл со всеми данными сайта. Через него же данные
            можно вернуть на вкладке «Восстановить из файла».
          </p>
          <h3 className={styles.title}>Куда сохранить</h3>
        </>
      )}

      <div className={styles.box}>
        <div className={styles.targetRow}>
          <span className={styles.targetName}>{backupTargetLabel(target)}</span>
          {target && (
            <button type="button" className={styles.linkButton} onClick={onClearTarget}>
              Сохранять в загрузки
            </button>
          )}
          <ChooseDirectoryButton onPick={onPickTarget} />
        </div>
        <TargetHint hasTarget={Boolean(target)} />
      </div>

      <p className={styles.hint}>
        Пока копия создаётся, сайт работает как обычно. Большая база копируется несколько минут.
      </p>
      {restoreRunning && (
        <p className={`${styles.message} ${styles.messageWarning}`} role="status">
          Идёт восстановление базы — скачивание копии станет доступно после его окончания.
        </p>
      )}

      <div className={styles.actions}>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonSecondary}`}
          onClick={onDone}
        >
          Закрыть
        </button>
        <button
          type="button"
          className={`${styles.button} ${styles.buttonPrimary}`}
          onClick={() => void backup.start(target)}
          disabled={restoreRunning}
        >
          {status === 'error' ? 'Повторить' : 'Скачать копию (.sql)'}
        </button>
      </div>
    </div>
  );
}

/** Диалог выбора папки есть только в Chromium-браузерах; закрытый без выбора — не ошибка. */
function ChooseDirectoryButton({ onPick }: { onPick: () => Promise<void> }) {
  const [picking, setPicking] = useState(false);
  const [denied, setDenied] = useState(false);

  if (!supportsDirectoryPicker()) return null;

  const pick = async () => {
    setDenied(false);
    setPicking(true);
    try {
      await onPick();
    } catch {
      setDenied(true);
    } finally {
      setPicking(false);
    }
  };

  return (
    <>
      <button
        type="button"
        className={styles.fileButton}
        onClick={() => void pick()}
        disabled={picking}
      >
        {picking ? 'Выбор папки…' : 'Выбрать папку'}
      </button>
      {denied && (
        <span className={styles.hint} role="alert">
          Браузер не разрешил выбрать папку — файл сохранится в загрузки
        </span>
      )}
    </>
  );
}

function TargetHint({ hasTarget }: { hasTarget: boolean }) {
  if (hasTarget) {
    return (
      <p className={styles.hint}>
        Копия записывается в папку сразу, по мере создания. Оборванное скачивание не оставляет
        недописанный файл.
      </p>
    );
  }
  if (!supportsDirectoryPicker()) {
    return (
      <p className={styles.hint}>
        Этот браузер не позволяет выбирать папку: файл сохранится в загрузки. В Chrome и Edge папку
        можно выбрать.
      </p>
    );
  }
  return (
    <p className={styles.hint}>
      Без выбранной папки файл сохранится в загрузки (или браузер сам спросит, куда его сохранить).
    </p>
  );
}
