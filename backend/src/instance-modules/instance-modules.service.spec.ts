import {
  buildEffectiveInstanceModules,
  getInstanceModule,
  INSTANCE_MODULES,
  isPublicPathOfModule,
  isResourceOfModule,
} from '../common/config/instance-modules.config';
import { InstanceModulesService } from './instance-modules.service';

function setup(rows: Array<{ code: string; enabled: boolean }> = []) {
  const prisma = {
    instanceModule: {
      findMany: jest.fn(async (args?: { where?: object }) =>
        args?.where ? rows.filter((r) => !r.enabled) : rows,
      ),
      upsert: jest.fn(
        async (args: { create: { enabled: boolean }; update: { enabled: boolean } }) => {
          const row = {
            code: 'blinds',
            updatedAt: new Date('2027-01-01T00:00:00Z'),
            updatedBy: null,
          };
          return { ...row, enabled: args.update.enabled ?? args.create.enabled };
        },
      ),
    },
  };
  const service = new InstanceModulesService(
    prisma as unknown as ConstructorParameters<typeof InstanceModulesService>[0],
  );
  return { prisma, service };
}

describe('Реестр модулей экземпляра', () => {
  it('коды уникальны, ресурсы и пути — непустые строки', () => {
    const codes = INSTANCE_MODULES.map((m) => m.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const module of INSTANCE_MODULES) {
      expect(module.label).not.toBe('');
      expect(module.resourceIds.length).toBeGreaterThan(0);
      if (module.group === 'direction') expect(module.publicPaths.length).toBeGreaterThan(0);
    }
  });

  it('ресурс принадлежит модулю по точному id или префиксу; путь — по точному пути или вложенной странице', () => {
    const ceilings = getInstanceModule('stretch-ceilings')!;
    expect(isResourceOfModule('admin.price-lists.ceilings', ceilings)).toBe(true);
    expect(isResourceOfModule('admin.price-lists', ceilings)).toBe(false);
    expect(isResourceOfModule('admin.content.stretch-ceilings.extra', ceilings)).toBe(true);
    expect(isPublicPathOfModule('/stretch-ceilings/', ceilings)).toBe(true);
    expect(isPublicPathOfModule('/stretch-ceilings/prices', ceilings)).toBe(true);
    expect(isPublicPathOfModule('/stretch-ceilings-new', ceilings)).toBe(false);
  });

  it('сводка собирает ресурсы и пути выключенных модулей, неизвестные коды игнорирует', () => {
    const effective = buildEffectiveInstanceModules(['blinds', 'no-such-module', 'repair']);

    expect(effective.disabled).toEqual(['blinds', 'repair']);
    expect(effective.disabledResourceIds).toEqual([
      'admin.content.blinds',
      'admin.service-catalog',
      'admin.content.service-catalog',
    ]);
    expect(effective.disabledPublicPaths).toEqual(['/blinds', '/catalog/services']);
  });
});

describe('InstanceModulesService', () => {
  it('без строк все модули включены; выключенные — это строки с enabled=false', async () => {
    const { service } = setup([
      { code: 'blinds', enabled: false },
      { code: 'quiz', enabled: true },
    ]);

    expect([...(await service.getDisabledCodes())]).toEqual(['blinds']);
    const items = await service.list();
    expect(items.find((i) => i.code === 'blinds')?.enabled).toBe(false);
    expect(items.find((i) => i.code === 'quiz')?.enabled).toBe(true);
    expect(items.find((i) => i.code === 'windows')?.enabled).toBe(true);
    expect(items).toHaveLength(INSTANCE_MODULES.length);
  });

  it('ресурсы и пути выключенных модулей определяются по реестру', async () => {
    const { service } = setup([{ code: 'blinds', enabled: false }]);

    expect(await service.isResourceDisabled('admin.content.blinds')).toBe(true);
    expect(await service.isResourceDisabled('admin.content.blinds.anything')).toBe(true);
    expect(await service.isResourceDisabled('admin.content.windows')).toBe(false);
    expect(
      await service.filterDisabledResources(['admin.content.blinds', 'admin.catalog']),
    ).toEqual(['admin.catalog']);
    expect(await service.isPublicPathDisabled('/blinds')).toBe(true);
    expect(await service.isPublicPathDisabled('/windows')).toBe(false);
  });

  it('кэширует чтение и сбрасывает кэш после изменения', async () => {
    jest.useFakeTimers();
    const { prisma, service } = setup([{ code: 'blinds', enabled: false }]);

    await service.getDisabledCodes();
    await service.getDisabledCodes();
    expect(prisma.instanceModule.findMany).toHaveBeenCalledTimes(1);

    const result = await service.setEnabled({ code: 'blinds', enabled: true }, 'user-1');
    expect(result.item).toMatchObject({ code: 'blinds', enabled: true });
    // Мок не меняет строки после upsert — сводка строится по тому, что лежит в базе
    expect(result.effective.disabled).toEqual(['blinds']);
    expect(prisma.instanceModule.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        create: expect.objectContaining({ enabled: true, updatedById: 'user-1' }),
      }),
    );
    await service.getDisabledCodes();
    expect(prisma.instanceModule.findMany).toHaveBeenCalledTimes(2);

    jest.advanceTimersByTime(5_001);
    await service.getDisabledCodes();
    expect(prisma.instanceModule.findMany).toHaveBeenCalledTimes(3);
    jest.useRealTimers();
  });

  it('неизвестный код модуля — 404', async () => {
    const { service } = setup();

    await expect(service.setEnabled({ code: 'nope', enabled: false }, null)).rejects.toThrow(
      'не найден',
    );
  });
});
