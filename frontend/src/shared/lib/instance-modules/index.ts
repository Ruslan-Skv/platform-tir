import {
  ALL_MODULES_ENABLED,
  type EffectiveInstanceModules,
} from '@/shared/types/instance-modules';

/** Ответ API → состояние модулей; неполный ответ (старый бэкенд) — все включены. */
export function normalizeInstanceModules(data: unknown): EffectiveInstanceModules {
  if (!data || typeof data !== 'object') return ALL_MODULES_ENABLED;
  const source = data as Record<string, unknown>;
  const list = (key: string): string[] =>
    Array.isArray(source[key]) ? source[key].filter((v): v is string => typeof v === 'string') : [];
  const disabled = list('disabled');
  if (disabled.length === 0) return ALL_MODULES_ENABLED;
  return {
    disabled,
    disabledResourceIds: list('disabledResourceIds'),
    disabledPublicPaths: list('disabledPublicPaths'),
  };
}

/** Модуль выключен на экземпляре. */
export function isModuleDisabled(
  modules: EffectiveInstanceModules | null | undefined,
  code: string
): boolean {
  return Boolean(modules?.disabled.includes(code));
}

/** Ресурс админки принадлежит выключенному модулю: id совпадает или лежит внутри «id.». */
export function isResourceDisabledByModules(
  modules: EffectiveInstanceModules | null | undefined,
  resourceId: string
): boolean {
  if (!modules || !resourceId) return false;
  return modules.disabledResourceIds.some(
    (id) => resourceId === id || resourceId.startsWith(`${id}.`)
  );
}
