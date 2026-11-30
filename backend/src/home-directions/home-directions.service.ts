import { Injectable, BadRequestException } from '@nestjs/common';
import { PrismaService } from '../database/prisma.service';
import * as path from 'path';
import * as fs from 'fs';
import { UpdateHomeDirectionDto } from './dto/update-home-direction.dto';

const SLUGS = ['furniture', 'repair', 'doors', 'windows', 'ceilings', 'blinds', 'sales'] as const;
export type DirectionSlug = (typeof SLUGS)[number];

export type HomeDirectionNavLevel = 'item' | 'dropdown' | 'sub';

export interface HomeDirectionSectionOption {
  level: HomeDirectionNavLevel;
  id: string;
  name: string;
  href: string;
  /** Путь по дереву навигации для подписи в админке («Каталог → Двери межкомнатные»). */
  parentName: string | null;
  /** Реальное количество товаров раздела; null — раздел без товаров/счётчика. */
  productCount: number | null;
}

export interface HomeDirectionCard {
  slug: DirectionSlug;
  imageUrl: string | null;
  /** Ссылка на раздел публички; null — карточка без привязки или раздел скрыт. */
  link: string | null;
  showProductCount: boolean;
  /** Количество товаров привязанного раздела; null — счётчик выключен или недоступен. */
  productCount: number | null;
}

export interface HomeDirectionAdminItem {
  slug: DirectionSlug;
  imageUrl: string | null;
  binding: {
    level: HomeDirectionNavLevel;
    id: string;
    name: string;
    href: string;
    parentName: string | null;
    /** Активен ли раздел в навигации (не скрыт). */
    isActive: boolean;
  } | null;
  showProductCount: boolean;
  productCount: number | null;
}

const UPLOADS_DIR = path.join(process.cwd(), 'uploads', 'directions');

@Injectable()
export class HomeDirectionsService {
  constructor(private prisma: PrismaService) {}

  async getImages(): Promise<Record<string, string>> {
    const records = await this.prisma.homeDirectionImage.findMany();
    const map: Record<string, string> = {};
    for (const slug of SLUGS) {
      const r = records.find((x) => x.slug === slug);
      if (r?.imageUrl) {
        map[slug] = r.imageUrl;
      }
    }
    return map;
  }

  async uploadImage(
    slug: string,
    file: Express.Multer.File,
  ): Promise<{ slug: string; imageUrl: string }> {
    if (!SLUGS.includes(slug as DirectionSlug)) {
      throw new BadRequestException(`Недопустимый slug. Допустимые: ${SLUGS.join(', ')}`);
    }
    if (!file?.path) {
      throw new BadRequestException('Файл не загружен');
    }
    const ext = path.extname(file.originalname) || '.jpg';
    const filename = `${slug}-${Date.now()}${ext}`;
    const destDir = UPLOADS_DIR;
    const destPath = path.join(destDir, filename);
    if (!fs.existsSync(destDir)) {
      fs.mkdirSync(destDir, { recursive: true });
    }
    fs.renameSync(file.path, destPath);
    const imageUrl = `/uploads/directions/${filename}`;
    await this.prisma.homeDirectionImage.upsert({
      where: { slug },
      create: { slug, imageUrl },
      update: { imageUrl },
    });
    return { slug, imageUrl };
  }

  getSlugs(): string[] {
    return [...SLUGS];
  }

  /** Публичные карточки «Наши направления»: ссылка на раздел + реальный счётчик товаров. */
  async getCards(): Promise<{ items: HomeDirectionCard[] }> {
    const rows = await this.prisma.homeDirectionImage.findMany({
      include: {
        navigationItem: true,
        navigationDropdownItem: { include: { navItem: true } },
        navigationDropdownSubItem: { include: { dropdownItem: { include: { navItem: true } } } },
      },
    });
    const countCache = new Map<string, number | null>();
    const items: HomeDirectionCard[] = [];
    for (const slug of SLUGS) {
      const row = rows.find((x) => x.slug === slug);
      const resolved = row ? this.resolveBinding(row) : null;
      const link = resolved?.isActive && resolved.href !== '#' ? resolved.href : null;
      const showProductCount = row?.showProductCount ?? false;
      const productCount =
        link && showProductCount ? await this.resolveSectionProductCount(link, countCache) : null;
      items.push({
        slug,
        imageUrl: row?.imageUrl || null,
        link,
        showProductCount,
        productCount,
      });
    }
    return { items };
  }

