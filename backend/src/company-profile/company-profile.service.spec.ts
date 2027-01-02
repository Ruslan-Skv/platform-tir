import { PrismaService } from '../database/prisma.service';
import { CompanyProfileService, hostOf, normalizeDomain } from './company-profile.service';

type Row = {
  name: string;
  shortName: string;
  city: string;
  phone: string;
  email: string;
  domain: string;
  logoUrl: string | null;
  logoDarkUrl: string | null;
  brandPreset: string;
  icon192Url: string | null;
  icon512Url: string | null;
  faviconUrl: string | null;
  ogImageUrl: string | null;
  yandexMetrikaCounterId: string | null;
};

const stored = (overrides: Partial<Row> = {}): Row => ({
  name: '  Территория интерьерных решений  ',
  shortName: '',
  city: ' Мурманск ',
  phone: ' 8 (8152) 60-12-70 ',
  email: ' mail@example.ru ',
  domain: '',
  logoUrl: null,
  logoDarkUrl: null,
  brandPreset: '',
  icon192Url: null,
  icon512Url: null,
  faviconUrl: null,
  ogImageUrl: null,
  yandexMetrikaCounterId: null,
  ...overrides,
});

/**
 * Поддельный Prisma: строка профиля хранится в памяти, upsert применяется к ней,
 * поэтому чтение после сохранения возвращает уже изменённые значения.
 */
function createPrisma(row: Row | null, adminRow: unknown = row) {
  return {
    companyProfile: {
      findUnique: jest.fn(async (args?: { include?: object }) =>
        row ? (args?.include ? adminRow : row) : null,
      ),
      upsert: jest.fn(
        async (args: { create: Record<string, unknown>; update: Record<string, unknown> }) => {
          row = row ? { ...row, ...args.update } : ({ ...args.create } as Row);
          return row;
        },
      ),
    },
  };
}

function createConfig(siteUrl = 'https://example.ru/') {
  return { get: jest.fn((key: string) => (key === 'SITE_URL' ? siteUrl : undefined)) };
}

function setup(row: Row | null, options: { siteUrl?: string; adminRow?: unknown } = {}) {
  const prisma = createPrisma(row, options.adminRow);
  const config = createConfig(options.siteUrl);
  const service = new CompanyProfileService(
    prisma as unknown as PrismaService,
    config as unknown as ConstructorParameters<typeof CompanyProfileService>[1],
  );
  return { prisma, service };
}

