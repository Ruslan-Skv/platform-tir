import { apiFetch } from '@/shared/lib/api-fetch';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/**
 * Загружает картинку каталога ремонта (hero, фон карточки категории, фон этапа, фон CTA)
 * файлом на бэкенд и возвращает путь `/uploads/service-catalog/<имя>` — его сохраняем
 * в поле настройки. base64 в базу больше не пишем: страница /catalog/services
 * от встроенных картинок весила 5 МБ и открывалась секунду.
 */
export async function uploadServiceCatalogImage(file: File): Promise<{ imageUrl: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const token = typeof window !== 'undefined' ? localStorage.getItem('admin_token') : null;
  const headers: HeadersInit = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await apiFetch(`${API_URL}/admin/service-catalog/upload`, {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error((err as { message?: string }).message || 'Ошибка загрузки');
  }
  return res.json();
}
