'use client';

import React, { useEffect, useState } from 'react';

import {
  TwoFactorApiError,
  type TwoFactorLoginPayload,
  type TwoFactorLoginStep,
  type TwoFactorSetupInfo,
  completeTwoFactorEnrollment,
  startTwoFactorEnrollment,
  verifyTwoFactorChallenge,
} from '@/shared/api/auth/two-factor';

import { TwoFactorBackupCodes } from './TwoFactorBackupCodes';
import styles from './TwoFactorChallenge.module.css';
import { useOtpauthQr } from './useOtpauthQr';

interface Props {
  step: TwoFactorLoginStep;
  /** Сессия получена: вызывающий код сохраняет токены и завершает вход */
  onCompleted: (payload: TwoFactorLoginPayload) => void;
  /** Прервать шаг и вернуться ко вводу пароля */
  onCancel: () => void;
}

type Phase =
  | { name: 'loading' }
  | { name: 'code'; setup: TwoFactorSetupInfo | null }
  | { name: 'backupCodes'; codes: string[]; payload: TwoFactorLoginPayload };

const MIN_CODE_LENGTH = 4;

/**
 * Второй шаг входа: код из приложения-аутентификатора (или резервный код).
 * Если 2FA обязательна для роли, но ещё не настроена — здесь же проходит настройка.
 */
export function TwoFactorChallenge({ step, onCompleted, onCancel }: Props) {
  const [phase, setPhase] = useState<Phase>({ name: 'loading' });
  const [code, setCode] = useState('');
  const [error, setError] = useState<TwoFactorApiError | null>(null);
  const [busy, setBusy] = useState(false);
  const qrDataUrl = useOtpauthQr(phase.name === 'code' ? (phase.setup?.otpauthUri ?? null) : null);

  // Обязательная настройка: QR и секрет получаем один раз
  useEffect(() => {
    if (!step.enrollment) {
      setPhase({ name: 'code', setup: null });
      return undefined;
    }
    let cancelled = false;
    startTwoFactorEnrollment(step.challengeToken)
      .then((setup) => {
        if (!cancelled) setPhase({ name: 'code', setup });
      })
      .catch((err: unknown) => {
        if (cancelled) return;
        setError(
          err instanceof TwoFactorApiError
            ? err
            : new TwoFactorApiError('Ошибка подключения к серверу', 0)
        );
        setPhase({ name: 'code', setup: null });
      });
    return () => {
      cancelled = true;
    };
  }, [step]);

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = code.trim();
    if (trimmed.length < MIN_CODE_LENGTH || busy) return;
    setBusy(true);
    setError(null);
    try {
      if (step.enrollment) {
        const result = await completeTwoFactorEnrollment({
          challengeToken: step.challengeToken,
          code: trimmed,
        });
        setPhase({ name: 'backupCodes', codes: result.backupCodes ?? [], payload: result });
      } else {
        onCompleted(
          await verifyTwoFactorChallenge({ challengeToken: step.challengeToken, code: trimmed })
        );
      }
    } catch (err) {
      setError(
        err instanceof TwoFactorApiError
          ? err
          : new TwoFactorApiError('Ошибка подключения к серверу', 0)
      );
      setCode('');
    } finally {
      setBusy(false);
    }
  };

  if (phase.name === 'loading') {
    return (
      <div className={styles.block} role="status" aria-live="polite">
        <p className={styles.loading}>Подготовка…</p>
      </div>
    );
  }

  if (phase.name === 'backupCodes') {
    const { codes, payload } = phase;
    return (
      <div className={styles.block}>
        <TwoFactorBackupCodes codes={codes} onConfirm={() => onCompleted(payload)} />
      </div>
    );
  }

  const setup = phase.setup;

  return (
    <form className={styles.block} onSubmit={submit} autoComplete="off">
      {step.enrollment ? (
        <>
          <h2 className={styles.title}>Настройте двухфакторную аутентификацию</h2>
          <p className={styles.description}>
            Для вашей роли вход защищён двумя шагами. Установите приложение-аутентификатор (Google
            Authenticator, Яндекс Ключ, 1Password) и отсканируйте QR-код.
          </p>
          {setup && (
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
                <p className={styles.label}>
                  Аккаунт: <strong>{setup.accountName}</strong>
                </p>
              </div>
            </div>
          )}
          <label className={styles.label} htmlFor="two-factor-code">
            Введите код из приложения
          </label>
        </>
      ) : (
        <>
          <h2 className={styles.title}>Подтвердите вход</h2>
          <p className={styles.description}>Введите код из приложения-аутентификатора.</p>
          <p className={styles.hint}>Нет телефона под рукой? Введите резервный код.</p>
          <label className={styles.label} htmlFor="two-factor-code">
            Код подтверждения
          </label>
        </>
      )}

      <input
        id="two-factor-code"
        className={styles.codeInput}
        type="text"
        inputMode="text"
        autoComplete="one-time-code"
        value={code}
        onChange={(e) => setCode(e.target.value)}
        placeholder={
          step.enrollment ? '6 цифр из приложения' : 'Код из приложения или резервный код'
        }
        disabled={busy}
        autoFocus
        aria-invalid={error ? true : undefined}
        aria-describedby={error ? 'two-factor-error' : undefined}
      />

      {error && (
        <div id="two-factor-error" className={styles.error} role="alert">
          {error.message}
        </div>
      )}

      <button
        type="submit"
        className={styles.primaryButton}
        disabled={busy || code.trim().length < MIN_CODE_LENGTH}
      >
        {busy ? 'Проверяем…' : step.enrollment ? 'Включить и войти' : 'Подтвердить'}
      </button>

      {error ? (
        <button type="button" className={styles.secondaryButton} onClick={onCancel}>
          Войти заново
        </button>
      ) : (
        <button type="button" className={styles.linkButton} onClick={onCancel}>
          Вернуться ко входу
        </button>
      )}
    </form>
  );
}