describe('CompanyProfileService', () => {
  afterEach(() => {
    jest.useRealTimers();
  });

  describe('hostOf / normalizeDomain', () => {
    it('hostOf возвращает host либо пустую строку для некорректного адреса', () => {
      expect(hostOf('https://example.ru/path?x=1')).toBe('example.ru');
      expect(hostOf('http://localhost:3000/sign')).toBe('localhost:3000');
      expect(hostOf('')).toBe('');
      expect(hostOf('не адрес')).toBe('');
    });

    it('normalizeDomain приводит домен к виду без протокола и пути', () => {
      expect(normalizeDomain('https://example.ru/')).toBe('example.ru');
      expect(normalizeDomain('example.ru')).toBe('example.ru');
      expect(normalizeDomain('  example.ru/catalog  ')).toBe('example.ru');
      expect(normalizeDomain('')).toBe('');
      expect(normalizeDomain(null)).toBe('');
      expect(normalizeDomain(undefined)).toBe('');
    });
  });

  describe('getEffective', () => {
    it('обрезает пробелы, короткое название подставляет из полного, домен — из SITE_URL', async () => {
      const { service } = setup(stored(), { siteUrl: 'https://example.ru/' });

      expect(await service.getEffective()).toEqual({
        name: 'Территория интерьерных решений',
        shortName: 'Территория интерьерных решений',
        city: 'Мурманск',
        phone: '8 (8152) 60-12-70',
        email: 'mail@example.ru',
        domain: 'example.ru',
        siteUrl: 'https://example.ru',
        logoUrl: null,
        logoDarkUrl: null,
        brandPreset: '',
        icon192Url: null,
        icon512Url: null,
        faviconUrl: null,
        ogImageUrl: null,
        yandexMetrikaCounterId: null,
      });
    });

    it('домен из профиля важнее SITE_URL, логотипы передаются как есть', async () => {
      const { service } = setup(
        stored({
          shortName: 'ТИР',
          domain: 'brand.ru',
          logoUrl: 'https://cdn.example.ru/logo.svg',
          icon192Url: '/uploads/company/icon-192.png',
          faviconUrl: '/uploads/company/favicon.ico',
          ogImageUrl: '/uploads/company/og.png',
        }),
        { siteUrl: 'https://example.ru' },
      );

      expect(await service.getEffective()).toMatchObject({
        shortName: 'ТИР',
        domain: 'brand.ru',
        logoUrl: 'https://cdn.example.ru/logo.svg',
        icon192Url: '/uploads/company/icon-192.png',
        faviconUrl: '/uploads/company/favicon.ico',
        ogImageUrl: '/uploads/company/og.png',
      });
    });

    it('без строки — пустой профиль, домен из SITE_URL', async () => {
      const { service } = setup(null, { siteUrl: 'https://example.ru' });

      expect(await service.getEffective()).toMatchObject({
        name: '',
        shortName: '',
        city: '',
        domain: 'example.ru',
        siteUrl: 'https://example.ru',
      });
    });

    it('без строки и без SITE_URL — всё пустое', async () => {
      const { service } = setup(null, { siteUrl: '' });

      expect(await service.getEffective()).toEqual({
        name: '',
        shortName: '',
        city: '',
        phone: '',
        email: '',
        domain: '',
        siteUrl: '',
        logoUrl: null,
        logoDarkUrl: null,
        brandPreset: '',
        icon192Url: null,
        icon512Url: null,
        faviconUrl: null,
        ogImageUrl: null,
        yandexMetrikaCounterId: null,
      });
    });

    it('кэширует профиль на несколько секунд и не ходит в базу на каждый запрос', async () => {
      jest.useFakeTimers();
      const { prisma, service } = setup(stored());

      await service.getEffective();
      await service.getEffective();
      expect(prisma.companyProfile.findUnique).toHaveBeenCalledTimes(1);

      jest.advanceTimersByTime(5_001);
      await service.getEffective();
      expect(prisma.companyProfile.findUnique).toHaveBeenCalledTimes(2);
    });

    it('отдаёт копию профиля: изменение результата не портит кэш', async () => {
      const { service } = setup(stored());

      const first = await service.getEffective();
      first.name = 'изменено';

      expect((await service.getEffective()).name).toBe('Территория интерьерных решений');
    });
  });

  describe('getAdmin', () => {
    it('добавляет домен из профиля и автора изменения', async () => {
      const updatedAt = new Date('2027-01-01T00:00:00Z');
      const { service } = setup(stored({ domain: 'brand.ru' }), {
        adminRow: {
          ...stored({ domain: 'brand.ru' }),
          updatedAt,
          updatedBy: { id: 'u1', firstName: 'Иван', lastName: 'Петров' },
        },
      });

      expect(await service.getAdmin()).toMatchObject({
        domain: 'brand.ru',
        configuredDomain: 'brand.ru',
        updatedAt,
        updatedBy: { id: 'u1', firstName: 'Иван', lastName: 'Петров' },
      });
    });

    it('без строки — пустой профиль и фиктивная дата изменения', async () => {
      const { service } = setup(null, { siteUrl: 'https://example.ru' });

      expect(await service.getAdmin()).toMatchObject({
        configuredDomain: '',
        updatedAt: new Date(0),
        updatedBy: null,
        domain: 'example.ru',
      });
    });
  });

  describe('update', () => {
    it('создаёт строку, когда её нет: переданные значения, пустые логотипы', async () => {
      const { prisma, service } = setup(null);

      await service.update(
        {
          name: 'Новая компания',
          city: 'Москва',
          domain: 'https://new-site.ru/',
          logoUrl: '',
        },
        'user-1',
      );

      expect(prisma.companyProfile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          create: expect.objectContaining({
            id: 'main',
            name: 'Новая компания',
            city: 'Москва',
            domain: 'new-site.ru',
            logoUrl: null,
            updatedById: 'user-1',
          }),
        }),
      );
    });

    it('обновляет только переданные поля', async () => {
      const { prisma, service } = setup(stored());

      await service.update({ phone: '+7 900 000-00-00' }, 'user-1');

      expect(prisma.companyProfile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: { phone: '+7 900 000-00-00', updatedById: 'user-1' },
        }),
      );
    });

    it('фавикон и карточка для соцсетей сохраняются и очищаются пустой строкой', async () => {
      const { prisma, service } = setup(stored());

      await service.update(
        {
          faviconUrl: '/uploads/company/f.ico',
          ogImageUrl: '',
          yandexMetrikaCounterId: '12345678',
        },
        'user-1',
      );

      expect(prisma.companyProfile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({
          update: {
            faviconUrl: '/uploads/company/f.ico',
            ogImageUrl: null,
            yandexMetrikaCounterId: '12345678',
            updatedById: 'user-1',
          },
        }),
      );
    });

    it('очищает логотип, если передали пустую строку', async () => {
      const { prisma, service } = setup(stored({ logoUrl: '/old.png' }));

      await service.update({ logoUrl: '' }, null);

      expect(prisma.companyProfile.upsert).toHaveBeenCalledWith(
        expect.objectContaining({ update: { logoUrl: null, updatedById: null } }),
      );
    });

    it('сбрасывает кэш: после сохранения сразу отдаёт новые данные', async () => {
      const { service } = setup(stored());
      expect((await service.getEffective()).name).toBe('Территория интерьерных решений');

      await service.update({ name: 'Переименована' }, 'user-1');

      expect((await service.getEffective()).name).toBe('Переименована');
    });
  });
});
