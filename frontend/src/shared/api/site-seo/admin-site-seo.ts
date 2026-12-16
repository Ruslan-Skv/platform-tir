import { apiFetch } from '@/shared/lib/api-fetch';
import { nestMessageFromBody } from '@/shared/lib/nest-error-message';
import type { AdminSiteSeo, UpdateSiteSeo } from '@/shared/types/site-seo';

import { SITE_SEO_CACHE_TAG, toSiteSeo } from './site-seo';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

function getAdminAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('admin_token');
  const headers: HeadersInit = {};
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

/** Ответ админского API → SEO со значениями по умолчанию; без корректных полей — null. */
function toAdminSiteSeo(data: unknown): AdminSiteSeo | null {
  const current = toSiteSeo(data);
  if (!current) return null;
  return { ...current, defaults: toSiteSeo((data as AdminSiteSeo).defaults) ?? current };
}

export async function getAdminSiteSeo(): Promise<AdminSiteSeo> {
  const res = await apiFetch(`${API_URL}/admin/settings/site-seo`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить настройки');
  const result = toAdminSiteSeo(await res.json());
  if (!result) throw new Error('Не удалось загрузить настройки');
  return result;
}

export async function updateAdminSiteSeo(data: UpdateSiteSeo): Promise<AdminSiteSeo> {
  const res = await apiFetch(`${API_URL}/admin/settings/site-seo`, {
    method: 'PATCH',
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(nestMessageFromBody(err) || 'Ошибка сохранения');
  }
  const result = toAdminSiteSeo(await res.json());
  if (!result) throw new Error('Ошибка сохранения');
  return result;
}

/**
 * Сбрасывает кэш metadata главной страницы, чтобы правки сразу попали в HTML. Ответа не ждём:
 * на сохранение он не влияет.
 */
export function revalidateSiteSeoCache(): void {
  apiFetch('/api/revalidate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tags: [SITE_SEO_CACHE_TAG] }),
  }).catch((e) => console.warn('Revalidate site seo failed:', e));
}