  /** Данные для админки: текущие привязки + доступные разделы навигации со счётчиками. */
  async getAdminDirections(): Promise<{
    directions: HomeDirectionAdminItem[];
    availableSections: HomeDirectionSectionOption[];
  }> {
    const rows = await this.prisma.homeDirectionImage.findMany({
      include: {
        navigationItem: true,
        navigationDropdownItem: { include: { navItem: true } },
        navigationDropdownSubItem: { include: { dropdownItem: { include: { navItem: true } } } },
      },
    });
    const navItems = await this.prisma.navigationItem.findMany({
      orderBy: { sortOrder: 'asc' },
      include: {
        dropdownItems: {
          orderBy: { sortOrder: 'asc' },
          include: { submenu: { orderBy: { sortOrder: 'asc' } } },
        },
      },
    });

    const countCache = new Map<string, number | null>();
    const availableSections: HomeDirectionSectionOption[] = [];
    for (const item of navItems) {
      if (!item.isActive) continue; // скрытый раздел и всё его подменю не предлагаем
      if (item.href && item.href !== '#') {
        availableSections.push({
          level: 'item',
          id: item.id,
          name: item.name,
          href: item.href,
          parentName: null,
          productCount: await this.resolveSectionProductCount(item.href, countCache),
        });
      }
      for (const dropdown of item.dropdownItems) {
        if (dropdown.href && dropdown.href !== '#') {
          availableSections.push({
            level: 'dropdown',
            id: dropdown.id,
            name: dropdown.name,
            href: dropdown.href,
            parentName: item.name,
            productCount: await this.resolveSectionProductCount(dropdown.href, countCache),
          });
        }
        for (const sub of dropdown.submenu) {
          if (sub.href && sub.href !== '#') {
            availableSections.push({
              level: 'sub',
              id: sub.id,
              name: sub.name,
              href: sub.href,
              parentName: `${item.name} → ${dropdown.name}`,
              productCount: await this.resolveSectionProductCount(sub.href, countCache),
            });
          }
        }
      }
    }

    const directions: HomeDirectionAdminItem[] = [];
    for (const slug of SLUGS) {
      const row = rows.find((x) => x.slug === slug);
      const resolved = row ? this.resolveBinding(row) : null;
      const link = resolved?.isActive && resolved.href !== '#' ? resolved.href : null;
      const showProductCount = row?.showProductCount ?? false;
      directions.push({
        slug,
        imageUrl: row?.imageUrl || null,
        binding: resolved
          ? {
              level: resolved.level,
              id: resolved.id,
              name: resolved.name,
              href: resolved.href,
              parentName: resolved.parentName,
              isActive: resolved.isActive,
            }
          : null,
        showProductCount,
        productCount:
          link && showProductCount ? await this.resolveSectionProductCount(link, countCache) : null,
      });
    }
    return { directions, availableSections };
  }

