import { createHasAccessChecker } from './AdminAccessibleResourcesContext';

// Проверяется чистая функция; провайдеры и авторизация не нужны (их импорты тянут стили)
jest.mock('@/features/auth', () => ({ useAuth: () => ({ user: null, isLoading: false }) }));
jest.mock('@/shared/lib/contexts/SitePublicConfigContext', () => ({
  useSitePublicConfig: () => ({}),
}));

const ids = new Set(['admin.crm', 'admin.catalog']);

describe('createHasAccessChecker — доступ к разделам с учётом модулей', () => {
  it('обычная роль: доступ только к ресурсам из списка', () => {
    const hasAccess = createHasAccessChecker(ids, 'MANAGER');

    expect(hasAccess('admin.crm')).toBe(true);
    expect(hasAccess('admin.settings')).toBe(false);
    expect(hasAccess(undefined)).toBe(true);
  });

  it('супер-администратор видит всё, кроме ресурсов выключенных модулей', () => {
    const hasAccess = createHasAccessChecker(ids, 'SUPER_ADMIN', {
      disabled: ['blinds'],
      disabledResourceIds: ['admin.content.blinds'],
      disabledPublicPaths: ['/blinds'],
    });

    expect(hasAccess('admin.settings')).toBe(true);
    expect(hasAccess('admin.content.blinds')).toBe(false);
    expect(hasAccess('admin.content.blinds.extra')).toBe(false);
    expect(hasAccess('admin.content.windows')).toBe(true);
  });

  it('выключенный модуль закрывает ресурс и обычной роли, даже если он в списке', () => {
    const hasAccess = createHasAccessChecker(new Set(['admin.content.blinds']), 'MANAGER', {
      disabled: ['blinds'],
      disabledResourceIds: ['admin.content.blinds'],
      disabledPublicPaths: ['/blinds'],
    });

    expect(hasAccess('admin.content.blinds')).toBe(false);
  });
});
