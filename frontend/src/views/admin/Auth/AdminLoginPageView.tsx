'use client';

import { EyeIcon, EyeSlashIcon, MoonIcon, SunIcon } from '@heroicons/react/24/outline';

import { useEffect, useState } from 'react';

import Link from 'next/link';
import { useRouter } from 'next/navigation';

import { TwoFactorChallenge, useAuth } from '@/features/auth';
import { useTheme } from '@/features/theme';
import type { TwoFactorLoginPayload, TwoFactorLoginStep } from '@/shared/api/auth/two-factor';
import { resolveAdminHomePathForRole } from '@/shared/config/admin-resources';
import { AdminPlatformBrand } from '@/shared/ui/AdminPlatformBrand';

import styles from './AdminLoginPage.module.css';

export function AdminLoginPageView() {
  const router = useRouter();
  const { login, completeLogin, isAuthenticated, isLoading, user } = useAuth();
  const { isDarkTheme, toggleTheme } = useTheme();
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [error, setError] = useState('');
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [showPassword, setShowPassword] = useState(false);
  // Пароль принят, нужно подтвердить (или настроить) двухфакторную аутентификацию
  const [twoFactorStep, setTwoFactorStep] = useState<TwoFactorLoginStep | null>(null);
  // Redirect if already authenticated
  useEffect(() => {
    if (!isLoading && isAuthenticated) {
      router.replace(resolveAdminHomePathForRole(user?.role));
    }
  }, [isAuthenticated, isLoading, router, user?.role]);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setIsSubmitting(true);

    const result = await login(email, password);

    if (result.success) {
      const savedUser = localStorage.getItem('admin_user');
      let role = user?.role;
      if (savedUser) {
        try {
          role = JSON.parse(savedUser).role ?? role;
        } catch {
          // ignore
        }
      }
      router.replace(resolveAdminHomePathForRole(role));
    } else if (result.twoFactor) {
      setPassword('');
      setTwoFactorStep(result.twoFactor);
    } else {
      setError(result.error || 'Ошибка входа');
    }

    setIsSubmitting(false);
  };

  const handleTwoFactorCompleted = (payload: TwoFactorLoginPayload) => {
    const result = completeLogin(payload);
    if (result.success) {
      router.replace(resolveAdminHomePathForRole(payload.user.role));
      return;
    }
    setTwoFactorStep(null);
    setError(result.error || 'Ошибка входа');
  };

  if (isLoading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Загрузка...</div>
      </div>
    );
  }

  if (twoFactorStep) {
    return (
      <div className={`${styles.container} ${styles.adminThemeScope}`}>
        <div className={styles.loginPanel} role="dialog" aria-labelledby="admin-login-title">
          <h1 id="admin-login-title" className={styles.loginPanelTitle}>
            Вход в цифровую платформу
          </h1>
          <div className={styles.loginCard}>
            <div className={styles.logo}>
              <AdminPlatformBrand size="login" />
            </div>
            <TwoFactorChallenge
              step={twoFactorStep}
              onCompleted={handleTwoFactorCompleted}
              onCancel={() => setTwoFactorStep(null)}
            />
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className={`${styles.container} ${styles.adminThemeScope}`}>
      <button
        type="button"
        onClick={toggleTheme}
        className={styles.themeToggle}
        title={isDarkTheme ? 'Светлая тема' : 'Тёмная тема'}
        aria-label={isDarkTheme ? 'Светлая тема' : 'Тёмная тема'}
      >
        {isDarkTheme ? (
          <SunIcon className={styles.themeIcon} />
        ) : (
          <MoonIcon className={styles.themeIcon} />
        )}
      </button>
      {/* Без Headless Dialog: иначе scroll-lock на html ломает ползунок на Windows. */}
      <div className={styles.loginPanel} role="dialog" aria-labelledby="admin-login-title">
        <h1 id="admin-login-title" className={styles.loginPanelTitle}>
          Вход в цифровую платформу
        </h1>
        <div className={styles.loginCard}>
          <div className={styles.logo}>
            <AdminPlatformBrand size="login" />
          </div>

          <form onSubmit={handleSubmit} className={styles.form} autoComplete="off">
            {error && <div className={styles.error}>{error}</div>}

            <div className={styles.formGroup}>
              <label htmlFor="email">Email</label>
              <input
                type="email"
                id="email"
                name="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="admin@example.com"
                required
                autoComplete="off"
                className={styles.input}
              />
            </div>

            <div className={styles.formGroup}>
              <label htmlFor="password">Пароль</label>
              <div className={styles.passwordWrap}>
                <input
                  type={showPassword ? 'text' : 'password'}
                  id="password"
                  name="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  required
                  autoComplete="off"
                  className={`${styles.input} ${styles.inputWithToggle}`}
                />
                <button
                  type="button"
                  className={styles.passwordToggle}
                  onClick={() => setShowPassword((v) => !v)}
                  tabIndex={-1}
                  aria-label={showPassword ? 'Скрыть пароль' : 'Показать пароль'}
                  title={showPassword ? 'Скрыть' : 'Показать'}
                >
                  {showPassword ? (
                    <EyeSlashIcon className={styles.passwordToggleIcon} aria-hidden />
                  ) : (
                    <EyeIcon className={styles.passwordToggleIcon} aria-hidden />
                  )}
                </button>
              </div>
            </div>

            <button type="submit" disabled={isSubmitting} className={styles.submitButton}>
              {isSubmitting ? 'Вход...' : 'Войти'}
            </button>
          </form>

          <div className={styles.footer}>
            <p className={styles.hint}>
              Пароль в приложении не хранится: если поля заполняются сами — это браузер (сохранённые
              логины). На чужом ПК отключите автозаполнение для этого сайта в настройках браузера.
            </p>
            <p className={styles.hint}>
              Регистрировались через Яндекс? Задайте пароль через{' '}
              <Link href="/forgot-password" className={styles.inlineLink}>
                восстановление пароля
              </Link>{' '}
              на сайте, затем войдите сюда с email и новым паролем.
            </p>
            <Link href="/" className={styles.backLink}>
              ← Вернуться на сайт
            </Link>
          </div>
        </div>
      </div>
    </div>
  );
}
