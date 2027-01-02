'use client';

import React, { useCallback, useEffect, useState } from 'react';

import {
  TwoFactorApiError,
  type TwoFactorSetupInfo,
  type TwoFactorStatus,
  confirmTwoFactorSetup,
  disableTwoFactor,
  getTwoFactorStatus,
  regenerateTwoFactorBackupCodes,
  startTwoFactorSetup,
} from '@/shared/api/auth/two-factor';

import { TwoFactorBackupCodes } from './TwoFactorBackupCodes';
import styles from './TwoFactorSettings.module.css';
import { useOtpauthQr } from './useOtpauthQr';

const MIN_CODE_LENGTH = 4;

type Action = 'disable' | 'regenerate';

function toApiError(err: unknown): TwoFactorApiError {
  return err instanceof TwoFactorApiError
    ? err
    : new TwoFactorApiError('Ошибка подключения к серверу', 0);
}

/** Управление своей двухфакторной аутентификацией: подключить, перевыпустить резервные коды, отключить. */
export function TwoFactorSettings() {
  const [status, setStatus] = useState<TwoFactorStatus | null>(null);
  const [loadError, setLoadError] = useState('');
  const [setup, setSetup] = useState<TwoFactorSetupInfo | null>(null);
  const [backupCodes, setBackupCodes] = useState<string[] | null>(null);
  const [action, setAction] = useState<Action | null>(null);
  const [code, setCode] = useState('');
  const [error, setError] = useState<TwoFactorApiError | null>(null);
  const [notice, setNotice] = useState('');
  const [busy, setBusy] = useState(false);
  const qrDataUrl = useOtpauthQr(setup?.otpauthUri ?? null);

  const load = useCallback(async () => {
    try {
      setStatus(await getTwoFactorStatus());
      setLoadError('');
    } catch (err) {
      setLoadError(toApiError(err).message);
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const beginSetup = async () => {
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      setSetup(await startTwoFactorSetup());
    } catch (err) {
      setError(toApiError(err));
    } finally {
      setBusy(false);
    }
  };

  const submitSetup = async (e: React.FormEvent) => {
    e.preventDefault();
    if (code.trim().length < MIN_CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      const result = await confirmTwoFactorSetup(code.trim());
      setBackupCodes(result.backupCodes);
      setSetup(null);
      setCode('');
      await load();
    } catch (err) {
      setError(toApiError(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const submitAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!action || code.trim().length < MIN_CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    setNotice('');
    try {
      if (action === 'disable') {
        await disableTwoFactor(code.trim());
        setNotice('Двухфакторная аутентификация отключена.');
      } else {
        setBackupCodes((await regenerateTwoFactorBackupCodes(code.trim())).backupCodes);
      }
      setAction(null);
      setCode('');
      await load();
    } catch (err) {
      setError(toApiError(err));
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  const closeCodes = () => {
    setBackupCodes(null);
    setNotice('Резервные коды обновлены.');
  };

  const startAction = (next: Action) => {
    setAction(next);
    setCode('');
    setError(null);
    setNotice('');
  };

  if (backupCodes) {
    return (
      <section className={styles.block} aria-label="Новые резервные коды">
        <TwoFactorBackupCodes
          codes={backupCodes}
          title="Новые резервные коды"
          description="Прежние коды больше не действуют. Сохраните новый комплект — он действителен, пока телефон с приложением недоступен."
          confirmText="Готово"
          onConfirm={closeCodes}
        />
      </section>
    );
  }

  if (setup) {
    return (
      <form className={styles.block} onSubmit={submitSetup} autoComplete="off">
        <h3 className={styles.title}>Подключение двухфакторной аутентификации</h3>
        <p className={styles.description}>
          Отсканируйте QR-код приложением-аутентификатором (Google Authenticator, Яндекс Ключ,
          1Password) и введите код из него.
        </p>
        <div className={styles.setup}>
          <div className={styles.qr}>
            {qrDataUrl ? (
              <img
                src={qrDataUrl}
                alt="QR-код для приложения-аутентификатора"
                width={220}
                height={220}
              />
            ) : (
              <div className={styles.qrPlaceholder} aria-hidden />
            )}
          </div>
          <div className={styles.setupDetails}>
            <p className={styles.label}>Не получается отсканировать? Введите ключ вручную:</p>
            <p className={styles.manualKey}>{setup.manualKey}</p>
          </div>
        </div>
        <label className={styles.label} htmlFor="two-factor-setup-code">
          Код из приложения
        </label>
        <input
          id="two-factor-setup-code"
          className={styles.codeInput}
          type="text"
          autoComplete="one-time-code"
          value={code}
          onChange={(e) => setCode(e.target.value)}
          placeholder="6 цифр"
          disabled={busy}
          autoFocus
          aria-invalid={error ? true : undefined}
        />
        {error && (
          <div className={styles.error} role="alert">
            {error.message}
          </div>
        )}
        <div className={styles.actions}>
          <button
            type="submit"
            className={styles.primaryButton}
            disabled={busy || code.trim().length < MIN_CODE_LENGTH}
          >
            {busy ? 'Проверяем…' : 'Включить'}
          </button>
          <button type="button" className={styles.secondaryButton} onClick={() => setSetup(null)}>
            Отмена
          </button>
        </div>
      </form>
    );
  }

  if (loadError && !status) {
    return (
      <section className={styles.block}>
        <div className={styles.error} role="alert">
          {loadError}
        </div>
        <button type="button" className={styles.secondaryButton} onClick={() => void load()}>
          Повторить
        </button>
      </section>
    );
  }

  if (!status) {
    return (
      <section className={styles.block} role="status" aria-live="polite">
        <p className={styles.description}>Загрузка…</p>
      </section>
    );
  }

  const enabledAt = status.enabledAt
    ? new Date(status.enabledAt).toLocaleDateString('ru-RU')
    : null;

  return (
    <section className={styles.block} aria-label="Двухфакторная аутентификация">
      <div className={styles.card}>
        <div className={styles.cardHeader}>
          <h3 className={styles.title}>Двухфакторная аутентификация</h3>
          {status.requiredForRole && (
            <span className={styles.badge}>Обязательна для вашей роли</span>
          )}
        </div>
        {status.enabled ? (
          <>
            <p className={styles.description}>
              Включена{enabledAt ? ` с ${enabledAt}` : ''}. При входе запрашивается код из
              приложения-аутентификатора.
            </p>
            <p className={styles.description}>
              Резервных кодов осталось: <strong>{status.backupCodesRemaining}</strong>
            </p>
          </>
        ) : (
          <p className={styles.description}>
            {status.setupPending
              ? 'Настройка начата, но не подтверждена кодом из приложения.'
              : 'При входе достаточно пароля. Подключите второй шаг, чтобы защитить аккаунт.'}
          </p>
        )}
        {notice && (
          <p className={styles.notice} role="status">
            {notice}
          </p>
        )}
      </div>

      {action ? (
        <form className={styles.card} onSubmit={submitAction} autoComplete="off">
          <p className={styles.description}>
            {action === 'disable'
              ? 'Чтобы отключить, введите действующий код из приложения или резервный код.'
              : 'Чтобы выпустить новые коды, введите код из приложения. Прежние резервные коды перестанут действовать.'}
          </p>
          <label className={styles.label} htmlFor="two-factor-action-code">
            Код подтверждения
          </label>
          <input
            id="two-factor-action-code"
            className={styles.codeInput}
            type="text"
            autoComplete="one-time-code"
            value={code}
            onChange={(e) => setCode(e.target.value)}
            placeholder="Код из приложения или резервный код"
            disabled={busy}
            autoFocus
            aria-invalid={error ? true : undefined}
          />
          {error && (
            <div className={styles.error} role="alert">
              {error.message}
            </div>
          )}
          <div className={styles.actions}>
            <button
              type="submit"
              className={action === 'disable' ? styles.dangerButton : styles.primaryButton}
              disabled={busy || code.trim().length < MIN_CODE_LENGTH}
            >
              {busy ? 'Проверяем…' : action === 'disable' ? 'Отключить' : 'Выпустить коды'}
            </button>
            <button
              type="button"
              className={styles.secondaryButton}
              onClick={() => setAction(null)}
            >
              Отмена
            </button>
          </div>
        </form>
      ) : (
        <div className={styles.actions}>
          {!status.enabled && (
            <button
              type="button"
              className={styles.primaryButton}
              disabled={busy}
              onClick={() => void beginSetup()}
            >
              {status.setupPending ? 'Продолжить подключение' : 'Подключить'}
            </button>
          )}
          {status.enabled && (
            <>
              <button
                type="button"
                className={styles.secondaryButton}
                onClick={() => startAction('regenerate')}
              >
                Новые резервные коды
              </button>
              <button
                type="button"
                className={styles.dangerOutlineButton}
                onClick={() => startAction('disable')}
              >
                Отключить
              </button>
            </>
          )}
        </div>
      )}
      {error && !action && !setup && (
        <div className={styles.error} role="alert">
          {error.message}
        </div>
      )}
    </section>
  );
}
