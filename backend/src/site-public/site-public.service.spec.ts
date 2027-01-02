import { Prisma } from '@prisma/client';

import { PrismaService } from '../database/prisma.service';
import type { CompanyProfileService } from '../company-profile/company-profile.service';
import type { InstanceModulesService } from '../instance-modules/instance-modules.service';
import { UpdateSitePublicDto } from './dto/update-site-public.dto';
import { SitePublicService } from './site-public.service';

type Config = {
  id: string;
  rolesShowAdminLink: unknown;
  headerVariant: string | null;
  mobileViewVariant: string | null;
};

/**
 * Поддельный Prisma: строка конфигурации сайта хранится в памяти, upsert применяется к ней,
 * поэтому чтение после сохранения возвращает уже изменённые значения.
 */
function createPrisma(config: Config | null) {
  const defaults: Config = {
    id: 'main',
    rolesShowAdminLink: Prisma.JsonNull,
    headerVariant: 'classic',
    mobileViewVariant: 'classic',
  };
  const upsert = jest.fn(
    async (args: { create: Record<string, unknown>; update: Record<string, unknown> }) => {
      config = config ?? { ...defaults, ...args.create };
      Object.assign(config, args.update);
      return config;
    },
  );
  const prisma = {
    sitePublicConfig: {
      findUnique: jest.fn(async () => (config ? { ...config } : null)),
      upsert,
    },
    siteDecoration: { findMany: jest.fn(async () => []) },
  };
  return prisma;
}

const COMPANY = {
  name: 'Тестовая компания',
  shortName: 'Тест',
  city: 'Тестовск',
  phone: '+7 900 000-00-00',
  email: 'info@example.ru',
  domain: 'example.ru',
  siteUrl: 'https://example.ru',
  logoUrl: null,
  logoDarkUrl: null,
  icon192Url: null,
  icon512Url: null,
};

function dto(partial: Partial<UpdateSitePublicDto>): UpdateSitePublicDto {
  return { ...partial };
}

const MODULES = {
  disabled: ['blinds'],
  disabledResourceIds: ['admin.content.blinds'],
  disabledPublicPaths: ['/blinds'],
};

describe('SitePublicService — варианты шапки и мобильного меню', () => {
  function setup(config: Config | null) {
    const prisma = createPrisma(config);
    const companyProfile = { getEffective: jest.fn(async () => ({ ...COMPANY })) };
    const instanceModules = { getEffective: jest.fn(async () => ({ ...MODULES })) };
    const service = new SitePublicService(
      prisma as unknown as PrismaService,
      companyProfile as unknown as CompanyProfileService,
      instanceModules as unknown as InstanceModulesService,
    );
    return { prisma, companyProfile, instanceModules, service };
  }

  const stored = (overrides: Partial<Config> = {}): Config => ({
    id: 'main',
    rolesShowAdminLink: null,
    headerVariant: 'classic',
    mobileViewVariant: 'classic',
    ...overrides,
  });

  describe('getPublicConfig', () => {
    it('без строки конфигурации — оба варианта классические', async () => {
      const { service } = setup(null);

      const config = await service.getPublicConfig();

      expect(config.headerVariant).toBe('classic');
      expect(config.mobileViewVariant).toBe('classic');
    });

    it('отдаёт сохранённые варианты', async () => {
      const { service } = setup(stored({ headerVariant: 'sticky', mobileViewVariant: 'floating' }));

      const config = await service.getPublicConfig();

      expect(config.headerVariant).toBe('sticky');
      expect(config.mobileViewVariant).toBe('floating');
    });

    it('неизвестное значение мобильного варианта читается как классическое', async () => {
      const { service } = setup(stored({ mobileViewVariant: 'future-variant' }));

      const config = await service.getPublicConfig();

      expect(config.mobileViewVariant).toBe('classic');
    });

    it('отдаёт профиль компании одним запросом с конфигурацией', async () => {
      const { companyProfile, service } = setup(stored());

      const config = await service.getPublicConfig();

      expect(companyProfile.getEffective).toHaveBeenCalledTimes(1);
      expect(config.company).toEqual(COMPANY);
    });

    it('отдаёт выключенные модули тем же запросом, что и конфигурацию', async () => {
      const { instanceModules, service } = setup(stored());

      const config = await service.getPublicConfig();

      expect(instanceModules.getEffective).toHaveBeenCalledTimes(1);
      expect(config.modules).toEqual(MODULES);
    });
  });

  describe('updateAdminSettings', () => {
    it('сохраняет мобильный вариант одним запросом с вариантом шапки, не трогая роли', async () => {
      const { prisma, service } = setup(stored({ rolesShowAdminLink: ['SUPER_ADMIN'] }));

      await service.updateAdminSettings(
        dto({ headerVariant: 'sticky', mobileViewVariant: 'floating' }),
      );

      expect(prisma.sitePublicConfig.upsert).toHaveBeenCalledTimes(1);
      expect(prisma.sitePublicConfig.upsert).toHaveBeenCalledWith({
        where: { id: 'main' },
        update: { headerVariant: 'sticky', mobileViewVariant: 'floating' },
        create: expect.objectContaining({
          id: 'main',
          headerVariant: 'sticky',
          mobileViewVariant: 'floating',
        }),
      });
      expect(await service.getPublicConfig()).toMatchObject({
        headerVariant: 'sticky',
        mobileViewVariant: 'floating',
        rolesShowAdminLinkDesktop: ['SUPER_ADMIN'],
      });
    });

    it('меняет только переданные поля: мобильный вариант не сбрасывается при сохранении ролей или шапки', async () => {
      const { service } = setup(stored({ mobileViewVariant: 'floating', headerVariant: 'sticky' }));

      await service.updateAdminSettings(dto({ rolesShowAdminLink: [] }));
      await service.updateAdminSettings(dto({ headerVariant: 'classic' }));

      const config = await service.getPublicConfig();
      expect(config.headerVariant).toBe('classic');
      expect(config.mobileViewVariant).toBe('floating');
    });

    it('создаёт строку конфигурации, если её ещё не было', async () => {
      const { service } = setup(null);

      await service.updateAdminSettings(dto({ mobileViewVariant: 'floating' }));

      expect(await service.getPublicConfig()).toMatchObject({
        headerVariant: 'classic',
        mobileViewVariant: 'floating',
      });
    });
  });
});
