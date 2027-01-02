'use client';

import React from 'react';

import type { LoginEvent, LoginEventMethod } from '@/shared/api/admin-auth-settings';
import { DataTable } from '@/shared/ui/admin/DataTable';

import styles from './LoginEventsSection.module.css';
import type { useLoginEventsSection } from './hooks/useLoginEventsSection';
import { LOGIN_METHOD_LABELS, formatLoginDateTime, loginEventOutcome } from './labels';

type Hook = ReturnType<typeof useLoginEventsSection>;

const METHOD_OPTIONS: Array<{ value: '' | LoginEventMethod; label: string }> = [
  { value: '', label: 'Любой способ' },
  ...Object.entries(LOGIN_METHOD_LABELS).map(([value, label]) => ({
    value: value as LoginEventMethod,
    label,
  })),
];

interface Props {
  hook: Hook;
  /** Срок хранения записей в днях (показывается в описании) */
  retentionDays?: number;
}

/** Журнал попыток входа: пароль, регистрация, OAuth и шаг 2FA — с фильтрами и пагинацией. */
export function LoginEventsSection({ hook, retentionDays }: Props) {
  const { draft, items, total, page, pageSize, loading, error, applied } = hook;

  const columns: React.ComponentProps<typeof DataTable<LoginEvent>>['columns'] = [
    {
      key: 'createdAt',
      title: 'Когда',
      render: (event) => formatLoginDateTime(event.createdAt),
    },
    {
      key: 'email',
      title: 'Email',
      render: (event) => <span className={styles.email}>{event.email || '—'}</span>,
    },
    { key: 'method', title: 'Способ', render: (event) => LOGIN_METHOD_LABELS[event.method] },
    {
      key: 'success',
      title: 'Результат',
      render: (event) => (
        <span className={event.success ? styles.statusOn : styles.statusOff}>
          {loginEventOutcome(event)}
          {event.twoFactor && <span className={styles.badge}>2FA</span>}
        </span>
      ),
    },
    { key: 'ip', title: 'IP', render: (event) => event.ip || '—' },
    {
      key: 'userAgent',
      title: 'Устройство',
      render: (event) => (
        <span className={styles.userAgent} title={event.userAgent ?? undefined}>
          {event.userAgent || '—'}
        </span>
      ),
    },
  ];

  return (
    <section className={styles.section}>
      <h2 className={styles.sectionTitle}>Журнал входов</h2>
      <p className={styles.sectionDescription}>
        Успешные и неудачные попытки входа: пароль, регистрация, внешние сервисы и шаг двухфакторной
        аутентификации.
        {retentionDays ? ` Записи хранятся ${retentionDays} дней.` : ''}
      </p>

      <form
        className={styles.filters}
        onSubmit={(e) => {
          e.preventDefault();
          hook.applyFilters();
        }}
      >
        <input
          type="search"
          className={styles.searchInput}
          placeholder="Email или id пользователя"
          value={draft.search}
          onChange={(e) => hook.setDraft((current) => ({ ...current, search: e.target.value }))}
          aria-label="Поиск по email"
        />
        <select
          className={styles.select}
          value={draft.result}
          onChange={(e) =>
            hook.setDraft((current) => ({
              ...current,
              result: e.target.value as typeof current.result,
            }))
          }
          aria-label="Результат"
        >
          <option value="all">Все попытки</option>
          <option value="success">Успешные</option>
          <option value="failed">Неудачные</option>
        </select>
        <select
          className={styles.select}
          value={draft.method}
          onChange={(e) =>
            hook.setDraft((current) => ({
              ...current,
              method: e.target.value as typeof current.method,
            }))
          }
          aria-label="Способ входа"
        >
          {METHOD_OPTIONS.map((option) => (
            <option key={option.value} value={option.value}>
              {option.label}
            </option>
          ))}
        </select>
        <button data-admin-mutation type="submit" className={styles.applyButton}>
          Применить
        </button>
        {hasActiveFilters(applied) && (
          <button
            data-admin-mutation
            type="button"
            className={styles.resetButton}
            onClick={hook.resetFilters}
          >
            Сбросить
          </button>
        )}
      </form>

      {error && (
        <p className={styles.error} role="alert">
          {error}
        </p>
      )}

      <DataTable<LoginEvent>
        data={items}
        columns={columns}
        keyExtractor={(event) => event.id}
        loading={loading}
        emptyMessage="Попыток входа не найдено"
        serverSidePagination
        pagination={{ page, limit: pageSize, total, onPageChange: hook.setPage }}
      />
    </section>
  );
}

function hasActiveFilters(filters: { search: string; result: string; method: string }): boolean {
  return filters.search.trim() !== '' || filters.result !== 'all' || filters.method !== '';
}
