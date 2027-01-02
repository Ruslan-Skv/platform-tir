import { isModuleDisabled, isResourceDisabledByModules, normalizeInstanceModules } from './index';

describe('instance-modules — состояние модулей на клиенте', () => {
  it('неполный ответ (старый бэкенд) — все включены', () => {
    expect(normalizeInstanceModules(undefined)).toEqual({
      disabled: [],
      disabledResourceIds: [],
      disabledPublicPaths: [],
    });
    expect(normalizeInstanceModules({ foo: 1 })).toEqual({
      disabled: [],
      disabledResourceIds: [],
      disabledPublicPaths: [],
    });
    expect(normalizeInstanceModules({ disabled: [], disabledResourceIds: ['x'] })).toEqual({
      disabled: [],
      disabledResourceIds: [],
      disabledPublicPaths: [],
    });
  });

  it('из ответа берутся только строки', () => {
    expect(
      normalizeInstanceModules({
        disabled: ['blinds', 1, null],
        disabledResourceIds: ['admin.content.blinds'],
        disabledPublicPaths: ['/blinds', 5],
      })
    ).toEqual({
      disabled: ['blinds'],
      disabledResourceIds: ['admin.content.blinds'],
      disabledPublicPaths: ['/blinds'],
    });
  });

  it('модуль выключен по коду; без данных — включён', () => {
    const modules = normalizeInstanceModules({ disabled: ['blinds'] });

    expect(isModuleDisabled(modules, 'blinds')).toBe(true);
    expect(isModuleDisabled(modules, 'windows')).toBe(false);
    expect(isModuleDisabled(null, 'blinds')).toBe(false);
  });

  it('ресурс скрыт, если его id совпадает с корнем или лежит внутри него', () => {
    const modules = normalizeInstanceModules({
      disabled: ['price-lists'],
      disabledResourceIds: ['admin.price-lists'],
    });

    expect(isResourceDisabledByModules(modules, 'admin.price-lists')).toBe(true);
    expect(isResourceDisabledByModules(modules, 'admin.price-lists.ceilings')).toBe(true);
    expect(isResourceDisabledByModules(modules, 'admin.price-lists-extra')).toBe(false);
    expect(isResourceDisabledByModules(modules, 'admin.catalog')).toBe(false);
    expect(isResourceDisabledByModules(undefined, 'admin.price-lists')).toBe(false);
  });
});
