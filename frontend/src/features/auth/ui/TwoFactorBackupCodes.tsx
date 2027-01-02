'use client';

import React, { useState } from 'react';

import styles from './TwoFactorBackupCodes.module.css';
import { copyTextToClipboard } from './two-factor-copy';

interface Props {
  codes: string[];
  title?: string;
  description?: string;
  confirmText?: string;
  onConfirm: () => void;
  /** Требовать отметку «сохранил» перед продолжением (по умолчанию true) */
  requireAcknowledge?: boolean;
}

/** Резервные коды показываются один раз: без доступа к приложению они единственный способ войти. */
export function TwoFactorBackupCodes({
  codes,
  title = 'Сохраните резервные коды',
  description = 'Каждый код действует один раз. Они понадобятся, если телефон с приложением-аутентификатором будет недоступен. Больше мы их не покажем.',
  confirmText = 'Продолжить',
  onConfirm,
  requireAcknowledge = true,
}: Props) {
  const [copied, setCopied] = useState(false);
  const [acknowledged, setAcknowledged] = useState(!requireAcknowledge);

  const copyAll = async () => {
    const ok = await copyTextToClipboard(codes.join('\n'));
    setCopied(ok);
  };

  return (
    <section className={styles.block} aria-label={title}>
      <h3 className={styles.title}>{title}</h3>
      <p className={styles.description}>{description}</p>

      <ul className={styles.codes} aria-label="Резервные коды">
        {codes.map((codeItem) => (
          <li key={codeItem} className={styles.code}>
            <span className={styles.codeValue}>{codeItem}</span>
          </li>
        ))}
      </ul>

      <div className={styles.actions}>
        <button type="button" className={styles.secondaryButton} onClick={copyAll}>
          {copied ? 'Скопировано' : 'Скопировать все'}
        </button>
      </div>

      {requireAcknowledge && (
        <label className={styles.acknowledge}>
          <input
            type="checkbox"
            checked={acknowledged}
            onChange={(e) => setAcknowledged(e.target.checked)}
          />
          <span>Я сохранил(а) резервные коды в надёжном месте</span>
        </label>
      )}

      <button
        type="button"
        className={styles.primaryButton}
        disabled={!acknowledged}
        onClick={onConfirm}
      >
        {confirmText}
      </button>
    </section>
  );
}
