import { BadRequestException, Injectable } from '@nestjs/common';
import { Prisma } from '@prisma/client';

import { PrismaService } from '../database/prisma.service';
import { SaveMobileNavLayoutDto } from './dto/save-mobile-nav-layout.dto';
import {
  MOBILE_NAV_MAX_BOTTOM_ITEMS,
  type MobileNavItemKind,
  MOBILE_NAV_SYSTEM_ITEMS,
  type MobileNavPlacement,
  type MobileNavVariant,
  normalizeMobileNavVariant,
} from './mobile-nav.constants';
import {
  normalizeMobileNavLabel,
  type ResolvedMobileNavItem,
  resolveMobileNavLayout,
} from './mobile-nav-layout';

export interface PublicMobileNavItem {
  /** Стабильный ключ: `nav:<id пункта меню>` или `system:<код>`. */
  key: string;
  kind: MobileNavItemKind;
  placement: MobileNavPlacement;
  /** Подпись на кнопке: своя либо название пункта меню / стандартная подпись служебной. */
  label: string;
  /** Имя иконки (heroicons) или URL; null = иконка по умолчанию. */
  icon: string | null;
  /** Адрес кнопки-ссылки (kind = 'nav'); у служебных кнопок — null. */
  href: string | null;
  navigationItemId: string | null;
  systemCode: string | null;
}

export interface PublicMobileNavLayout {
  /** Кнопки нижней панели по порядку. */
  bottom: PublicMobileNavItem[];
  /** Кнопки блока «Прочее» по порядку. */
  more: PublicMobileNavItem[];
  /** Где открывается «Прочее»: кнопкой в нижней панели или бургером в шапке. */
  variant: MobileNavVariant;
}

export interface AdminMobileNavItem extends PublicMobileNavItem {
  /** Исходное название: пункта меню либо стандартная подпись служебной кнопки. */
  name: string;
  /** Своя подпись, заданная в админке; null — берётся название пункта меню. */
  customLabel: string | null;
  /** Когда кнопка показывается не всем — пояснение для админки. */
  note: string | null;
}

export interface AdminMobileNavLayout {
  bottom: AdminMobileNavItem[];
  more: AdminMobileNavItem[];
  variant: MobileNavVariant;
  /** Лимит кнопок нижней панели для текущего варианта: с «Прочее» в панели 5, без него 6. */
  maxBottomItems: number;
}

function toPublicItem(item: ResolvedMobileNavItem): PublicMobileNavItem {
  return {
    key: item.key,
    kind: item.kind,
    placement: item.placement,
    label: item.label,
    icon: item.icon,
    href: item.nav?.href ?? null,
    navigationItemId: item.navigationItemId,
    systemCode: item.systemCode,
  };
}

function toAdminItem(item: ResolvedMobileNavItem): AdminMobileNavItem {
  return {
    ...toPublicItem(item),
    name: item.nav?.name ?? item.system?.title ?? item.label,
    customLabel: item.customLabel,
    note: item.system?.note ?? null,
  };
}

@Injectable()
export class MobileNavService {
  constructor(private prisma: PrismaService) {}

  /** Раскладка мобильного меню для публичного сайта. */
  async getPublicLayout(): Promise<PublicMobileNavLayout> {
    const { bottom, more, variant } = await this.resolveLayout();
    return {
      bottom: bottom.map(toPublicItem),
      more: more.map(toPublicItem),
      variant,
    };
  }

  /** Та же раскладка для админки: с исходными названиями и пояснениями. */
  async getAdminLayout(): Promise<AdminMobileNavLayout> {
    const { bottom, more, variant } = await this.resolveLayout();
    return {
      bottom: bottom.map(toAdminItem),
      more: more.map(toAdminItem),
      variant,
      maxBottomItems: MOBILE_NAV_MAX_BOTTOM_ITEMS[variant],
    };
  }

