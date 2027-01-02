'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  type LoginEvent,
  type LoginEventMethod,
  getAdminLoginEvents,
} from '@/shared/api/admin-auth-settings';

const PAGE_SIZE = 25;

export type LoginEventsFilters = {
  search: string;
  result: 'all' | 'success' | 'failed';
  method: '' | LoginEventMethod;
};

const EMPTY_FILTERS: LoginEventsFilters = { search: '', result: 'all', method: '' };

/** Журнал попыток входа: фильтры применяются по кнопке, пагинация — на сервере. */
export function useLoginEventsSection() {
  const [draft, setDraft] = useState<LoginEventsFilters>(EMPTY_FILTERS);
  const [applied, setApplied] = useState<LoginEventsFilters>(EMPTY_FILTERS);
  const [page, setPage] = useState(1);
  const [items, setItems] = useState<LoginEvent[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const response = await getAdminLoginEvents({
        page,
        pageSize: PAGE_SIZE,
        search: applied.search || undefined,
        success: applied.result === 'all' ? undefined : applied.result === 'success',
        method: applied.method || undefined,
      });
      setItems(response.items);
      setTotal(response.total);
      setError('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки');
    } finally {
      setLoading(false);
    }
  }, [page, applied]);

  useEffect(() => {
    void load();
  }, [load]);

  const applyFilters = () => {
    setPage(1);
    setApplied({ ...draft });
  };

  const resetFilters = () => {
    setDraft(EMPTY_FILTERS);
    setPage(1);
    setApplied(EMPTY_FILTERS);
  };

  return {
    draft,
    applied,
    page,
    pageSize: PAGE_SIZE,
    items,
    total,
    loading,
    error,
    setDraft,
    setPage,
    applyFilters,
    resetFilters,
  };
}
