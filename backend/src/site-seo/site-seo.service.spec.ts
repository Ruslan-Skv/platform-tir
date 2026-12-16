import { PrismaService } from '../database/prisma.service';
import { DEFAULT_SITE_SEO, SiteSeoService } from './site-seo.service';

type Block = {
  id: string;
  metaTitle: string;
  metaDescription: string;
};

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

describe('SiteSeoService — SEO главной страницы', () => {
  function setup(block: Block | null) {
    const prisma = createPrisma(block);
    const service = new SiteSeoService(prisma as unknown as PrismaService);
    return { prisma, service };
  }

  const stored = (overrides: Partial<Block> = {}): Block => ({
    id: 'main',
    ...DEFAULT_SITE_SEO,
    ...overrides,
  });

  describe('getPublic', () => {
    it('без строки — значения по умолчанию', async () => {
      const { service } = setup(null);

      expect(await service.getPublic()).toEqual(DEFAULT_SITE_SEO);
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
        metaDescription: DEFAULT_SITE_SEO.metaDescription,
      });
    });
  });

  describe('getAdmin', () => {
    it('отдаёт текущие значения вместе со значениями по умолчанию', async () => {
      const { service } = setup(stored({ metaTitle: 'Текущий заголовок' }));

      expect(await service.getAdmin()).toEqual({
        metaTitle: 'Текущий заголовок',
        metaDescription: DEFAULT_SITE_SEO.metaDescription,
        defaults: DEFAULT_SITE_SEO,
      });
    });

    it('без строки текущими значениями становятся значения по умолчанию', async () => {
      const { service } = setup(null);

      expect(await service.getAdmin()).toEqual({ ...DEFAULT_SITE_SEO, defaults: DEFAULT_SITE_SEO });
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
            metaTitle: DEFAULT_SITE_SEO.metaTitle,
            metaDescription: 'Новое описание',
          },
        }),
      );
      expect(result).toEqual({
        metaTitle: DEFAULT_SITE_SEO.metaTitle,
        metaDescription: 'Новое описание',
        defaults: DEFAULT_SITE_SEO,
      });
    });

    it('ответ содержит значения по умолчанию — как getAdmin', async () => {
      const { service } = setup(stored());

      expect(await service.update({ metaTitle: 'Заголовок' })).toEqual({
        metaTitle: 'Заголовок',
        metaDescription: DEFAULT_SITE_SEO.metaDescription,
        defaults: DEFAULT_SITE_SEO,
      });
    });
  });
});
