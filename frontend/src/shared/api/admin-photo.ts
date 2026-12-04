import { apiFetch } from '@/shared/lib/api-fetch';

import type { PhotoFraming } from './photo';

const API_URL = process.env.NEXT_PUBLIC_API_URL || 'http://localhost:3001/api/v1';

/** Только авторизация — для multipart, где Content-Type задаёт браузер. */
function getBearerHeaders(): HeadersInit {
  const token = typeof window !== 'undefined' ? localStorage.getItem('admin_token') : null;
  return token ? { Authorization: `Bearer ${token}` } : {};
}

function getAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('admin_token');
  const headers: HeadersInit = { 'Content-Type': 'application/json' };
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

export interface AdminPhotoCategory {
  id: string;
  name: string;
  slug: string;
  description: string | null;
  image: string | null;
  order: number;
  _count?: { projects: number };
}

export interface AdminPhoto {
  id: string;
  projectId: string;
  imageUrl: string;
  /** Заполнено у фото, собранных в шаблоне рамки */
  framing?: PhotoFraming | null;
  originalImageUrl?: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

/** Структуру config ведёт фронтенд (features/photo-template); здесь он просто JSON. */
export type PhotoTemplateConfigRecord = Record<string, unknown>;

export type PhotoDisplayMode = 'grid' | 'masonry' | 'slider';

export interface AdminPhotoProject {
  id: string;
  categoryId: string;
  title: string;
  description: string | null;
  /** Показ на сайте «Наши работы» */
  publishedAt?: string;
  displayMode: PhotoDisplayMode;
  /** После миграции всегда есть; до обновления бэкенда может отсутствовать. */
  displayModeMobile?: PhotoDisplayMode;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
  category?: { id: string; name: string; slug: string };
  photos: AdminPhoto[];
}

export interface CreatePhotoCategoryDto {
  name: string;
  slug: string;
  description?: string;
  image?: string;
  order?: number;
}

export interface CreatePhotoProjectDto {
  categoryId: string;
  title: string;
  description?: string;
  /** ISO 8601; не задано — сервер подставит текущий момент */
  publishedAt?: string;
  displayMode?: PhotoDisplayMode;
  displayModeMobile?: PhotoDisplayMode;
  sortOrder?: number;
}

export interface CreatePhotoDto {
  projectId: string;
  imageUrl: string;
  /** Оригинал снимка и параметры кадра — у фото в рамке шаблона */
  originalImageUrl?: string;
  framing?: PhotoFraming;
  sortOrder?: number;
}

export interface CreatePhotoBatchItem {
  imageUrl: string;
  originalImageUrl?: string | null;
  framing?: PhotoFraming | null;
}

/**
 * Кадр в рамке шаблона + оригинал снимка одним запросом.
 * replaceUrl — прежний кадр пересобранного фото: сервер удалит его, если на него никто не ссылается.
 */
export async function uploadFramedPhoto(input: {
  framed: Blob;
  original?: File | null;
  framing: PhotoFraming;
  replaceUrl?: string | null;
}): Promise<{ imageUrl: string; originalImageUrl: string | null }> {
  const formData = new FormData();
  formData.append('framed', input.framed, 'framed.jpg');
  if (input.original) formData.append('original', input.original, input.original.name);
  formData.append('framing', JSON.stringify(input.framing));
  if (input.replaceUrl) formData.append('replaceUrl', input.replaceUrl);
  const res = await apiFetch(`${API_URL}/admin/photo/upload-framed`, {
    method: 'POST',
    headers: getBearerHeaders(),
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка загрузки фото');
  }
  return res.json();
}

export async function uploadPhoto(file: File): Promise<{ imageUrl: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const token = typeof window !== 'undefined' ? localStorage.getItem('admin_token') : null;
  const headers: HeadersInit = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await apiFetch(`${API_URL}/admin/photo/upload`, {
    method: 'POST',
    headers,
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка загрузки');
  }
  return res.json();
}

export async function getAdminPhotoCategories(): Promise<AdminPhotoCategory[]> {
  const res = await apiFetch(`${API_URL}/admin/photo/categories`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить категории');
  return res.json();
}

export async function createPhotoCategory(dto: CreatePhotoCategoryDto) {
  const res = await apiFetch(`${API_URL}/admin/photo/categories`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(dto),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка создания');
  }
  return res.json();
}

export async function updatePhotoCategory(id: string, data: Partial<CreatePhotoCategoryDto>) {
  const res = await apiFetch(`${API_URL}/admin/photo/categories/${id}`, {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Ошибка обновления');
  return res.json();
}

export async function deletePhotoCategory(id: string) {
  const res = await apiFetch(`${API_URL}/admin/photo/categories/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Ошибка удаления');
}

export async function getAdminProjects(params?: {
  categoryId?: string;
  categorySlug?: string;
  page?: number;
  limit?: number;
}): Promise<{
  data: AdminPhotoProject[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const searchParams = new URLSearchParams();
  if (params?.categoryId) searchParams.set('categoryId', params.categoryId);
  if (params?.categorySlug) searchParams.set('categorySlug', params.categorySlug);
  if (params?.page) searchParams.set('page', String(params.page));
  if (params?.limit) searchParams.set('limit', String(params.limit));

  const res = await apiFetch(`${API_URL}/admin/photo/projects?${searchParams}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить объекты');
  return res.json();
}

export async function createPhotoProject(dto: CreatePhotoProjectDto) {
  const res = await apiFetch(`${API_URL}/admin/photo/projects`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(dto),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка создания');
  }
  return res.json();
}

export async function getAdminProject(id: string): Promise<AdminPhotoProject> {
  const res = await apiFetch(`${API_URL}/admin/photo/projects/${id}`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить объект');
  return res.json();
}

export async function updatePhotoProject(id: string, data: Partial<CreatePhotoProjectDto>) {
  const res = await apiFetch(`${API_URL}/admin/photo/projects/${id}`, {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Ошибка обновления');
  return res.json();
}

export async function deletePhotoProject(id: string) {
  const res = await apiFetch(`${API_URL}/admin/photo/projects/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Ошибка удаления');
}

/** Строка — прежний формат (только URL), объект — фото в рамке с оригиналом и параметрами кадра. */
export async function createPhotos(
  projectId: string,
  items: ReadonlyArray<CreatePhotoBatchItem | string>
) {
  const photos = items.map((item) => (typeof item === 'string' ? { imageUrl: item } : item));
  const res = await apiFetch(`${API_URL}/admin/photo/photos/batch`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify({ projectId, photos }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка добавления фото');
  }
  return res.json();
}

export async function createPhoto(dto: CreatePhotoDto) {
  const res = await apiFetch(`${API_URL}/admin/photo/photos`, {
    method: 'POST',
    headers: getAuthHeaders(),
    body: JSON.stringify(dto),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка создания');
  }
  return res.json();
}

export async function updatePhoto(id: string, data: Partial<CreatePhotoDto>) {
  const res = await apiFetch(`${API_URL}/admin/photo/photos/${id}`, {
    method: 'PATCH',
    headers: getAuthHeaders(),
    body: JSON.stringify(data),
  });
  if (!res.ok) throw new Error('Ошибка обновления');
  return res.json();
}

export async function deletePhoto(id: string) {
  const res = await apiFetch(`${API_URL}/admin/photo/photos/${id}`, {
    method: 'DELETE',
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Ошибка удаления');
}

// ——— Шаблон рамки для фото («Наши работы») ———

export async function getPhotoTemplateConfig(): Promise<{
  config: PhotoTemplateConfigRecord | null;
  updatedAt: string | null;
}> {
  const res = await apiFetch(`${API_URL}/admin/photo-template`, {
    headers: getAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить шаблон рамки');
  return res.json();
}

export async function savePhotoTemplateConfig(
  config: PhotoTemplateConfigRecord
): Promise<{ config: PhotoTemplateConfigRecord; updatedAt: string }> {
  const res = await apiFetch(`${API_URL}/admin/photo-template`, {
    method: 'PUT',
    headers: getAuthHeaders(),
    body: JSON.stringify({ config }),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Не удалось сохранить шаблон');
  }
  return res.json();
}

/** PNG-макет, картинка зоны или файл шрифта. */
export async function uploadPhotoTemplateAsset(file: File): Promise<{ url: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const res = await apiFetch(`${API_URL}/admin/photo-template/assets`, {
    method: 'POST',
    headers: getBearerHeaders(),
    body: formData,
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка загрузки файла');
  }
  return res.json();
}
