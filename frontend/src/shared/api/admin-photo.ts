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
  /** Шаблон, в который вставлено фото; пусто у фото без рамки */
  templateId?: string | null;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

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
  /** Шаблон, в который вставлено фото */
  templateId?: string | null;
  sortOrder?: number;
}

export interface CreatePhotoBatchItem {
  imageUrl: string;
  originalImageUrl?: string | null;
  framing?: PhotoFraming | null;
  templateId?: string | null;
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

// ——— Библиотека шаблонов рамки для фото («Наши работы») ———

/** Структуру документа ведёт фронтенд (features/photo-template); здесь он просто JSON. */
export type PhotoTemplateConfigRecord = Record<string, unknown>;

export interface AdminPhotoTemplate {
  id: string;
  name: string;
  document: PhotoTemplateConfigRecord;
  /** Доступен для вставки фото в «Наши работы» */
  isEnabled: boolean;
  /** Подставляется в форме объекта по умолчанию; основной может быть только один */
  isDefault: boolean;
  sortOrder: number;
  createdAt: string;
  updatedAt: string;
}

export type UpdatePhotoTemplateInput = Partial<
  Pick<AdminPhotoTemplate, 'name' | 'document' | 'isEnabled' | 'sortOrder'>
>;

export interface AdminPhotoTemplateFont {
  id: string;
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  url: string;
  fileName: string;
  createdAt: string;
}

export type AddPhotoTemplateFontInput = Pick<
  AdminPhotoTemplateFont,
  'family' | 'weight' | 'style' | 'url' | 'fileName'
>;

async function templateRequest<T>(
  path: string,
  init: RequestInit,
  errorMessage: string
): Promise<T> {
  const res = await apiFetch(`${API_URL}/admin/photo-template${path}`, {
    ...init,
    headers: getAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || errorMessage);
  }
  return res.json();
}

export async function getPhotoTemplates(): Promise<AdminPhotoTemplate[]> {
  return templateRequest('', {}, 'Не удалось загрузить шаблоны фото');
}

export async function createPhotoTemplate(input: {
  name: string;
  document: PhotoTemplateConfigRecord;
}): Promise<AdminPhotoTemplate> {
  return templateRequest(
    '',
    { method: 'POST', body: JSON.stringify(input) },
    'Не удалось создать шаблон'
  );
}

export async function updatePhotoTemplate(
  id: string,
  data: UpdatePhotoTemplateInput
): Promise<AdminPhotoTemplate> {
  return templateRequest(
    `/${encodeURIComponent(id)}`,
    { method: 'PUT', body: JSON.stringify(data) },
    'Не удалось сохранить шаблон'
  );
}

export async function setDefaultPhotoTemplate(id: string): Promise<AdminPhotoTemplate> {
  return templateRequest(
    `/${encodeURIComponent(id)}/default`,
    { method: 'PUT' },
    'Не удалось назначить основной шаблон'
  );
}

export async function deletePhotoTemplate(id: string): Promise<{ id: string }> {
  return templateRequest(
    `/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Не удалось удалить шаблон'
  );
}

export async function getPhotoTemplateFonts(): Promise<AdminPhotoTemplateFont[]> {
  return templateRequest('/fonts', {}, 'Не удалось загрузить шрифты');
}

export async function addPhotoTemplateFont(
  input: AddPhotoTemplateFontInput
): Promise<AdminPhotoTemplateFont> {
  return templateRequest(
    '/fonts',
    { method: 'POST', body: JSON.stringify(input) },
    'Не удалось добавить шрифт'
  );
}

export async function deletePhotoTemplateFont(id: string): Promise<{ id: string }> {
  return templateRequest(
    `/fonts/${encodeURIComponent(id)}`,
    { method: 'DELETE' },
    'Не удалось удалить шрифт'
  );
}

/** Картинка, иконка или файл шрифта шаблона. */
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
