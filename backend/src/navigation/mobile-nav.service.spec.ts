import { BadRequestException } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../database/prisma.service';
import { SaveMobileNavLayoutDto } from './dto/save-mobile-nav-layout.dto';
import { MOBILE_NAV_MAX_BOTTOM_ITEMS, MOBILE_NAV_SYSTEM_ITEMS } from './mobile-nav.constants';
import { MobileNavService } from './mobile-nav.service';

type Row = {
  id: string;
  kind: string;
  navigationItemId: string | null;
  systemCode: string | null;
  placement: string;
  sortOrder: number;
  label: string | null;
  icon: string | null;
};

const navRef = (
  navigationItemId: string,
  label: string | null = null,
  icon: string | null = null,
) => ({ kind: 'nav' as const, navigationItemId, label, icon });
const systemRef = (systemCode: string) => ({ kind: 'system' as const, systemCode });

type UpsertArgs = {
  where: { navigationItemId?: string; systemCode?: string };
  create: Omit<Row, 'id'>;
  update: Partial<Row>;
};

/**
 * Поддельный Prisma: хранит строки в памяти и применяет к ним операции транзакции,
 * так что повторное чтение раскладки возвращает уже сохранённое состояние.
 * variant = null — строки конфигурации сайта ещё нет (вариант по умолчанию).
 */
function createPrisma(rows: Row[], activeNavIds: string[], variant: string | null = null) {
  const upsert = jest.fn(async ({ where, create, update }: UpsertArgs) => {
    const existing = rows.find(
      (row) =>
        (where.navigationItemId !== undefined && row.navigationItemId === where.navigationItemId) ||
        (where.systemCode !== undefined && row.systemCode === where.systemCode),
    );
    if (existing) {
      Object.assign(existing, update);
      return existing;
    }
    const created: Row = { id: `row-${rows.length + 1}`, ...create };
    rows.push(created);
    return created;
  });
  const deleteMany = jest.fn(async ({ where }: { where: { id: { in: string[] } } }) => {
    const ids = new Set(where.id.in);
    for (let i = rows.length - 1; i >= 0; i--) {
      if (ids.has(rows[i].id)) rows.splice(i, 1);
    }
  });
  const config: { mobileNavVariant: string | null } = { mobileNavVariant: variant };
  const configUpsert = jest.fn(async ({ create, update }: { create: object; update: object }) => {
    Object.assign(config, config.mobileNavVariant === null ? create : update);
    return config;
  });
  const prisma = {
    navigationItem: {
      findMany: jest.fn().mockResolvedValue(
        activeNavIds.map((id) => ({
          id,
          name: `Раздел ${id}`,
          href: `/${id}`,
          sortOrder: 0,
          isActive: true,
        })),
      ),
    },
    mobileNavItem: {
      findMany: jest.fn(async () => [...rows]),
      deleteMany,
      upsert,
    },
    sitePublicConfig: {
      findUnique: jest.fn(async () => (config.mobileNavVariant === null ? null : { ...config })),
      upsert: configUpsert,
    },
    // Как настоящий $transaction: выполняет операции по порядку
    $transaction: jest.fn(async (operations: Array<Promise<unknown>>) => {
      for (const operation of operations) await operation;
    }),
  };
  return prisma;
}

function dto(partial: Partial<SaveMobileNavLayoutDto>): SaveMobileNavLayoutDto {
  return { bottom: [], more: [], ...partial };
}

const keys = (items: Array<{ key: string }>) => items.map((item) => item.key);
const BOTTOM_MORE = MOBILE_NAV_MAX_BOTTOM_ITEMS['bottom-more'];
const HEADER_BURGER = MOBILE_NAV_MAX_BOTTOM_ITEMS['header-burger'];

