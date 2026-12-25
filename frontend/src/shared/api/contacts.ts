import { apiFetch } from '@/shared/lib/api-fetch';
import type {
  ContactEmployeeOption,
  ContactHoliday,
  ContactOfficeOption,
  ContactSalonInfo,
  ContactSalonInput,
  ContactsPageInfo,
  ManagersAtWorkData,
  PublicContactsData,
} from '@/shared/lib/contacts';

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

export type {
  ContactEmployeeOption,
  ContactHoliday,
  ContactOfficeOption,
  ContactSalonInfo,
  ContactSalonInput,
  ContactsPageInfo,
  ManagersAtWorkData,
  PublicContactsData,
};

export async function getPublicContacts(): Promise<PublicContactsData> {
  const res = await apiFetch(`${API_URL}/contacts`);
  if (!res.ok) throw new Error('Не удалось загрузить контакты');
  return res.json();
}

/** Кто из менеджеров сейчас на работе — сайт спрашивает заново, пока открыта страница. */
export async function getManagersAtWork(): Promise<ManagersAtWorkData> {
  const res = await apiFetch(`${API_URL}/contacts/managers-at-work`);
  if (!res.ok) throw new Error('Не удалось узнать, кто из менеджеров на работе');
  return res.json();
}

export async function getAdminContactsPage(): Promise<ContactsPageInfo> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/page`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить настройки');
  return res.json();
}

export async function updateAdminContactsPage(
  data: Partial<ContactsPageInfo>
): Promise<ContactsPageInfo> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/page`, {
    method: 'PATCH',
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка сохранения');
  }
  return res.json();
}

export async function listAdminContactSalons(): Promise<ContactSalonInfo[]> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/salons`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить салоны');
  return res.json();
}

export async function getAdminContactSalon(id: string): Promise<ContactSalonInfo> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/salons/${id}`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Салон не найден');
  return res.json();
}

export async function createAdminContactSalon(data: ContactSalonInput): Promise<ContactSalonInfo> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/salons`, {
    method: 'POST',
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка создания');
  }
  return res.json();
}

export async function updateAdminContactSalon(
  id: string,
  data: Partial<ContactSalonInput>
): Promise<ContactSalonInfo> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/salons/${id}`, {
    method: 'PATCH',
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка сохранения');
  }
  return res.json();
}

export async function deleteAdminContactSalon(id: string): Promise<void> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/salons/${id}`, {
    method: 'DELETE',
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка удаления');
  }
}

/** Загрузить фото салона или менеджера: общий эндпоинт, возвращает адрес файла. */
export async function uploadContactPhoto(file: File): Promise<{ imageUrl: string }> {
  const formData = new FormData();
  formData.append('file', file);
  const token = typeof window !== 'undefined' ? localStorage.getItem('admin_token') : null;
  const headers: HeadersInit = {};
  if (token) {
    headers['Authorization'] = `Bearer ${token}`;
  }
  const res = await apiFetch(`${API_URL}/admin/content/contacts/upload`, {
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

/** Офисы «Рабочих дней» с недельным графиком — выбрать, по какому офису работает салон. */
export async function getContactOfficeOptions(): Promise<ContactOfficeOption[]> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/offices`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить офисы');
  return res.json();
}

/** Сотрудники, которых можно привязать к менеджеру салона. */
export async function getContactEmployeeOptions(): Promise<ContactEmployeeOption[]> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/employees`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить сотрудников');
  return res.json();
}

/** Праздничные дни вперёд — в эти дни салоны закрыты. */
export async function getContactHolidays(): Promise<ContactHoliday[]> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/holidays`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить праздничные дни');
  return res.json();
}

/** Объявить праздничный день или период (для суперадмина). */
export async function createContactHoliday(data: {
  title?: string;
  dateFrom: string;
  dateTo: string;
}): Promise<ContactHoliday> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/holidays`, {
    method: 'POST',
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(data),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка добавления праздника');
  }
  return res.json();
}

/** Отменить праздничный день (для суперадмина). */
export async function deleteContactHoliday(id: string): Promise<void> {
  const res = await apiFetch(`${API_URL}/admin/content/contacts/holidays/${id}`, {
    method: 'DELETE',
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(err.message || 'Ошибка удаления праздника');
  }
}
