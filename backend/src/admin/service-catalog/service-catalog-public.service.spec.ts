import { INestApplication } from '@nestjs/common';
import { Test } from '@nestjs/testing';
import request from 'supertest';

import { PrismaService } from '../../database/prisma.service';
import { ServiceCatalogPublicController } from './service-catalog-public.controller';
import { ServiceCatalogPublicService } from './service-catalog-public.service';
import { ServiceCatalogService } from './service-catalog.service';
import { ServiceCatalogBlockService } from './service-catalog-block.service';
import { ServiceCatalogCategoriesService } from './service-catalog-categories.service';
import { ServiceCatalogItemsService } from './service-catalog-items.service';

type CategoryRow = {
  id: string;
  parentId: string | null;
  name: string;
  slug: string;
  icon: string | null;
  image: string | null;
  sortOrder: number;
};

describe('ServiceCatalogPublicService.getPublicMenu', () => {
  // остальные зависимости сервиса в getPublicMenu не участвуют
  const createService = (rows: CategoryRow[]) => {
    const findMany = jest.fn().mockResolvedValue(rows);
    return {
      service: new ServiceCatalogPublicService(
        { serviceCatalogCategory: { findMany } } as never,
        {} as never,
        {} as never,
      ),
      findMany,
    };
  };

  it('возвращает только корневые категории с полями меню и без видов работ', async () => {
    const rows: CategoryRow[] = [
      {
        id: 'c1',
        parentId: null,
        name: 'Малярные работы',
        slug: 'painting',
        icon: 'PaintBrush',
        image: null,
        sortOrder: 1,
      },
      {
        id: 'c2',
        parentId: null,
        name: 'Сантехника',
        slug: 'plumbing',
        icon: null,
        image: '/uploads/service-catalog/a.jpg',
        sortOrder: 2,
      },
      {
        id: 'c1a',
        parentId: 'c1',
        name: 'Шпаклёвка',
        slug: 'putty',
        icon: null,
        image: null,
        sortOrder: 1,
      },
    ];
    const { service } = createService(rows);

    const result = await service.getPublicMenu();

    expect(result).toEqual({
      categories: [
        { id: 'c1', name: 'Малярные работы', slug: 'painting', icon: 'PaintBrush', image: null },
        {
          id: 'c2',
          name: 'Сантехника',
          slug: 'plumbing',
          icon: null,
          image: '/uploads/service-catalog/a.jpg',
        },
      ],
    });
  });

  it('запрашивает только активные категории и только нужные колонки — без видов работ и фонов', async () => {
    const { service, findMany } = createService([]);

    await service.getPublicMenu();

    expect(findMany).toHaveBeenCalledWith({
      where: { isActive: true },
      select: {
        id: true,
        parentId: true,
        name: true,
        slug: true,
        icon: true,
        image: true,
        sortOrder: true,
      },
      orderBy: { sortOrder: 'asc' },
    });
  });

  it('категория с неактивным родителем остаётся корнем — как в полном каталоге', async () => {
    const rows: CategoryRow[] = [
      {
        id: 'child',
        parentId: 'inactive-parent',
        name: 'Окна и балконы',
        slug: 'okna-balkony',
        icon: null,
        image: null,
        sortOrder: 1,
      },
    ];
    const { service } = createService(rows);

    const result = await service.getPublicMenu();

    expect(result.categories.map((category) => category.slug)).toEqual(['okna-balkony']);
  });
});

/** Маршрут целиком на настоящем HTTP: контроллер → фасад → сервис, база подменена. */
describe('GET /service-catalog/menu', () => {
  let app: INestApplication;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      controllers: [ServiceCatalogPublicController],
      providers: [
        ServiceCatalogService,
        ServiceCatalogPublicService,
        {
          provide: PrismaService,
          useValue: {
            serviceCatalogCategory: {
              findMany: jest.fn().mockResolvedValue([
                {
                  id: 'c1',
                  parentId: null,
                  name: 'Малярные работы',
                  slug: 'painting',
                  icon: 'PaintBrush',
                  image: null,
                  sortOrder: 1,
                },
              ]),
            },
          },
        },
        { provide: ServiceCatalogBlockService, useValue: {} },
        { provide: ServiceCatalogCategoriesService, useValue: {} },
        { provide: ServiceCatalogItemsService, useValue: {} },
      ],
    }).compile();

    app = moduleRef.createNestApplication();
    await app.init();
  });

  afterAll(async () => {
    await app.close();
  });

  it('отвечает 200 и списком корневых категорий только с полями меню', async () => {
    const res = await request(app.getHttpServer()).get('/service-catalog/menu');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      categories: [
        { id: 'c1', name: 'Малярные работы', slug: 'painting', icon: 'PaintBrush', image: null },
      ],
    });
  });
});
