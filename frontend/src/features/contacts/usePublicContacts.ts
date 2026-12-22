'use client';

import { useQuery } from '@tanstack/react-query';

import { getPublicContacts } from '@/shared/api/contacts';

export const PUBLIC_CONTACTS_QUERY_KEY = ['contacts', 'public'] as const;

/** Контакты меняются редко — кэш живёт дольше, чем у блоков главной. */
const STALE_TIME = 5 * 60_000;
const GC_TIME = 30 * 60_000;

/**
 * Публичный блок «Контакты» (салоны с адресами, телефонами и менеджерами) для клиентских
 * блоков сайта — окошка контактов в шапке. `enabled: false` — запрос не отправляется, пока
 * данные не понадобятся (первое наведение на локацию в шапке).
 */
export function usePublicContacts(enabled = true) {
  return useQuery({
    queryKey: PUBLIC_CONTACTS_QUERY_KEY,
    queryFn: getPublicContacts,
    enabled,
    staleTime: STALE_TIME,
    gcTime: GC_TIME,
  });
}