  /**
   * Полностью заменяет раскладку: оба списка приходят целиком, порядок в списке — порядок кнопок.
   * Вариант меню (где открывать «Прочее») меняется тем же запросом; если он не передан —
   * остаётся прежним. Кнопки, которых в запросе нет, теряют строку и возвращаются на место
   * по умолчанию (новый пункт меню или служебная кнопка, появившаяся в более новой версии).
   * Строки скрытых в шапке пунктов меню не трогаем — админка их не показывает.
   */
  async saveLayout(dto: SaveMobileNavLayoutDto): Promise<AdminMobileNavLayout> {
    const refs: Array<{
      kind: MobileNavItemKind;
      refId: string;
      placement: MobileNavPlacement;
      label?: string | null;
      icon?: string | null;
    }> = [];
    const navIds = new Set<string>();
    const systemCodes = new Set<string>();
    for (const placement of ['bottom', 'more'] as const) {
      for (const ref of dto[placement]) {
        if (ref.kind === 'nav') {
          if (!ref.navigationItemId) {
            throw new BadRequestException('У кнопки-ссылки не указан пункт меню');
          }
          if (navIds.has(ref.navigationItemId)) {
            throw new BadRequestException('Кнопка меню указана в раскладке дважды');
          }
          navIds.add(ref.navigationItemId);
          refs.push({
            kind: 'nav',
            refId: ref.navigationItemId,
            placement,
            label: ref.label,
            icon: ref.icon,
          });
        } else {
          if (!ref.systemCode) {
            throw new BadRequestException('У служебной кнопки не указан код');
          }
          if (systemCodes.has(ref.systemCode)) {
            throw new BadRequestException('Служебная кнопка указана в раскладке дважды');
          }
          systemCodes.add(ref.systemCode);
          refs.push({ kind: 'system', refId: ref.systemCode, placement });
        }
      }
    }
    const [navItems, existingRows, config] = await Promise.all([
      this.prisma.navigationItem.findMany({ select: { id: true, isActive: true } }),
      this.prisma.mobileNavItem.findMany({
        select: { id: true, kind: true, navigationItemId: true, systemCode: true },
      }),
      this.prisma.sitePublicConfig.findUnique({
        where: { id: 'main' },
        select: { mobileNavVariant: true },
      }),
    ]);
    // Вариант в запросе не передан — раскладка сохраняется для текущего варианта
    const variant: MobileNavVariant =
      dto.variant ?? normalizeMobileNavVariant(config?.mobileNavVariant);
    const maxBottomItems = MOBILE_NAV_MAX_BOTTOM_ITEMS[variant];
    if (dto.bottom.length > maxBottomItems) {
      throw new BadRequestException(
        variant === 'header-burger'
          ? `В нижнем меню не больше ${maxBottomItems} кнопок — на телефоне больше не помещается`
          : `В нижнем меню с кнопкой «Прочее» не больше ${maxBottomItems} кнопок. Перенесите одну из кнопок в «Прочее» или включите вариант с бургером в шапке`,
      );
    }
    const activeNavIds = new Set(navItems.filter((n) => n.isActive).map((n) => n.id));
    for (const navId of navIds) {
      if (!activeNavIds.has(navId)) {
        throw new BadRequestException('В раскладку можно добавить только видимые в меню кнопки');
      }
    }
    const knownSystemCodes = MOBILE_NAV_SYSTEM_ITEMS.map((system) => system.code);
    for (const code of systemCodes) {
      if (!knownSystemCodes.includes(code)) {
        throw new BadRequestException(`Неизвестная служебная кнопка: ${code}`);
      }
    }

    // Ключ строк, которыми управляет раскладка: видимые пункты меню и служебные кнопки из реестра.
    const managedKeys = new Set<string>([
      ...[...activeNavIds].map((id) => `nav:${id}`),
      ...knownSystemCodes.map((code) => `system:${code}`),
    ]);
    const sentKeys = new Set(refs.map((ref) => `${ref.kind}:${ref.refId}`));
    const removedRowIds = existingRows
      .map((row) => ({
        id: row.id,
        key: row.kind === 'nav' ? `nav:${row.navigationItemId}` : `system:${row.systemCode}`,
      }))
      .filter((row) => managedKeys.has(row.key) && !sentKeys.has(row.key))
      .map((row) => row.id);

    const operations: Prisma.PrismaPromise<unknown>[] = [];
    if (dto.variant !== undefined) {
      operations.push(
        this.prisma.sitePublicConfig.upsert({
          where: { id: 'main' },
          update: { mobileNavVariant: dto.variant },
          create: {
            id: 'main',
            rolesShowAdminLink: Prisma.JsonNull,
            mobileNavVariant: dto.variant,
          },
        }),
      );
    }
    if (removedRowIds.length > 0) {
      operations.push(
        this.prisma.mobileNavItem.deleteMany({ where: { id: { in: removedRowIds } } }),
      );
    }
    refs.forEach((ref, sortOrder) => {
      if (ref.kind === 'nav') {
        const data = {
          placement: ref.placement,
          sortOrder,
          label: normalizeMobileNavLabel(ref.label),
          icon: ref.icon?.trim() || null,
        };
        operations.push(
          this.prisma.mobileNavItem.upsert({
            where: { navigationItemId: ref.refId },
            create: { kind: 'nav', navigationItemId: ref.refId, ...data },
            update: data,
          }),
        );
        return;
      }
      const data = { placement: ref.placement, sortOrder };
      operations.push(
        this.prisma.mobileNavItem.upsert({
          where: { systemCode: ref.refId },
          create: { kind: 'system', systemCode: ref.refId, ...data },
          update: data,
        }),
      );
    });
    await this.prisma.$transaction(operations);

    return this.getAdminLayout();
  }

  private async resolveLayout() {
    const [rows, navItems, config] = await Promise.all([
      this.prisma.mobileNavItem.findMany(),
      this.prisma.navigationItem.findMany({ orderBy: { sortOrder: 'asc' } }),
      this.prisma.sitePublicConfig.findUnique({
        where: { id: 'main' },
        select: { mobileNavVariant: true },
      }),
    ]);
    return {
      ...resolveMobileNavLayout(rows, navItems),
      variant: normalizeMobileNavVariant(config?.mobileNavVariant),
    };
  }
}
