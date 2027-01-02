/** Группа модуля: направление — раздел публичного сайта, инструмент — раздел только админки. */
export type InstanceModuleGroup = 'direction' | 'tool';

/** Модуль экземпляра (GET/PATCH /admin/instance-modules). */
export interface InstanceModuleItem {
  code: string;
  label: string;
  description: string;
  group: InstanceModuleGroup;
  enabled: boolean;
  updatedAt: string | null;
  updatedBy: { id: string; firstName: string | null; lastName: string | null } | null;
}

/** Состояние модулей на экземпляре (GET /site-public/modules, блок `modules` публичной конфигурации). */
export interface EffectiveInstanceModules {
  /** Коды выключенных модулей */
  disabled: string[];
  /** Ресурсы админки, скрытые выключенными модулями (id или префикс «id.») */
  disabledResourceIds: string[];
  /** Публичные пути выключенных модулей — их страницы отдают 404 */
  disabledPublicPaths: string[];
}

/** Все модули включены: значение по умолчанию и при недоступном бэкенде. */
export const ALL_MODULES_ENABLED: EffectiveInstanceModules = {
  disabled: [],
  disabledResourceIds: [],
  disabledPublicPaths: [],
};
