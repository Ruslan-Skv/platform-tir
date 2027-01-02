'use client';

import React from 'react';

import type { TwoFactorUserState } from '@/shared/api/admin-auth-settings';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { DataTable } from '@/shared/ui/admin/DataTable';

import styles from './TwoFactorSection.module.css';
import type { useTwoFactorSection } from './hooks/useTwoFactorSection';
import { roleLabel } from './labels';

type Hook = ReturnType<typeof useTwoFactorSection>;

function userFullName(user: TwoFactorUserState): string {
  return [user.lastName, user.firstName].filter(Boolean).join(' ') || user.email;
}

function twoFactorStatus(user: TwoFactorUserState): { text: string; className: string } {
  if (user.enabled) return { text: 'Включена', className: styles.statusOn };
  if (user.setupPending) return { text: 'Настройка не завершена', className: styles.statusPending };
  if (user.requiredForRole)
    return { text: 'Нет — обязательна для роли', className: styles.statusOff };
  return { text: 'Нет', className: styles.statusMuted };
}

/** Обязательность 2FA по ролям и состояние сотрудников; сброс 2FA при утерянном телефоне. */
export function TwoFactorSection({ hook }: { hook: Hook }) {
  const { state, loading, error, draftRoles, dirty, saving, toast, resetTarget, resetting } = hook;

  if (loading && !state) {
    return (
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Двухфакторная аутентификация</h2>
        <p className={styles.loading}>Загрузка…</p>
      </section>
    );
  }

  if (error && !state) {
    return (
      <section className={styles.section}>
        <h2 className={styles.sectionTitle}>Двухфакторная аутентификация</h2>
        <p className={styles.error}>{error}</p>
      </section>
    );
  }

  if (!state) return null;

  const columns: React.ComponentProps<typeof DataTable<TwoFactorUserState>>['columns'] = [
    {
      key: 'email',
      title: 'Сотрудник',
      render: (user) => (
        <div>
          <div>{userFullName(user)}</div>
          <div className={styles.muted}>{user.email}</div>
        </div>
      ),
    },
    { key: 'role', title: 'Роль', render: (user) => roleLabel(user.role) },
    {
      key: 'enabled',
      title: '2FA',
      render: (user) => {
        const status = twoFactorStatus(user);
        return <span className={status.className}>{status.text}</span>;
      },
    },
    {
      key: 'lastUsedAt',
      title: 'Последний вход с 2FA',
      render: (user) =>
        user.lastUsedAt ? new Date(user.lastUsedAt).toLocaleDateString('ru-RU') : '—',
    },
    {
      key: 'backupCodesRemaining',
      title: 'Резервных кодов',
      render: (user) => (user.enabled ? user.backupCodesRemaining : '—'),
    },
    {
      key: 'actions',
      title: '',
      render: (user) =>
        user.enabled || user.setupPending ? (
          <button
            data-admin-mutation
            type="button"
            className={styles.linkButton}
            onClick={() => hook.requestReset(user)}
          >
            Сбросить 2FA
          </button>
        ) : null,
    },
  ];

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Двухфакторная аутентификация</h2>
      <p className={styles.sectionDescription}>
        Сотрудники выбранных ролей не смогут войти без кода из приложения-аутентификатора: при
        первом входе им будет предложено настроить 2FA.
      </p>

      <div className={styles.form}>
        <div className={styles.rolesGrid}>
          {state.roles.map((role) => (
            <label key={role} className={styles.checkboxRow}>
              <input
                type="checkbox"
                checked={draftRoles.includes(role)}
                onChange={() => hook.toggleRole(role)}
              />
              <span>{roleLabel(role)}</span>
            </label>
          ))}
        </div>
        <button
          data-admin-mutation
          type="button"
          className={styles.saveButton}
          disabled={saving || !dirty}
          onClick={() => void hook.save()}
        >
          {saving ? 'Сохранение...' : 'Сохранить'}
        </button>
      </div>

      <h3 className={styles.subTitle}>Сотрудники</h3>
      <DataTable<TwoFactorUserState>
        data={state.users}
        columns={columns}
        keyExtractor={(user) => user.userId}
        loading={loading}
        emptyMessage="Нет сотрудников с доступом к админке"
      />

      <ConfirmModal
        isOpen={resetTarget !== null}
        onClose={hook.cancelReset}
        onConfirm={() => void hook.confirmReset()}
        closeOnConfirm={false}
        confirmLoading={resetting}
        variant="danger"
        title="Сбросить двухфакторную аутентификацию?"
        message={
          resetTarget
            ? `${resetTarget.email} сможет войти без кода, пока не настроит 2FA заново. Все сессии сотрудника будут отозваны.`
            : ''
        }
        confirmText="Сбросить"
        cancelText="Отмена"
      />

      {toast && (
        <div
          className={`${styles.toast} ${toast.type === 'success' ? styles.toastSuccess : styles.toastError}`}
          role="alert"
        >
          <span className={styles.toastMessage}>{toast.message}</span>
          <button
            type="button"
            className={styles.toastClose}
            onClick={hook.dismissToast}
            aria-label="Закрыть"
          >
            ✕
          </button>
        </div>
      )}
    </section>
  );
}
