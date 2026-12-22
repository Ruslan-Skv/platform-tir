'use client';

import React from 'react';

import type { DatabaseBackupTarget } from '@/shared/api/backup/admin-backup';
import { Modal } from '@/shared/ui/Modal';

import styles from './DatabaseBackupModal.module.css';
import { DownloadBackupPanel } from './DownloadBackupPanel';
import { RestoreBackupPanel } from './RestoreBackupPanel';
import type { DatabaseBackupController } from './useDatabaseBackup';
import type { DatabaseRestoreController } from './useDatabaseRestore';

export type BackupTab = 'download' | 'restore';

const TABS: ReadonlyArray<{ id: BackupTab; label: string }> = [
  { id: 'download', label: 'Скачать копию' },
  { id: 'restore', label: 'Восстановить из файла' },
];

const TAB_ID = 'admin-backup-tab';

type DatabaseBackupModalProps = {
  isOpen: boolean;
  tab: BackupTab;
  onTabChange: (tab: BackupTab) => void;
  onClose: () => void;
  backup: DatabaseBackupController;
  restore: DatabaseRestoreController;
  /** Папка для файлов копий; null — браузер сохраняет в загрузки. */
  target: DatabaseBackupTarget | null;
  onPickTarget: () => Promise<void>;
  onClearTarget: () => void;
};

/** Окно копии базы: скачать копию на компьютер или восстановить базу из файла. */
export function DatabaseBackupModal({
  isOpen,
  tab,
  onTabChange,
  onClose,
  backup,
  restore,
  target,
  onPickTarget,
  onClearTarget,
}: DatabaseBackupModalProps) {
  const restoring = restore.state.step === 'restoring' || restore.state.step === 'safety';
  const downloading = backup.status === 'downloading';

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Копия базы данных" size="md" alignTop>
      <div className={styles.root}>
        <div className={styles.tabs} role="tablist" aria-label="Действия с копией базы данных">
          {TABS.map(({ id, label }) => (
            <button
              key={id}
              type="button"
              role="tab"
              id={`${TAB_ID}-${id}`}
              aria-selected={tab === id}
              aria-controls={`${TAB_ID}-panel`}
              className={`${styles.tab} ${tab === id ? styles.tabSelected : ''}`.trim()}
              onClick={() => onTabChange(id)}
            >
              {label}
            </button>
          ))}
        </div>
        <div role="tabpanel" id={`${TAB_ID}-panel`} aria-labelledby={`${TAB_ID}-${tab}`}>
          {tab === 'download' ? (
            <DownloadBackupPanel
              backup={backup}
              target={target}
              onPickTarget={onPickTarget}
              onClearTarget={onClearTarget}
              restoreRunning={restoring}
              onDone={onClose}
            />
          ) : (
            <RestoreBackupPanel restore={restore} target={target} downloadRunning={downloading} />
          )}
        </div>
      </div>
    </Modal>
  );
}