  /** Сохранение привязки и переключателя счётчика для карточки направления. */
  async updateDirection(
    slug: string,
    dto: UpdateHomeDirectionDto,
  ): Promise<HomeDirectionAdminItem> {
    if (!SLUGS.includes(slug as DirectionSlug)) {
      throw new BadRequestException(`Недопустимый slug. Допустимые: ${SLUGS.join(', ')}`);
    }

    const existing = await this.prisma.homeDirectionImage.findUnique({ where: { slug } });
    const bindingData: {
      navigationItemId: string | null;
      navigationDropdownItemId: string | null;
      navigationDropdownSubItemId: string | null;
    } = existing
      ? {
          navigationItemId: existing.navigationItemId,
          navigationDropdownItemId: existing.navigationDropdownItemId,
          navigationDropdownSubItemId: existing.navigationDropdownSubItemId,
        }
      : {
          navigationItemId: null,
          navigationDropdownItemId: null,
          navigationDropdownSubItemId: null,
        };

    if (dto.navLevel !== undefined) {
      if (dto.navLevel === null) {
        bindingData.navigationItemId = null;
        bindingData.navigationDropdownItemId = null;
        bindingData.navigationDropdownSubItemId = null;
      } else {
        if (!dto.navId) {
          throw new BadRequestException('Не указан раздел навигации (navId)');
        }
        const checked = await this.checkNavEntry(dto.navLevel, dto.navId);
        bindingData.navigationItemId = checked.level === 'item' ? checked.id : null;
        bindingData.navigationDropdownItemId = checked.level === 'dropdown' ? checked.id : null;
        bindingData.navigationDropdownSubItemId = checked.level === 'sub' ? checked.id : null;
      }
    }

    await this.prisma.homeDirectionImage.upsert({
      where: { slug },
      create: {
        slug,
        imageUrl: '',
        showProductCount: dto.showProductCount ?? false,
        ...bindingData,
      },
      update: {
        ...(dto.showProductCount !== undefined && { showProductCount: dto.showProductCount }),
        ...bindingData,
      },
    });

    const fresh = await this.prisma.homeDirectionImage.findUnique({
      where: { slug },
      include: {
        navigationItem: true,
        navigationDropdownItem: { include: { navItem: true } },
        navigationDropdownSubItem: { include: { dropdownItem: { include: { navItem: true } } } },
      },
    });
    const resolved = fresh ? this.resolveBinding(fresh) : null;
    const link = resolved?.isActive && resolved.href !== '#' ? resolved.href : null;

    if (fresh?.showProductCount) {
      const count = link ? await this.resolveSectionProductCount(link, new Map()) : null;
      if (count === null) {
        // Счётчик включён, но товаров в разделе нет — откатываем, чтобы не сохранять невалидное состояние
        await this.prisma.homeDirectionImage.update({
          where: { slug },
          data: { showProductCount: false },
        });
        fresh.showProductCount = false;
        throw new BadRequestException(
          'Счётчик недоступен: сначала привяжите карточку к разделу с товарами',
        );
      }
    }

    return {
      slug: slug as DirectionSlug,
      imageUrl: fresh?.imageUrl || null,
      binding: resolved
        ? {
            level: resolved.level,
            id: resolved.id,
            name: resolved.name,
            href: resolved.href,
            parentName: resolved.parentName,
            isActive: resolved.isActive,
          }
        : null,
      showProductCount: fresh?.showProductCount ?? false,
      productCount:
        link && fresh?.showProductCount
          ? await this.resolveSectionProductCount(link, new Map())
          : null,
    };
  }

  /** Проверка существования пункта навигации и активности его родителя. */
  private async checkNavEntry(
    level: HomeDirectionNavLevel,
    id: string,
  ): Promise<{ level: HomeDirectionNavLevel; id: string; href: string; isActive: boolean }> {
    if (level === 'item') {
      const item = await this.prisma.navigationItem.findUnique({ where: { id } });
      if (!item) throw new BadRequestException('Раздел навигации не найден');
      return { level, id, href: item.href, isActive: item.isActive };
    }
    if (level === 'dropdown') {
      const dropdown = await this.prisma.navigationDropdownItem.findUnique({
        include: { navItem: true },
        where: { id },
      });
      if (!dropdown) throw new BadRequestException('Пункт меню навигации не найден');
      return { level, id, href: dropdown.href, isActive: dropdown.navItem.isActive };
    }
    const sub = await this.prisma.navigationDropdownSubItem.findUnique({
      include: { dropdownItem: { include: { navItem: true } } },
      where: { id },
    });
    if (!sub) throw new BadRequestException('Подпункт меню навигации не найден');
    return { level, id, href: sub.href, isActive: sub.dropdownItem.navItem.isActive };
  }

