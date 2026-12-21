'use client';

import { ArrowDownTrayIcon, CheckIcon, ExclamationTriangleIcon } from '@heroicons/react/24/outline';

import React from 'react';

import { Button } from '@/shared/ui/Button';
import { Modal } from '@/shared/ui/Modal';

import styles from './DatabaseBackupButton.module.css';
import { useDatabaseBackup } from './useDatabaseBackup';

type DatabaseBackupButtonProps = {
  /** Класс кнопки (стиль iconButton шапки админки). */
  className?: string;
  iconClassName?: string;
};

const numberFormat = new Intl.NumberFormat('ru-RU', { maximumFractionDigits: 1 });

function formatSize(bytes: number): string {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} КБ`;
  return `${numberFormat.format(bytes / (1024 * 1024))} МБ`;
}

/**
 * Кнопка в шапке админки — скачать копию всей базы (SQL-дамп) на компьютер.
 * Ставится только суперадмину: в дампе все данные сайта.
 * Пока дамп создаётся — показывает объём, повторное нажатие отменяет скачивание.
 */
export function DatabaseBackupButton({ className, iconClassName }: DatabaseBackupButtonProps = {}) {
  const { status, receivedBytes, savedFileName, errorMessage, download, cancel, dismissError } =
    useDatabaseBackup();
  const isDownloading = status === 'downloading';
  const size = formatSize(receivedBytes);

  const title =
    status === 'downloading'
      ? `Создаётся копия базы данных (${size}). Нажмите, чтобы отменить`
      : status === 'saved'
        ? `Копия скачана: ${savedFileName}`
        : status === 'error'
          ? 'Не удалось скачать копию базы данных'
          : 'Скачать копию базы данных (.sql)';

  return (
    <>
      <span className={styles.host}>
        <button
          type="button"
          className={className}
          onClick={isDownloading ? cancel : () => void download()}
          title={title}
          aria-label={title}
          aria-busy={isDownloading || undefined}
        >
          {isDownloading ? (
            <span className={styles.spinner} aria-hidden />
          ) : status === 'saved' ? (
            <CheckIcon className={`${iconClassName ?? ''} ${styles.successIcon}`} aria-hidden />
          ) : status === 'error' ? (
            <ExclamationTriangleIcon
              className={`${iconClassName ?? ''} ${styles.errorIcon}`}
              aria-hidden
            />
          ) : (
            <ArrowDownTrayIcon className={iconClassName} aria-hidden />
          )}
        </button>
        {isDownloading && <span className={styles.size}>{size}</span>}
      </span>

      <Modal
        isOpen={status === 'error'}
        onClose={dismissError}
        title="Не удалось скачать копию базы данных"
        size="sm"
      >
        <div className={styles.errorBody}>
          <p className={styles.errorText}>{errorMessage}</p>
          <Button variant="primary" onClick={dismissError}>
            Закрыть
          </Button>
        </div>
      </Modal>
    </>
  );
}