describe('MobileNavService', () => {
  let service: MobileNavService;

  function setup(
    rows: Row[] = [],
    activeNavIds: string[] = ['catalog', 'blog'],
    variant: string | null = null,
  ) {
    const prisma = createPrisma(rows, activeNavIds, variant);
    service = new MobileNavService(prisma as unknown as PrismaService);
    return prisma;
  }

  it('пишет раскладку одним порядком: нижняя панель, затем «Прочее»', async () => {
    const prisma = setup();
    const layout = await service.saveLayout(
      dto({
        bottom: [navRef('catalog', null, 'RectangleGroup'), systemRef('cart')],
        more: [systemRef('compare'), navRef('blog', 'Полезные статьи')],
      }),
    );

    expect(prisma.$transaction).toHaveBeenCalledTimes(1);
    expect(prisma.mobileNavItem.deleteMany).not.toHaveBeenCalled();
    expect(prisma.mobileNavItem.upsert).toHaveBeenCalledTimes(4);
    // Каждая запись — upsert по уникальному ключу своей группы; порядок — общий на обе части
    expect(prisma.mobileNavItem.upsert).toHaveBeenNthCalledWith(1, {
      where: { navigationItemId: 'catalog' },
      create: {
        kind: 'nav',
        navigationItemId: 'catalog',
        placement: 'bottom',
        sortOrder: 0,
        label: null,
        icon: 'RectangleGroup',
      },
      update: { placement: 'bottom', sortOrder: 0, label: null, icon: 'RectangleGroup' },
    });
    expect(prisma.mobileNavItem.upsert).toHaveBeenNthCalledWith(2, {
      where: { systemCode: 'cart' },
      create: { kind: 'system', systemCode: 'cart', placement: 'bottom', sortOrder: 1 },
      update: { placement: 'bottom', sortOrder: 1 },
    });
    expect(prisma.mobileNavItem.upsert).toHaveBeenNthCalledWith(3, {
      where: { systemCode: 'compare' },
      create: { kind: 'system', systemCode: 'compare', placement: 'more', sortOrder: 2 },
      update: { placement: 'more', sortOrder: 2 },
    });
    expect(prisma.mobileNavItem.upsert).toHaveBeenNthCalledWith(4, {
      where: { navigationItemId: 'blog' },
      create: {
        kind: 'nav',
        navigationItemId: 'blog',
        placement: 'more',
        sortOrder: 3,
        label: 'Полезные статьи',
        icon: null,
      },
      update: { placement: 'more', sortOrder: 3, label: 'Полезные статьи', icon: null },
    });

    // Ответ — раскладка для админки, уже с учётом сохранённого. Кнопки без строки
    // (favorites) встают по умолчанию после явных.
    expect(layout.maxBottomItems).toBe(BOTTOM_MORE);
    expect(layout.variant).toBe('bottom-more');
    expect(keys(layout.bottom)).toEqual(['nav:catalog', 'system:cart', 'system:favorites']);
    expect(keys(layout.more)).toEqual([
      'system:compare',
      'nav:blog',
      'system:chat-support',
      'system:measurement',
      'system:callback',
      'system:admin',
    ]);
    expect(layout.more.find((item) => item.key === 'nav:blog')).toMatchObject({
      label: 'Полезные статьи',
      customLabel: 'Полезные статьи',
      icon: null,
      href: '/blog',
    });
  });

  it('удаляет строки кнопок, которых нет в раскладке, но не трогает строки скрытых пунктов меню', async () => {
    const prisma = setup(
      [
        {
          id: 'row-blog',
          kind: 'nav',
          navigationItemId: 'blog',
          systemCode: null,
          placement: 'bottom',
          sortOrder: 0,
          label: null,
          icon: null,
        },
        {
          id: 'row-hidden',
          kind: 'nav',
          navigationItemId: 'hidden',
          systemCode: null,
          placement: 'bottom',
          sortOrder: 1,
          label: null,
          icon: null,
        },
        {
          id: 'row-cart',
          kind: 'system',
          navigationItemId: null,
          systemCode: 'cart',
          placement: 'bottom',
          sortOrder: 2,
          label: null,
          icon: null,
        },
        {
          id: 'row-legacy',
          kind: 'system',
          navigationItemId: null,
          systemCode: 'legacy',
          placement: 'more',
          sortOrder: 3,
          label: null,
          icon: null,
        },
      ],
      ['catalog', 'blog'],
    );

    const layout = await service.saveLayout(
      dto({ bottom: [navRef('catalog')], more: [systemRef('compare')] }),
    );

    // blog (видимый пункт) и cart (служебная) не попали в раскладку — их строки удаляются,
    // кнопки возвращаются на места по умолчанию. hidden (скрыт в шапке) и legacy
    // (неизвестный код) раскладкой не управляются — строки остаются.
    expect(prisma.mobileNavItem.deleteMany).toHaveBeenCalledWith({
      where: { id: { in: ['row-blog', 'row-cart'] } },
    });
    expect(keys(layout.bottom)).toEqual(['nav:catalog', 'system:favorites', 'system:cart']);
    expect(keys(layout.more).slice(0, 2)).toEqual(['system:compare', 'nav:blog']);
  });

  it('в нижней панели нельзя оставить больше лимита кнопок', async () => {
    setup([], ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
    const bottom = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => navRef(id));

    await expect(service.saveLayout(dto({ bottom }))).rejects.toBeInstanceOf(BadRequestException);
    await expect(service.saveLayout(dto({ bottom }))).rejects.toThrow(
      `В нижнем меню с кнопкой «Прочее» не больше ${BOTTOM_MORE} кнопок`,
    );
  });

  describe('вариант меню', () => {
    it('без строки конфигурации — вариант по умолчанию и лимит панели с «Прочее»', async () => {
      setup();
      expect(await service.getAdminLayout()).toMatchObject({
        variant: 'bottom-more',
        maxBottomItems: BOTTOM_MORE,
      });
    });

    it('неизвестное значение варианта читается как вариант по умолчанию', async () => {
      setup([], ['catalog'], 'some-future-variant');
      expect((await service.getAdminLayout()).variant).toBe('bottom-more');
    });

    it('вариант из конфигурации попадает в публичную раскладку', async () => {
      setup([], ['catalog'], 'header-burger');
      expect(await service.getPublicLayout()).toMatchObject({ variant: 'header-burger' });
      expect(await service.getAdminLayout()).toMatchObject({
        variant: 'header-burger',
        maxBottomItems: HEADER_BURGER,
      });
    });

    it('если вариант не передан — остаётся прежним, конфигурация не трогается', async () => {
      const prisma = setup([], ['catalog'], 'header-burger');

      const layout = await service.saveLayout(dto({ bottom: [navRef('catalog')] }));

      expect(prisma.sitePublicConfig.upsert).not.toHaveBeenCalled();
      expect(layout.variant).toBe('header-burger');
    });

    it('переданный вариант сохраняется в той же транзакции, что и раскладка', async () => {
      const prisma = setup();

      const layout = await service.saveLayout(
        dto({ bottom: [navRef('catalog')], more: [], variant: 'header-burger' }),
      );

      expect(prisma.sitePublicConfig.upsert).toHaveBeenCalledTimes(1);
      expect(prisma.sitePublicConfig.upsert).toHaveBeenCalledWith({
        where: { id: 'main' },
        update: { mobileNavVariant: 'header-burger' },
        create: {
          id: 'main',
          rolesShowAdminLink: Prisma.JsonNull,
          mobileNavVariant: 'header-burger',
        },
      });
      // Вариант и строки кнопок — одна транзакция
      expect(prisma.$transaction.mock.calls[0][0]).toHaveLength(2);
      expect(layout).toMatchObject({ variant: 'header-burger', maxBottomItems: HEADER_BURGER });
    });

    it('с бургером в шапке в панель входит шестая кнопка, с «Прочее» — нет', async () => {
      const prisma = setup([], ['a', 'b', 'c', 'd', 'e', 'f']);
      const six = ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => navRef(id));

      await expect(service.saveLayout(dto({ bottom: six }))).rejects.toThrow(
        `В нижнем меню с кнопкой «Прочее» не больше ${BOTTOM_MORE} кнопок`,
      );
      expect(prisma.$transaction).not.toHaveBeenCalled();

      const layout = await service.saveLayout(
        dto({ bottom: six, more: [], variant: 'header-burger' }),
      );
      // Шесть кнопок сохранены; служебные без строк встают после них по умолчанию
      expect(keys(layout.bottom).slice(0, HEADER_BURGER)).toEqual(
        ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => `nav:${id}`),
      );

      // Вернуться к «Прочее» в панели, пока там шесть кнопок, нельзя
      await expect(
        service.saveLayout(dto({ bottom: six, more: [], variant: 'bottom-more' })),
      ).rejects.toThrow('В нижнем меню с кнопкой «Прочее» не больше 5 кнопок');
    });

    it('при варианте с бургером лимит панели тоже действует', async () => {
      setup([], ['a', 'b', 'c', 'd', 'e', 'f', 'g']);
      const seven = ['a', 'b', 'c', 'd', 'e', 'f', 'g'].map((id) => navRef(id));

      await expect(
        service.saveLayout(dto({ bottom: seven, more: [], variant: 'header-burger' })),
      ).rejects.toThrow(`В нижнем меню не больше ${HEADER_BURGER} кнопок`);
    });
  });

  it('отклоняет повтор кнопки в раскладке', async () => {
    setup();

    await expect(
      service.saveLayout(dto({ bottom: [navRef('catalog')], more: [navRef('catalog')] })),
    ).rejects.toThrow('Кнопка меню указана в раскладке дважды');
    await expect(
      service.saveLayout(dto({ bottom: [systemRef('cart')], more: [systemRef('cart')] })),
    ).rejects.toThrow('Служебная кнопка указана в раскладке дважды');
  });

  it('отклоняет скрытые и несуществующие пункты меню и неизвестные служебные кнопки', async () => {
    setup();

    await expect(service.saveLayout(dto({ bottom: [navRef('deleted')] }))).rejects.toThrow(
      'В раскладку можно добавить только видимые в меню кнопки',
    );
    await expect(service.saveLayout(dto({ more: [systemRef('unknown')] }))).rejects.toThrow(
      'Неизвестная служебная кнопка: unknown',
    );
    await expect(service.saveLayout(dto({ more: [systemRef('')] }))).rejects.toThrow(
      'У служебной кнопки не указан код',
    );
  });

  it('пустая подпись и пустая иконка сохраняются как null, у служебных кнопок подписи нет', async () => {
    const prisma = setup();

    await service.saveLayout(
      dto({
        bottom: [navRef('catalog', '   ', ''), systemRef('cart')],
        more: [],
      }),
    );

    const navUpsert = (prisma.mobileNavItem.upsert as jest.Mock).mock.calls[0][0];
    expect(navUpsert.create).toMatchObject({ label: null, icon: null });
    const systemUpsert = (prisma.mobileNavItem.upsert as jest.Mock).mock.calls[1][0];
    expect(systemUpsert.create).not.toHaveProperty('label');
    expect(systemUpsert.create).not.toHaveProperty('icon');
  });

  it('реестр служебных кнопок: коды уникальны, у каждой есть размещение по умолчанию', () => {
    const codes = MOBILE_NAV_SYSTEM_ITEMS.map((item) => item.code);
    expect(new Set(codes).size).toBe(codes.length);
    for (const item of MOBILE_NAV_SYSTEM_ITEMS) {
      expect(['bottom', 'more']).toContain(item.defaultPlacement);
      expect(item.title.length).toBeGreaterThan(0);
    }
  });
});
