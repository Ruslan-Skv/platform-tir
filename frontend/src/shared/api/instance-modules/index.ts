import { apiFetch } from '@/shared/lib/api-fetch';
import { normalizeInstanceModules } from '@/shared/lib/instance-modules';
import { nestMessageFromBody } from '@/shared/lib/nest-error-message';
import {
  ALL_MODULES_ENABLED,
  type EffectiveInstanceModules,
  type InstanceModuleItem,
} from '@/shared/types/instance-modules';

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

function toInstanceModuleItem(data: unknown): InstanceModuleItem | null {
  if (!data || typeof data !== 'object') return null;
  const source = data as Record<string, unknown>;
  if (typeof source.code !== 'string' || typeof source.label !== 'string') return null;
  const updatedBy = source.updatedBy;
  return {
    code: source.code,
    label: source.label,
    description: typeof source.description === 'string' ? source.description : '',
    group: source.group === 'tool' ? 'tool' : 'direction',
    enabled: source.enabled !== false,
    updatedAt: typeof source.updatedAt === 'string' ? source.updatedAt : null,
    updatedBy:
      updatedBy &&
      typeof updatedBy === 'object' &&
      typeof (updatedBy as { id: unknown }).id === 'string'
        ? (updatedBy as InstanceModuleItem['updatedBy'])
        : null,
  };
}

/** Модули экземпляра с признаком включённости. */
export async function getAdminInstanceModules(): Promise<InstanceModuleItem[]> {
  const res = await apiFetch(`${API_URL}/admin/instance-modules`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить модули');
  const data: unknown = await res.json();
  const items = Array.isArray(data) ? data.map(toInstanceModuleItem).filter((i) => i !== null) : [];
  if (items.length === 0) throw new Error('Не удалось загрузить модули');
  return items;
}

export interface UpdateInstanceModuleResult {
  item: InstanceModuleItem;
  /** Состояние модулей после изменения — для сайдбара и сброса кэша страниц */
  effective: EffectiveInstanceModules;
}

export async function updateInstanceModule(input: {
  code: string;
  enabled: boolean;
}): Promise<UpdateInstanceModuleResult> {
  const res = await apiFetch(`${API_URL}/admin/instance-modules`, {
    method: 'PATCH',
    headers: { ...getAdminAuthHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify(input),
  });
  if (!res.ok) {
    const err = await res.json().catch(() => ({}));
    throw new Error(nestMessageFromBody(err) || 'Ошибка сохранения');
  }
  const data = (await res.json()) as { item?: unknown; effective?: unknown };
  const item = toInstanceModuleItem(data.item);
  if (!item) throw new Error('Ошибка сохранения');
  return {
    item,
    // Старый бэкенд не возвращает effective — считаем, что ничего не выключено
    effective: data.effective ? normalizeInstanceModules(data.effective) : ALL_MODULES_ENABLED,
  };
}

/** Выключенные модули (публичный эндпоинт) — с браузера, после входа или изменения модулей. */
export async function getPublicInstanceModules(): Promise<EffectiveInstanceModules> {
  const res = await apiFetch(`${API_URL}/site-public/modules`);
  if (!res.ok) return ALL_MODULES_ENABLED;
  return normalizeInstanceModules(await res.json());
}
