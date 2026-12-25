'use client';

import { useQuery } from '@tanstack/react-query';

import { getManagersAtWork } from '@/shared/api/contacts';

export const MANAGERS_AT_WORK_QUERY_KEY = ['contacts', 'managers-at-work'] as const;

/** Как часто уточняем, кто из менеджеров открыл или завершил рабочий день. */
const REFETCH_INTERVAL_MS = 60_000;
const STALE_TIME = 20_000;
const GC_TIME = 30 * 60_000;

/**
 * Рабочие дни менеджеров на сейчас — для кружков у имён на сайте. Кружки рисуются сразу по тем
 * данным, что пришли со страницей или окошком контактов, а пока страница открыта — уточняются:
 * менеджер может открыть или завершить день в любой момент. Все кружки делят один запрос;
 * `enabled: false` — запрос не отправляется, пока кружков на странице нет.
 */
export function useManagersAtWork(enabled = true) {
  return useQuery({
    queryKey: MANAGERS_AT_WORK_QUERY_KEY,
    queryFn: getManagersAtWork,
    enabled,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
    refetchInterval: REFETCH_INTERVAL_MS,
  });
}