  /** Сведение привязки строки к данным раздела навигации. */
  private resolveBinding(row: {
    navigationItem?: { id: string; name: string; href: string; isActive: boolean } | null;
    navigationDropdownItem?: {
      id: string;
      name: string;
      href: string;
      navItem: { name: string; isActive: boolean };
    } | null;
    navigationDropdownSubItem?: {
      id: string;
      name: string;
      href: string;
      dropdownItem: { name: string; navItem: { name: string; isActive: boolean } };
    } | null;
  }): {
    level: HomeDirectionNavLevel;
    id: string;
    name: string;
    href: string;
    parentName: string | null;
    isActive: boolean;
  } | null {
    if (row.navigationItem) {
      return {
        level: 'item',
        id: row.navigationItem.id,
        name: row.navigationItem.name,
        href: row.navigationItem.href,
        parentName: null,
        isActive: row.navigationItem.isActive,
      };
    }
    if (row.navigationDropdownItem) {
      return {
        level: 'dropdown',
        id: row.navigationDropdownItem.id,
        name: row.navigationDropdownItem.name,
        href: row.navigationDropdownItem.href,
        parentName: row.navigationDropdownItem.navItem.name,
        isActive: row.navigationDropdownItem.navItem.isActive,
      };
    }
    if (row.navigationDropdownSubItem) {
      return {
        level: 'sub',
        id: row.navigationDropdownSubItem.id,
        name: row.navigationDropdownSubItem.name,
        href: row.navigationDropdownSubItem.href,
        parentName: `${row.navigationDropdownSubItem.dropdownItem.navItem.name} → ${row.navigationDropdownSubItem.dropdownItem.name}`,
        isActive: row.navigationDropdownSubItem.dropdownItem.navItem.isActive,
      };
    }
    return null;
  }

  /**
   * Реальное количество товаров раздела по его href.
   * null — раздел без товаров (блог, фото, статичные страницы без каталога и т.п.).
   */
  private async resolveSectionProductCount(
    rawHref: string,
    cache: Map<string, number | null>,
  ): Promise<number | null> {
    const href = normalizeHref(rawHref);
    if (!href) return null;
    if (cache.has(href)) return cache.get(href) ?? null;

    let count: number | null = null;
    if (href === '/catalog/products') {
      count = await this.prisma.product.count({ where: { isActive: true } });
    } else if (href.startsWith('/catalog/products/')) {
      const slug = href.split('/').filter(Boolean).pop() ?? '';
      count = await this.countProductsByCategorySlug(slug);
    } else if (href === '/catalog/services') {
      count = await this.prisma.serviceCatalogItem.count({ where: { isActive: true } });
    } else if (href.startsWith('/catalog/services/')) {
      const slug = href.split('/').filter(Boolean).pop() ?? '';
      count = await this.countServiceItemsByCategorySlug(slug);
    } else if (href === '/furniture') {
      count = await this.prisma.furnitureProduct.count({ where: { isActive: true } });
    } else if (href === '/blinds') {
      count = await this.prisma.blindsProduct.count({ where: { isActive: true } });
    }

    cache.set(href, count);
    return count;
  }

  /** Товары категории и всего её поддерева (slug категорий глобально уникальны). */
  private async countProductsByCategorySlug(slug: string): Promise<number | null> {
    const category = await this.prisma.category.findUnique({ where: { slug } });
    if (!category) return null;
    const ids = await this.collectTreeIds('category', category.id);
    return this.prisma.product.count({
      where: { categoryId: { in: ids }, isActive: true },
    });
  }

  /** Виды работ категории услуг и всего её поддерева. */
  private async countServiceItemsByCategorySlug(slug: string): Promise<number | null> {
    const category = await this.prisma.serviceCatalogCategory.findUnique({ where: { slug } });
    if (!category) return null;
    const ids = await this.collectTreeIds('serviceCatalogCategory', category.id);
    return this.prisma.serviceCatalogItem.count({
      where: { categoryId: { in: ids }, isActive: true },
    });
  }

  /** Рекурсивный сбор id узла и всех потомков самоссылочного дерева. */
  private async collectTreeIds(
    model: 'category' | 'serviceCatalogCategory',
    rootId: string,
  ): Promise<string[]> {
    const ids: string[] = [];
    const queue = [rootId];
    while (queue.length > 0) {
      const current = queue.pop() as string;
      ids.push(current);
      const children =
        model === 'category'
          ? await this.prisma.category.findMany({
              where: { parentId: current },
              select: { id: true },
            })
          : await this.prisma.serviceCatalogCategory.findMany({
              where: { parentId: current },
              select: { id: true },
            });
      queue.push(...children.map((c) => c.id));
    }
    return ids;
  }
}

function normalizeHref(raw: string): string {
  const withoutQuery = raw.split(/[?#]/)[0] ?? '';
  const trimmed = withoutQuery.replace(/\/+$/, '');
  return trimmed || '/';
}
