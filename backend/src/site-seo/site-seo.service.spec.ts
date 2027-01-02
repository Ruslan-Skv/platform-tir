import { PrismaService } from '../database/prisma.service';
import type { CompanyProfileService } from '../company-profile/company-profile.service';
import {
  DEFAULT_SITE_SEO_DESCRIPTION,
  FALLBACK_SITE_TITLE,
  SiteSeoService,
} from './site-seo.service';

type Block = {
  id: string;
  metaTitle: string;
  metaDescription: string;
};

const COMPANY_NAME = 'Тестовая компания';

/** Значения по умолчанию для specs: заголовок — название компании из профиля. */
const DEFAULTS = { metaTitle: COMPANY_NAME, metaDescription: DEFAULT_SITE_SEO_DESCRIPTION };

/**
 * Поддельный Prisma: строка SEO хранится в памяти, upsert применяется к ней,
 * поэтому чтение после сохранения возвращает уже изменённые значения.
 */
function createPrisma(block: Block | null) {
  const upsert = jest.fn(
    async (args: { create: Record<string, unknown>; update: Record<string, unknown> }) => {
      block = block ?? ({ ...args.create } as Block);
      Object.assign(block, args.update);
      return { ...block };
    },
  );
  return {
    siteSeoBlock: {
      findUnique: jest.fn(async () => (block ? { ...block } : null)),
      upsert,
    },
  };
}

function createCompanyProfile(name: string) {
  return { getEffective: jest.fn(async () => ({ name })) } as unknown as jest.Mocked<
    Pick<CompanyProfileService, 'getEffective'>
  >;
}

describe('SiteSeoService — SEO главной страницы', () => {
  function setup(block: Block | null, companyName: string = COMPANY_NAME) {
    const prisma = createPrisma(block);
    const companyProfile = createCompanyProfile(companyName);
    const service = new SiteSeoService(
      prisma as unknown as PrismaService,
      companyProfile as unknown as CompanyProfileService,
    );
    return { prisma, companyProfile, service };
  }

  const stored = (overrides: Partial<Block> = {}): Block => ({
    id: 'main',
    ...DEFAULTS,
    ...overrides,
  });

  describe('getPublic', () => {
    it('без строки — значения по умолчанию', async () => {
      const { service } = setup(null);

      expect(await service.getPublic()).toEqual(DEFAULTS);
    });

    it('отдаёт сохранённые значения', async () => {
      const { service } = setup(
        stored({
          metaTitle: 'Мебель, ремонт, потолки, двери, жалюзи в Мурманске',
          metaDescription: 'Описание главной страницы',
        }),
      );

      expect(await service.getPublic()).toEqual({
        metaTitle: 'Мебель, ремонт, потолки, двери, жалюзи в Мурманске',
        metaDescription: 'Описание главной страницы',
      });
    });

    it('приводит строку к одной линии, пустое поле заменяет значением по умолчанию', async () => {
      const { service } = setup(
        stored({ metaTitle: '  Заголовок\n  в две строки  ', metaDescription: '  ' }),
      );

      expect(await service.getPublic()).toEqual({
        metaTitle: 'Заголовок в две строки',
        metaDescription: DEFAULT_SITE_SEO_DESCRIPTION,
      });
    });

    it('заголовок по умолчанию — название компании из профиля', async () => {
      const { service } = setup(stored({ metaTitle: '' }), 'Другая компания');

      expect(await service.getPublic()).toEqual({
        metaTitle: 'Другая компания',
        metaDescription: DEFAULT_SITE_SEO_DESCRIPTION,
      });
    });

    it('без строки и без названия компании — запасной заголовок', async () => {
      const { service } = setup(null, '');

      expect(await service.getPublic()).toEqual({
        metaTitle: FALLBACK_SITE_TITLE,
        metaDescription: DEFAULT_SITE_SEO_DESCRIPTION,
      });
    });
  });

  describe('getAdmin', () => {
    it('отдаёт текущие значения вместе со значениями по умолчанию', async () => {
      const { service } = setup(stored({ metaTitle: 'Текущий заголовок' }));

      expect(await service.getAdmin()).toEqual({
        metaTitle: 'Текущий заголовок',
        metaDescription: DEFAULT_SITE_SEO_DESCRIPTION,
        defaults: DEFAULTS,
      });
    });

    it('без строки текущими значениями становятся значения по умолчанию', async () => {
      const { service } = setup(null);

      expect(await service.getAdmin()).toEqual({ ...DEFAULTS, defaults: DEFAULTS });
    });
  });

  describe('update', () => {
    it('меняет только переданное поле', async () => {
      const { prisma, service } = setup(
        stored({ metaTitle: 'Старый заголовок', metaDescription: 'Старое описание' }),
      );

      await service.update({ metaTitle: '  Новый   заголовок ' });

      expect(prisma.siteSeoBlock.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: { metaTitle: 'Новый заголовок' } }),
      );
      expect(await service.getAdmin()).toMatchObject({
        metaTitle: 'Новый заголовок',
        metaDescription: 'Старое описание',
      });
    });

    it('без строки создаёт её: переданные значения, для остальных — значения по умолчанию', async () => {
      const { prisma, service } = setup(null);

      const result = await service.update({ metaDescription: 'Новое описание' });

      expect(prisma.siteSeoBlock.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: {
            id: 'main',
            metaTitle: COMPANY_NAME,
            metaDescription: 'Новое описание',
          },
        }),
      );
      expect(result).toEqual({
        metaTitle: COMPANY_NAME,
        metaDescription: 'Новое описание',
        defaults: DEFAULTS,
      });
    });

    it('ответ содержит значения по умолчанию — как getAdmin', async () => {
      const { service } = setup(stored());

      expect(await service.update({ metaTitle: 'Заголовок' })).toEqual({
        metaTitle: 'Заголовок',
        metaDescription: DEFAULT_SITE_SEO_DESCRIPTION,
        defaults: DEFAULTS,
      });
    });
  });
});
