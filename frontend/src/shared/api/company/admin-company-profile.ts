import { apiFetch } from '@/shared/lib/api-fetch';
import { nestMessageFromBody } from '@/shared/lib/nest-error-message';
import type { AdminCompanyProfile, UpdateCompanyProfile } from '@/shared/types/company-profile';

import { COMPANY_PROFILE_CACHE_TAG, toCompanyProfile } from './company-profile';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** Максимальный размер логотипа или иконки — как в бэкенде (5 МБ). */
export const COMPANY_IMAGE_MAX_BYTES = 5 * 1024 * 1024;

function getAdminAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return {};
  const token = localStorage.getItem('admin_token');
  const headers: HeadersInit = {};
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

/** Ответ админского API → профиль; без обязательных полей — null. */
function toAdminCompanyProfile(data: unknown): AdminCompanyProfile | null {
  const profile = toCompanyProfile(data);
  if (!profile) return null;
  const source = data as Record<string, unknown>;
  const updatedBy = source.updatedBy;
  return {
    ...profile,
    configuredDomain: typeof source.configuredDomain === 'string' ? source.configuredDomain : '',
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : '',
    updatedBy:
      updatedBy &&
      typeof updatedBy === 'object' &&
      typeof (updatedBy as { id: unknown }).id === 'string'
        ? (updatedBy as AdminCompanyProfile['updatedBy'])
        : null,
  };
}

export async function getAdminCompanyProfile(): Promise<AdminCompanyProfile> {
  const res = await apiFetch(`${API_URL}/admin/company-profile`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить профиль компании');
  const result = toAdminCompanyProfile(await res.json());
  if (!result) throw new Error('Не удалось загрузить профиль компании');
  return result;
}

export async function updateAdminCompanyProfile(
  data: UpdateCompanyProfile
): Promise<AdminCompanyProfile> {
  const res = await apiFetch(`${API_URL}/admin/company-profile`, {
    method: 'PATCH',
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(nestMessageFromBody(err) || 'Ошибка сохранения');
  }
  const result = toAdminCompanyProfile(await res.json());
  if (!result) throw new Error('Ошибка сохранения');
  return result;
}

/** Загружает логотип или иконку и возвращает её адрес (/uploads/company/...). */
export async function uploadCompanyImage(file: File): Promise<string> {
  if (file.size > COMPANY_IMAGE_MAX_BYTES) {
    throw new Error('Файл больше 5 МБ');
  }
  const formData = new FormData();
  formData.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(`${API_URL}/admin/company-profile/upload`, {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(nestMessageFromBody(err) || 'Ошибка загрузки файла');
  }
  const data = (await res.json()) as { imageUrl?: unknown };
  if (typeof data.imageUrl !== 'string' || !data.imageUrl) {
    throw new Error('Ошибка загрузки файла');
  }
  return data.imageUrl;
}

/**
 * Сбрасывает кэш профиля, чтобы название, логотип и иконки сразу попали в metadata, manifest
 * и JSON-LD. Ответа не ждём: на сохранение он не влияет.
 */
export function revalidateCompanyProfileCache(): void {
  apiFetch('/api/revalidate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ tags: [COMPANY_PROFILE_CACHE_TAG] }),
  }).catch((e) => console.warn('Revalidate company profile failed:', e));
}
