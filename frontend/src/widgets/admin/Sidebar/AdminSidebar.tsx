'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { createPortal } from 'react-dom';

import Link from 'next/link';
import { usePathname } from 'next/navigation';

import {
  createHasAccessChecker,
  readCachedAdminAccessibleResources,
  useAdminAccessibleResources,
} from '@/features/admin/contexts/AdminAccessibleResourcesContext';
import { useAuth } from '@/features/auth';
import { canRoleSeeAdminSettingsNav } from '@/shared/config/admin-resource-tree';
import {
  applyAdminSidebarNavOrder,
  moveItemInArray,
  useAdminSidebarUiPrefs,
} from '@/shared/lib/admin';
import { getSafeHref } from '@/shared/lib/sanitize';
import { AdminPlatformBrand } from '@/shared/ui/AdminPlatformBrand';
import { AdminAccessIcon } from '@/shared/ui/icons/AdminAccessIcon';

import { AccessModal } from './AccessModal';
import styles from './AdminSidebar.module.css';

interface AdminSidebarProps {
  collapsed: boolean;
  onToggle: () => void;
  width: number;
  onWidthChange: (width: number) => void;
  onResizeStart?: () => void;
  onResizeEnd?: () => void;
  mobileOpen?: boolean;
  onMobileClose?: () => void;
  /** После первого кадра — чтобы не анимировать восстановление ширины из localStorage */
  transitionsEnabled?: boolean;
  /** Пока false — ширина только из CSS-переменных bootstrap (без inline override) */
  applyInlineWidth?: boolean;
}

interface NavChild {
  label: string;
  href: string;
  resourceId?: string;
  children?: NavChild[];
}

interface NavItem {
  label: string;
  href: string;
  icon: string;
  resourceId?: string;
  children?: NavChild[];
}

/** Кадр drill-down в мобильной сетке сайдбара. */
type GridNavFrame = {
  title: string;
  items: NavChild[];
  parentIcon?: string;
};

/** Все href подраздела (плоские + вложенные) — для выбора самого длинного совпадения с pathname */
function collectAllNavHrefs(children: NavChild[]): string[] {
  const out: string[] = [];
  for (const c of children) {
    out.push(c.href);
    if (c.children) {
      for (const n of c.children) {
        out.push(n.href);
      }
    }
  }
  return out;
}

/**
 * Страница относится к отдельному пункту верхнего уровня (напр. «Договора»), а не к hub-префиксу в настройках.
 */
function isShadowedByTopLevelNavPath(
  pathname: string,
  href: string,
  topLevelOnlyHrefs: string[]
): boolean {
  for (const top of topLevelOnlyHrefs) {
    if (top === href) continue;
    const onTop = pathname === top || pathname.startsWith(`${top}/`);
    if (!onTop) continue;
    if (top.startsWith(`${href}/`)) return true;
  }
  return false;
}

/**
 * Из кандидатов выбирается самый длинный href, для которого pathname === href или pathname.startsWith(href + '/').
 * Так «…/settings/catalog» не подсвечивается на странице «…/settings/catalog/product-badges».
 */
function getBestMatchingHref(
  pathname: string | null | undefined,
  candidates: string[],
  topLevelOnlyHrefs: string[] = []
): string | null {
  if (!pathname) return null;
  let best: string | null = null;
  for (const href of candidates) {
    const match = pathname === href || pathname.startsWith(`${href}/`);
    if (!match) continue;
    if (
      topLevelOnlyHrefs.length > 0 &&
      isShadowedByTopLevelNavPath(pathname, href, topLevelOnlyHrefs)
    ) {
      continue;
    }
    if (!best || href.length > best.length) {
      best = href;
    }
  }
  return best;
}

const baseNavItems: NavItem[] = [
  { label: 'Дашборд', href: '/admin', icon: '📊', resourceId: 'admin' },
  {
    label: 'Мой рабочий день',
    href: '/admin/crm/my-work-day',
    icon: '⏱️',
    resourceId: 'admin.crm.my-work-day',
  },
  {
    label: 'Мои уведомления',
    href: '/admin/settings/my-notifications',
    icon: '🔔',
    resourceId: 'admin.settings.my-notifications',
  },
  {
    label: 'Моя з/п',
    href: '/admin/accounting/salary/my',
    icon: '💰',
    resourceId: 'admin.accounting.salary.my',
  },
  {
    label: 'CRM',
    href: '/admin/crm',
    icon: '👥',
    resourceId: 'admin.crm',
    children: [
      { label: 'Офисы', href: '/admin/crm/offices', resourceId: 'admin.crm.offices' },
      { label: 'Воронка продаж', href: '/admin/crm/funnel', resourceId: 'admin.crm.funnel' },
      { label: 'Задачи', href: '/admin/crm/tasks', resourceId: 'admin.crm.tasks' },
      {
        label: 'Журнал сотрудников',
        href: '/admin/crm/work-days',
        resourceId: 'admin.crm.work-days',
      },
      {
        label: 'Запросы рабочего дня',
        href: '/admin/crm/work-day-requests',
        resourceId: 'admin.crm.work-days',
      },
    ],
  },
  {
    label: 'ДП',
    href: '/admin/dp',
    icon: '💸',
    resourceId: 'admin.crm.dp',
  },
  {
    label: 'Расчёт мастеров',
    href: '/admin/installer-settlements',
    icon: '🧾',
    resourceId: 'admin.crm.installer-settlements',
  },
  {
    label: 'Расчётники мастеров',
    href: '/admin/installer-advance-sheets',
    icon: '💵',
    resourceId: 'admin.crm.installer-advance-sheets',
  },
  {
    label: 'Мастера (монтажники)',
    href: '/admin/crm/installers',
    icon: '🛠️',
    resourceId: 'admin.crm.installers',
  },
  {
    label: 'График монтажей ОДПЖ',
    href: '/admin/crm/installation-schedules',
    icon: '📅',
    resourceId: 'admin.crm.installation-schedules',
  },
  {
    label: 'Мои монтажи',
    href: '/admin/crm/installation-schedules/my',
    icon: '🧰',
    resourceId: 'admin.crm.installation-schedules.my',
  },
  {
    label: 'План-график ремонта',
    href: '/admin/crm/repair-schedules',
    icon: '🏗️',
    resourceId: 'admin.crm.repair-schedules',
  },
  {
    label: 'Мои ремонты',
    href: '/admin/crm/repair-schedules/my',
    icon: '🔧',
    resourceId: 'admin.crm.repair-schedules.my',
  },
  {
    label: 'План-график ОДПЖ',
    href: '/admin/crm/odpzh-schedules',
    icon: '🪟',
    resourceId: 'admin.crm.odpzh-schedules',
  },
  {
    label: 'План-график мебели',
    href: '/admin/crm/furniture-schedules',
    icon: '🪑',
    resourceId: 'admin.crm.furniture-schedules',
  },
  {
    label: 'Моя мебель',
    href: '/admin/crm/furniture-schedules/my',
    icon: '🛋️',
    resourceId: 'admin.crm.furniture-schedules.my',
  },
  {
    label: 'Совместные объекты',
    href: '/admin/crm/joint-objects',
    icon: '🧩',
    resourceId: 'admin.crm.joint-objects',
  },
  {
    label: 'Путевой лист',
    href: '/admin/crm/waybills',
    icon: '🚚',
    resourceId: 'admin.crm.waybills',
  },
  {
    label: 'Мой маршрут',
    href: '/admin/crm/waybills/my',
    icon: '🗺️',
    resourceId: 'admin.crm.waybills.my',
  },
  {
    label: 'Бухгалтерия',
    href: '/admin/accounting/invoices',
    icon: '🧾',
    resourceId: 'admin.accounting',
    children: [
      {
        label: 'Счета на оплату',
        href: '/admin/accounting/invoices',
        resourceId: 'admin.accounting.invoices',
      },
      {
        label: 'Банк',
        href: '/admin/accounting/bank',
        resourceId: 'admin.accounting.bank',
      },
      {
        label: 'Касса (центр)',
        href: '/admin/accounting/cash',
        resourceId: 'admin.accounting.cash',
      },
      {
        label: 'Выплаты з/п',
        href: '/admin/accounting/payouts',
        resourceId: 'admin.accounting.payouts',
      },
      {
        label: 'Сверка с ДП',
        href: '/admin/accounting/bank/reconciliation',
        resourceId: 'admin.accounting.bank',
      },
      {
        label: 'Расчёт з/п',
        href: '/admin/accounting/salary',
        resourceId: 'admin.accounting.salary',
      },
    ],
  },
  {
    label: 'Договора',
    href: '/admin/contract-documents/contracts',
    icon: '📋',
    resourceId: 'admin.contract-documents.repair',
  },
  {
    label: 'Расчёты',
    href: '/admin/contract-documents/estimates',
    icon: '📊',
    resourceId: 'admin.contract-documents.estimates',
  },
  {
    label: 'Замеры',
    href: '/admin/measurements',
    icon: '📏',
    resourceId: 'admin.crm.measurements',
  },
  {
    label: 'Мои замеры',
    href: '/admin/measurements/my',
    icon: '📐',
    resourceId: 'admin.crm.measurements.my',
  },
  {
    label: 'Заказчики',
    href: '/admin/customers',
    icon: '👤',
    resourceId: 'admin.crm.customers',
  },
  {
    label: 'Импорт из Excel',
    href: '/admin/crm/import',
    icon: '🗂',
    resourceId: 'admin.crm.import',
  },
  {
    label: 'Входящие заявки',
    href: '/admin/leads',
    icon: '📥',
    resourceId: 'admin.forms',
  },
  {
    label: 'Письмо директору',
    href: '/admin/director-messages',
    icon: '✉️',
    resourceId: 'admin.forms.director',
  },
  {
    label: 'Чат поддержки',
    href: '/admin/support',
    icon: '💬',
    resourceId: 'admin.support',
  },
  {
    label: 'Контент',
    href: '/admin/content',
    icon: '📝',
    resourceId: 'admin.content',
    children: [
      {
        label: 'Главная страница',
        href: '/admin/content/home',
        resourceId: 'admin.content.home',
        children: [
          { label: 'Обзор', href: '/admin/content/home', resourceId: 'admin.content.home' },
          { label: 'Первый блок', href: '/admin/content/hero', resourceId: 'admin.content.hero' },
          {
            label: 'Наши направления',
            href: '/admin/content/directions',
            resourceId: 'admin.content.directions',
          },
          {
            label: 'Почему выбирают нас',
            href: '/admin/content/advantages',
            resourceId: 'admin.content.advantages',
          },
          {
            label: 'Комплексные решения',
            href: '/admin/content/services',
            resourceId: 'admin.content.services',
          },
          {
            label: 'Популярные товары',
            href: '/admin/content/featured-products',
            resourceId: 'admin.content.featured-products',
          },
          {
            label: 'Контактная форма',
            href: '/admin/content/contact-form',
            resourceId: 'admin.content.contact-form',
          },
        ],
      },
      { label: 'Страницы', href: '/admin/content/home', resourceId: 'admin.content.home' },
      {
        label: 'Полезные статьи',
        href: '/admin/content/blog',
        resourceId: 'admin.content.blog',
      },
      { label: 'Акции', href: '/admin/content/promotions', resourceId: 'admin.content.promotions' },
      { label: 'Вакансии', href: '/admin/content/careers', resourceId: 'admin.content.careers' },
      { label: 'Контакты', href: '/admin/content/contacts', resourceId: 'admin.content.contacts' },
      {
        label: 'Миссия компании',
        href: '/admin/content/mission',
        resourceId: 'admin.content.mission',
      },
      { label: 'Наши работы', href: '/admin/content/photo', resourceId: 'admin.content.photo' },
      {
        label: 'Ремонт квартир',
        href: '/admin/content/service-catalog',
        resourceId: 'admin.content.service-catalog',
      },
      { label: 'Окна', href: '/admin/content/windows', resourceId: 'admin.content.windows' },
      {
        label: 'Натяжные потолки',
        href: '/admin/content/stretch-ceilings',
        resourceId: 'admin.content.stretch-ceilings',
      },
      { label: 'Жалюзи', href: '/admin/content/blinds', resourceId: 'admin.content.blinds' },
      {
        label: 'Мебель',
        href: '/admin/content/furniture',
        resourceId: 'admin.content.furniture',
      },
      {
        label: 'Отзывы',
        href: '/admin/content/comments',
        resourceId: 'admin.content.comments',
      },
      {
        label: 'Меню навигации',
        href: '/admin/content/navigation',
        resourceId: 'admin.content.navigation',
      },
      { label: 'Футер', href: '/admin/content/footer', resourceId: 'admin.content.footer' },
      {
        label: 'Обратная связь по сайту',
        href: '/admin/content/site-feedback',
        resourceId: 'admin.settings',
      },
    ],
  },
  // «Фотошоп» — самостоятельный раздел верхнего уровня, в «Контент» не вложен
  {
    label: 'Фотошоп',
    href: '/admin/content/photo-template',
    icon: '🎨',
    resourceId: 'admin.content.photoTemplate',
  },
  {
    label: 'Квизы',
    href: '/admin/quiz/mebel',
    icon: '🎯',
    resourceId: 'admin.quiz',
    children: [
      { label: 'Мебель', href: '/admin/quiz/mebel', resourceId: 'admin.quiz.mebel' },
      { label: 'Ремонт', href: '/admin/quiz/remont', resourceId: 'admin.quiz.remont' },
    ],
  },
  {
    label: 'Каталог',
    href: '/admin/catalog',
    icon: '📦',
    resourceId: 'admin.catalog',
    children: [
      { label: 'Товары', href: '/admin/catalog/products', resourceId: 'admin.catalog.products' },
      {
        label: 'Категории',
        href: '/admin/catalog/categories',
        resourceId: 'admin.catalog.categories',
      },
      {
        label: 'Характеристики',
        href: '/admin/catalog/attributes',
        resourceId: 'admin.catalog.attributes',
      },
      {
        label: 'Комплектующие',
        href: '/admin/catalog/components',
        resourceId: 'admin.catalog.components',
      },
    ],
  },
  {
    label: 'Прайсы',
    href: '/admin/price-lists',
    icon: '🏷️',
    resourceId: 'admin.price-lists',
    children: [
      {
        label: 'Натяжные потолки',
        href: '/admin/price-lists/ceilings',
        resourceId: 'admin.price-lists.ceilings',
      },
    ],
  },
  {
    label: 'Ремонт квартир',
    href: '/admin/service-catalog',
    icon: '🔧',
    resourceId: 'admin.service-catalog',
    children: [
      {
        label: 'Категории',
        href: '/admin/service-catalog',
        resourceId: 'admin.service-catalog',
      },
      {
        label: 'Виды работ',
        href: '/admin/service-catalog/items',
        resourceId: 'admin.service-catalog.items',
      },
    ],
  },
  { label: 'Партнёры', href: '/admin/partners', icon: '🤝', resourceId: 'admin.partners' },
  {
    label: 'Расчёты с поставщиками',
    href: '/admin/suppliers',
    icon: '🚚',
    resourceId: 'admin.suppliers',
  },
  {
    label: 'Заказы',
    href: '/admin/orders',
    icon: '🛒',
    resourceId: 'admin.orders',
    children: [
      { label: 'Все заказы', href: '/admin/orders', resourceId: 'admin.orders' },
      {
        label: 'Порядок оформления',
        href: '/admin/orders/checkout-info',
        resourceId: 'admin.orders.checkout-info',
      },
      { label: 'Доставка', href: '/admin/orders/shipping', resourceId: 'admin.orders.shipping' },
      { label: 'Оплаты', href: '/admin/orders/payments', resourceId: 'admin.orders.payments' },
    ],
  },
  {
    label: 'Территория знаний',
    href: '/admin/knowledge',
    icon: '📚',
    resourceId: 'admin.knowledge',
  },
  {
    label: 'Подбор менеджеров',
    href: '/admin/recruitment',
    icon: '👔',
    resourceId: 'admin.recruitment',
    children: [
      {
        label: 'Кандидаты',
        href: '/admin/recruitment',
        resourceId: 'admin.recruitment',
      },
      {
        label: 'Аналитика',
        href: '/admin/recruitment/analytics',
        resourceId: 'admin.recruitment.analytics',
      },
      {
        label: 'Бланк анкеты',
        href: '/admin/recruitment/blank',
        resourceId: 'admin.recruitment',
      },
    ],
  },
  {
    label: 'Аналитика',
    href: '/admin/analytics',
    icon: '📈',
    resourceId: 'admin.analytics',
    children: [
      {
        label: 'Обзор продаж',
        href: '/admin/analytics/sales',
        resourceId: 'admin.analytics.sales',
      },
      {
        label: 'Финансовые отчеты',
        href: '/admin/analytics/financial',
        resourceId: 'admin.analytics.financial',
      },
      {
        label: 'KPI менеджеров',
        href: '/admin/analytics/managers',
        resourceId: 'admin.analytics.managers',
      },
      {
        label: 'Маркетинг',
        href: '/admin/analytics/marketing',
        resourceId: 'admin.analytics.marketing',
      },
    ],
  },
  {
    label: 'Рекламная стратегия',
    href: '/admin/advertising-strategy',
    icon: '🎯',
    resourceId: 'admin.advertising-strategy',
  },
  {
    label: 'Канбан-доска',
    href: '/admin/kanban',
    icon: '📋',
    resourceId: 'admin.kanban',
  },
  {
    label: 'Мессенджер',
    href: '/admin/messenger',
    icon: '💬',
    resourceId: 'admin.messenger',
  },
  {
    label: 'Удалённая помощь',
    href: '/admin/remote-help',
    icon: '🖥️',
    resourceId: 'admin.remote-help',
  },
  {
    label: 'Онлайн-собрания',
    href: '/admin/meetings',
    icon: '🎥',
    resourceId: 'admin.meetings',
  },
  {
    label: 'Скриншоты',
    href: '/admin/screenshots',
    icon: '📷',
    resourceId: 'admin.screenshots',
  },
  {
    label: 'Календарь',
    href: '/admin/calendar',
    icon: '📅',
    resourceId: 'admin.calendar',
  },
  {
    label: 'Настройки',
    href: '/admin/settings',
    icon: '⚙️',
    resourceId: 'admin.settings',
    children: [
      {
        label: 'Внешний вид админки',
        href: '/admin/settings/appearance',
        resourceId: 'admin.settings.appearance',
      },
      {
        label: 'Настройка логотипа админки',
        href: '/admin/settings/logo',
        resourceId: 'admin.settings.logo',
      },
      {
        label: 'Шаблоны товаров',
        href: '/admin/settings/product-templates',
        resourceId: 'admin.settings.product-templates',
      },
      {
        label: 'Товары партнёра',
        href: '/admin/settings/partner-products',
        resourceId: 'admin.settings.partner-products',
      },
      {
        label: 'Отзывы и оценки',
        href: '/admin/settings/reviews',
        resourceId: 'admin.settings.reviews',
      },
      {
        label: 'Каталог',
        href: '/admin/settings/catalog',
        resourceId: 'admin.settings.catalog',
      },
      {
        label: 'Бэйджи карточек',
        href: '/admin/settings/catalog/product-badges',
        resourceId: 'admin.settings.catalog-badges',
      },
      {
        label: 'Выпадающие списки',
        href: '/admin/settings/dropdown-lists',
        resourceId: 'admin.settings.catalog-dropdown-lists',
        children: [
          {
            label: 'Производители',
            href: '/admin/settings/catalog/manufacturers',
            resourceId: 'admin.settings.catalog-manufacturers',
          },
          {
            label: 'Материалы покрытия',
            href: '/admin/settings/catalog/coating-materials',
            resourceId: 'admin.settings.catalog-coating-materials',
          },
          {
            label: 'Типы полотна',
            href: '/admin/settings/catalog/canvas-types',
            resourceId: 'admin.settings.catalog-canvas-types',
          },
          {
            label: 'Толщина двери',
            href: '/admin/settings/catalog/door-thicknesses',
            resourceId: 'admin.settings.catalog-door-thicknesses',
          },
          {
            label: 'Уплотнители',
            href: '/admin/settings/catalog/weatherstrips',
            resourceId: 'admin.settings.catalog-weatherstrips',
          },
        ],
      },
      {
        label: 'Блок фильтров',
        href: '/admin/settings/catalog-filters',
        resourceId: 'admin.settings.catalog-filters',
      },
      {
        label: 'Превью каталога',
        href: '/admin/settings/catalog-hub-preview',
        resourceId: 'admin.settings.catalog-hub-preview',
      },
      {
        label: 'Личный кабинет',
        href: '/admin/settings/user-cabinet',
        resourceId: 'admin.settings.user-cabinet',
      },
      {
        label: 'Уведомления в админке',
        href: '/admin/settings/notifications',
        resourceId: 'admin.settings.notifications',
      },
      {
        label: 'Каналы уведомлений о заявках',
        href: '/admin/settings/notification-channels',
        resourceId: 'admin.settings.notification-channels',
      },
      {
        label: 'Оформление заказов',
        href: '/admin/settings/checkout',
        resourceId: 'admin.settings.checkout',
      },
      {
        label: 'Информация о продавце',
        href: '/admin/settings/seller-legal',
        resourceId: 'admin.settings.seller-legal',
      },
      {
        label: 'Информация на сайте (не оферта)',
        href: '/admin/settings/site-disclaimer',
        resourceId: 'admin.settings.site-disclaimer',
      },
      {
        label: 'SEO главной страницы',
        href: '/admin/settings/site-seo',
        resourceId: 'admin.settings.site-seo',
      },
      {
        label: 'Публичные оферты',
        href: '/admin/settings/public-offers',
        resourceId: 'admin.settings.public-offer',
      },
      {
        label: 'Доставка',
        href: '/admin/settings/delivery',
        resourceId: 'admin.settings.delivery',
      },
      {
        label: 'Кнопка «Админка» на сайте',
        href: '/admin/settings/admin-link',
        resourceId: 'admin.settings.admin-link',
      },
      {
        label: 'Шапка публичного сайта',
        href: '/admin/settings/public-header',
        resourceId: 'admin.settings.public-header',
      },
      {
        label: 'Украшения сайта',
        href: '/admin/settings/site-decorations',
        resourceId: 'admin.settings.site-decorations',
      },
      {
        label: 'Рассчитать стоимость (виды работ)',
        href: '/admin/settings/quote-form',
        resourceId: 'admin.settings.quote-form',
      },
      {
        label: 'Запись на замер (товары)',
        href: '/admin/settings/measurement-form',
        resourceId: 'admin.settings.measurement-form',
      },
      {
        label: 'PWA и обновления',
        href: '/admin/settings/pwa',
        resourceId: 'admin.settings.pwa',
      },
      {
        label: 'Оформление договоров',
        href: '/admin/contract-documents',
        resourceId: 'admin.contract-documents',
        children: [
          {
            label: 'Библиотека шаблонов',
            href: '/admin/contract-documents/templates',
            resourceId: 'admin.contract-documents.templates',
          },
        ],
      },
      {
        label: 'Учёт рабочего времени',
        href: '/admin/settings/work-days',
        resourceId: 'admin.settings.work-days',
      },
      {
        label: 'Авторизация и безопасность',
        href: '/admin/settings/auth',
        resourceId: 'admin.settings.auth',
      },
      {
        label: 'Компания и бренд',
        href: '/admin/settings/company',
        resourceId: 'admin.settings.company',
      },
      {
        label: 'Модули экземпляра',
        href: '/admin/settings/modules',
        resourceId: 'admin.settings.modules',
      },
      { label: 'Роли', href: '/admin/settings/roles', resourceId: 'admin.settings.roles' },
      { label: 'Управление пользователями', href: '/admin/users', resourceId: 'admin.users' },
    ],
  },
];

function filterNavByAccess(
  items: NavItem[],
  hasAccess: (id: string | undefined) => boolean,
  options?: { hideSettingsNav?: boolean }
): NavItem[] {
  return items
    .map((item) => {
      if (options?.hideSettingsNav && item.resourceId === 'admin.settings') {
        return null;
      }
      if (!item.children) {
        return hasAccess(item.resourceId) ? item : null;
      }
      const filteredChildren = filterNavChildrenByAccess(item.children, hasAccess);
      const visible = hasAccess(item.resourceId) || filteredChildren.length > 0;
      return visible ? { ...item, children: filteredChildren } : null;
    })
    .filter((x): x is NavItem => x !== null);
}

function filterNavChildrenByAccess(
  children: NavChild[],
  hasAccess: (id: string | undefined) => boolean
): NavChild[] {
  return children
    .map((child) => {
      if (!child.children) {
        return hasAccess(child.resourceId) ? child : null;
      }
      const filteredNested = filterNavChildrenByAccess(child.children, hasAccess);
      const visible = hasAccess(child.resourceId) || filteredNested.length > 0;
      return visible ? { ...child, children: filteredNested } : null;
    })
    .filter((x): x is NavChild => x !== null);
}

export function AdminSidebar({
  collapsed,
  onToggle,
  width,
  onWidthChange,
  onResizeStart,
  onResizeEnd,
  mobileOpen = false,
  onMobileClose,
  transitionsEnabled = false,
  applyInlineWidth = true,
}: AdminSidebarProps) {
  const pathname = usePathname();
  const [fromCategory, setFromCategory] = useState<string | null>(null);
  const { user: currentUser } = useAuth();
  const { hasAccess, isLoading, resourceIds } = useAdminAccessibleResources();
  const [expandedItems, setExpandedItems] = useState<string[]>([]);
  const [isResizing, setIsResizing] = useState(false);
  const [accessModalResourceId, setAccessModalResourceId] = useState<string | null>(null);
  const [isMobileViewport, setIsMobileViewport] = useState(false);
  const [gridNavStack, setGridNavStack] = useState<GridNavFrame[]>([]);
  const resizeStartX = useRef<number>(0);
  const resizeStartWidth = useRef<number>(0);
  const {
    prefs: sidebarUiPrefs,
    updatePrefs: updateSidebarUiPrefs,
    ready: sidebarUiPrefsReady,
  } = useAdminSidebarUiPrefs();

  const isSuperAdmin = currentUser?.role === 'SUPER_ADMIN';
  /** На свёрнутой десктопной рейке иконки нужны всегда. */
  const showNavIcons = !sidebarUiPrefs.hideIcons || collapsed;
  const useMobileGrid =
    sidebarUiPrefsReady && isMobileViewport && sidebarUiPrefs.mobileLayout === 'grid3';
  const useDesktopGrid =
    sidebarUiPrefsReady &&
    !isMobileViewport &&
    !collapsed &&
    sidebarUiPrefs.desktopLayout === 'grid2';
  const useGridNav = useMobileGrid || useDesktopGrid;
  const gridDrillFrame = gridNavStack.length > 0 ? gridNavStack[gridNavStack.length - 1] : null;
  const isAccessFocus = useCallback(
    (resourceId?: string) => Boolean(resourceId && accessModalResourceId === resourceId),
    [accessModalResourceId]
  );

  useEffect(() => {
    const mediaQuery = window.matchMedia('(max-width: 1024px)');
    const syncMobileViewport = () => setIsMobileViewport(mediaQuery.matches);
    syncMobileViewport();
    mediaQuery.addEventListener('change', syncMobileViewport);
    return () => mediaQuery.removeEventListener('change', syncMobileViewport);
  }, []);

  useEffect(() => {
    if (isMobileViewport && !mobileOpen) {
      setGridNavStack([]);
      return;
    }
    if (!useGridNav) {
      setGridNavStack([]);
    }
  }, [mobileOpen, useGridNav, isMobileViewport]);

  useEffect(() => {
    setGridNavStack([]);
  }, [pathname]);

  const pushGridNavFrame = useCallback((frame: GridNavFrame) => {
    setGridNavStack((prev) => [...prev, frame]);
  }, []);

  const popGridNavFrame = useCallback(() => {
    setGridNavStack((prev) => prev.slice(0, -1));
  }, []);

  const handleResizeStart = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      setIsResizing(true);
      onResizeStart?.();
      resizeStartX.current = e.clientX;
      resizeStartWidth.current = width;
      const onMouseMove = (moveEvent: MouseEvent) => {
        const delta = moveEvent.clientX - resizeStartX.current;
        onWidthChange(resizeStartWidth.current + delta);
      };
      const onMouseUp = () => {
        document.removeEventListener('mousemove', onMouseMove);
        document.removeEventListener('mouseup', onMouseUp);
        document.body.style.cursor = '';
        document.body.style.userSelect = '';
        setIsResizing(false);
        onResizeEnd?.();
      };
      document.addEventListener('mousemove', onMouseMove);
      document.addEventListener('mouseup', onMouseUp);
      document.body.style.cursor = 'ew-resize';
      document.body.style.userSelect = 'none';
    },
    [width, onWidthChange, onResizeStart, onResizeEnd]
  );

  const navItems = useMemo(() => {
    const hideSettingsNav = !canRoleSeeAdminSettingsNav(currentUser?.role);
    const isSa = currentUser?.role === 'SUPER_ADMIN';
    const stripSaOnly = (items: NavItem[]): NavItem[] =>
      items.map((item) => {
        if (!item.children) return item;
        return {
          ...item,
          children: item.children
            .filter((child) => isSa || child.href !== '/admin/crm/work-day-requests')
            .map((child) =>
              child.children
                ? {
                    ...child,
                    children: child.children.filter(
                      (n) => isSa || n.href !== '/admin/crm/work-day-requests'
                    ),
                  }
                : child
            ),
        };
      });
    const filtered = stripSaOnly(filterNavByAccess(baseNavItems, hasAccess, { hideSettingsNav }));
    if (filtered.length > 0 || currentUser?.role === 'SUPER_ADMIN') {
      return filtered;
    }

    const cached = readCachedAdminAccessibleResources(currentUser?.id);
    if (cached.length > 0) {
      const cachedIds = new Set(cached.map((resource) => resource.id));
      const cachedHasAccess = createHasAccessChecker(cachedIds, currentUser?.role);
      const fromCache = stripSaOnly(
        filterNavByAccess(baseNavItems, cachedHasAccess, { hideSettingsNav })
      );
      if (fromCache.length > 0) {
        return fromCache;
      }
    }

    if (isLoading && resourceIds.size === 0) {
      return [];
    }

    return filtered;
  }, [hasAccess, isLoading, resourceIds.size, currentUser?.role, currentUser?.id]);

  /** Видимый порядок разделов с учётом персональных настроек пользователя. */
  const orderedNavItems = useMemo(
    () => applyAdminSidebarNavOrder(navItems, sidebarUiPrefs.navOrder),
    [navItems, sidebarUiPrefs.navOrder]
  );

  const moveNavItem = useCallback(
    (href: string, direction: 'up' | 'down') => {
      const hrefs = orderedNavItems.map((item) => item.href);
      const index = hrefs.indexOf(href);
      if (index < 0) return;
      const target = direction === 'up' ? index - 1 : index + 1;
      if (target < 0 || target >= hrefs.length) return;
      updateSidebarUiPrefs({ navOrder: moveItemInArray(hrefs, index, target) });
    },
    [orderedNavItems, updateSidebarUiPrefs]
  );

  /** Пункты без подменю (напр. «Договора», «Расчёты») — не дают подсвечивать hub `/admin/contract-documents` в настройках. */
  const topLevelOnlyHrefs = useMemo(
    () => navItems.filter((item) => !item.children).map((item) => item.href),
    [navItems]
  );

  // Найти путь (предки + сам ключ) для раскрытия при клике
  const getExpandBranch = useCallback(
    (key: string): string[] => {
      for (const item of navItems) {
        if (item.href === key) return [key];
        if (item.children) {
          for (const child of item.children) {
            if (child.href === key) return [item.href, key];
            if (child.children) {
              for (const nested of child.children) {
                if (nested.href === key) return [item.href, child.href, key];
              }
            }
          }
        }
      }
      return [key];
    },
    [navItems]
  );

  const toggleExpand = (key: string) => {
    setExpandedItems((prev) => {
      const isExpanding = !prev.includes(key);
      if (isExpanding) {
        // Раскрываем только эту ветку, остальные сворачиваем
        return getExpandBranch(key);
      }
      return prev.filter((item) => item !== key);
    });
  };

  const isNestedExpanded = (child: NavChild) => expandedItems.includes(child.href);

  const isActive = useCallback(
    (href: string) => {
      const path = pathname ?? '';
      if (href === '/admin') {
        return path === '/admin';
      }
      if (path !== href && !path.startsWith(`${href}/`)) {
        return false;
      }
      if (
        topLevelOnlyHrefs.length > 0 &&
        isShadowedByTopLevelNavPath(path, href, topLevelOnlyHrefs)
      ) {
        return false;
      }
      return true;
    },
    [pathname, topLevelOnlyHrefs]
  );

  useEffect(() => {
    if (typeof window === 'undefined') {
      setFromCategory(null);
      return;
    }
    setFromCategory(new URLSearchParams(window.location.search).get('fromCategory'));
  }, [pathname]);

  const isProductEditPage = pathname?.match(/^\/admin\/catalog\/products\/[^/]+\/edit/);

  const isChildActive = (children: NavChild[] | undefined): boolean => {
    if (!children) return false;
    return (
      getBestMatchingHref(pathname ?? '', collectAllNavHrefs(children), topLevelOnlyHrefs) !== null
    );
  };

  const isChildOrDescendantActive = (child: NavChild): boolean => {
    const nestedHrefs = child.children
      ? [child.href, ...child.children.map((n) => n.href)]
      : [child.href];
    return getBestMatchingHref(pathname ?? '', nestedHrefs, topLevelOnlyHrefs) !== null;
  };

  const isPathActive = (href: string, sectionNavHrefs: string[]) => {
    if (isProductEditPage && fromCategory) {
      const categoryHref = `/admin/catalog/products/category/${fromCategory}`;
      return href === categoryHref;
    }
    return getBestMatchingHref(pathname ?? '', sectionNavHrefs, topLevelOnlyHrefs) === href;
  };

  // При навигации в раздел с детьми — раскрываем активную ветку (accordion).
  // На «листовые» пункты без вложенности не схлопываем уже открытые ветки — иначе прыгает низ меню.
  useEffect(() => {
    const toExpand: string[] = [];
    navItems.forEach((item) => {
      if (item.children && (isActive(item.href) || isChildActive(item.children))) {
        toExpand.push(item.href);
        item.children.forEach((child) => {
          if (child.children && isChildOrDescendantActive(child)) {
            toExpand.push(child.href);
          }
        });
      }
    });
    if (toExpand.length === 0) return;
    setExpandedItems(toExpand);
    // eslint-disable-next-line react-hooks/exhaustive-deps -- раскрытие по pathname; isActive/isChild* меняются с pathname
  }, [pathname, navItems]);

  return (
    <>
      {mobileOpen ? (
        <button
          type="button"
          className={styles.mobileBackdrop}
          aria-label="Закрыть меню"
          onClick={onMobileClose}
        />
      ) : null}
      <aside
        data-admin-sidebar
        className={`${styles.sidebar} ${collapsed ? styles.collapsed : ''} ${mobileOpen ? styles.open : ''} ${isResizing || !transitionsEnabled ? styles.resizing : ''} ${sidebarUiPrefs.hideIcons ? styles.hideIcons : ''} ${useMobileGrid ? styles.mobileGrid : ''} ${useDesktopGrid ? styles.desktopGrid : ''}`}
        style={
          isMobileViewport || !applyInlineWidth ? undefined : collapsed ? undefined : { width }
        }
      >
        {!collapsed && (
          <div
            className={styles.resizer}
            onMouseDown={handleResizeStart}
            role="separator"
            aria-orientation="vertical"
            aria-label="Изменить ширину сайдбара"
          />
        )}
        <div className={styles.header}>
          <div className={styles.logo}>
            <AdminPlatformBrand collapsed={collapsed} publicSiteHref="/" />
          </div>
          <button
            type="button"
            className={styles.toggleBtn}
            onClick={isMobileViewport ? (onMobileClose ?? onToggle) : onToggle}
            title={
              isMobileViewport
                ? 'Закрыть меню'
                : collapsed
                  ? 'Развернуть боковое меню'
                  : 'Свернуть боковое меню'
            }
            aria-label={
              isMobileViewport
                ? 'Закрыть меню'
                : collapsed
                  ? 'Развернуть боковое меню'
                  : 'Свернуть боковое меню'
            }
          >
            {isMobileViewport ? '✕' : collapsed ? '→' : '←'}
          </button>
        </div>

        <nav
          className={`${styles.nav} ${useGridNav && !gridDrillFrame ? (useMobileGrid ? styles.navMobileGrid : styles.navDesktopGrid) : ''} ${useGridNav && gridDrillFrame ? styles.navGridDrill : ''}`}
        >
          {useGridNav && gridDrillFrame ? (
            <>
              <div className={styles.gridDrillHeader}>
                <button
                  type="button"
                  className={styles.gridDrillBack}
                  onClick={popGridNavFrame}
                  aria-label="Назад"
                >
                  ← Назад
                </button>
                <div className={styles.gridDrillTitle}>
                  {showNavIcons && gridDrillFrame.parentIcon ? (
                    <span className={styles.gridDrillTitleIcon} aria-hidden>
                      {gridDrillFrame.parentIcon}
                    </span>
                  ) : null}
                  <span className={styles.gridDrillTitleText}>{gridDrillFrame.title}</span>
                </div>
              </div>
              <div className={styles.gridDrillList}>
                {gridDrillFrame.items.map((child, childIndex) => {
                  const sectionNavHrefs = collectAllNavHrefs(gridDrillFrame.items);
                  const rowKey = `${child.href}::${child.label}::${childIndex}`;
                  if (child.children?.length) {
                    return (
                      <div
                        key={rowKey}
                        className={`${styles.gridDrillRow}${
                          isAccessFocus(child.resourceId) ? ` ${styles.accessFocus}` : ''
                        }`}
                      >
                        <button
                          type="button"
                          className={`${styles.gridDrillItem} ${
                            isChildOrDescendantActive(child) ? styles.active : ''
                          }`}
                          onClick={() =>
                            pushGridNavFrame({
                              title: child.label,
                              items: child.children!,
                            })
                          }
                        >
                          <span className={styles.gridDrillItemLabel}>{child.label}</span>
                          <span className={styles.gridDrillChevron} aria-hidden>
                            ›
                          </span>
                        </button>
                        {isSuperAdmin && child.resourceId ? (
                          <button
                            type="button"
                            className={`${styles.accessIconSubmenu}${
                              isAccessFocus(child.resourceId) ? ` ${styles.accessIconActive}` : ''
                            }`}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setAccessModalResourceId(child.resourceId!);
                            }}
                            title="Доступ"
                            aria-label={`Управление доступом: ${child.label}`}
                          >
                            <AdminAccessIcon size={14} />
                          </button>
                        ) : null}
                      </div>
                    );
                  }
                  return (
                    <div
                      key={rowKey}
                      className={`${styles.gridDrillRow}${
                        isAccessFocus(child.resourceId) ? ` ${styles.accessFocus}` : ''
                      }`}
                    >
                      <Link
                        href={getSafeHref(child.href, '/')}
                        className={`${styles.gridDrillItem} ${
                          isPathActive(child.href, sectionNavHrefs) ? styles.active : ''
                        }`}
                        onClick={() => {
                          if (isMobileViewport) onMobileClose?.();
                        }}
                      >
                        <span className={styles.gridDrillItemLabel}>{child.label}</span>
                      </Link>
                      {isSuperAdmin && child.resourceId ? (
                        <button
                          type="button"
                          className={`${styles.accessIconSubmenu}${
                            isAccessFocus(child.resourceId) ? ` ${styles.accessIconActive}` : ''
                          }`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setAccessModalResourceId(child.resourceId!);
                          }}
                          title="Доступ"
                          aria-label={`Управление доступом: ${child.label}`}
                        >
                          <AdminAccessIcon size={14} />
                        </button>
                      ) : null}
                    </div>
                  );
                })}
              </div>
            </>
          ) : (
            orderedNavItems.map((item, index) => {
              const sectionNavHrefs = item.children ? collectAllNavHrefs(item.children) : [];
              const isItemExpanded = Boolean(item.children && expandedItems.includes(item.href));
              const canMoveUp = index > 0;
              const canMoveDown = index < orderedNavItems.length - 1;
              const reorderControls =
                !collapsed && !useGridNav ? (
                  <span className={styles.reorderControls}>
                    <button
                      type="button"
                      className={styles.reorderBtn}
                      disabled={!canMoveUp}
                      onClick={() => moveNavItem(item.href, 'up')}
                      title="Переместить выше"
                      aria-label={`${item.label} — переместить выше`}
                    >
                      ↑
                    </button>
                    <button
                      type="button"
                      className={styles.reorderBtn}
                      disabled={!canMoveDown}
                      onClick={() => moveNavItem(item.href, 'down')}
                      title="Переместить ниже"
                      aria-label={`${item.label} — переместить ниже`}
                    >
                      ↓
                    </button>
                  </span>
                ) : null;
              return (
                <div
                  key={item.href}
                  className={styles.navItem}
                  style={{ ['--nav-stagger' as string]: index }}
                >
                  {item.children ? (
                    <>
                      <div
                        className={`${styles.navLinkRow}${
                          isAccessFocus(item.resourceId) ? ` ${styles.accessFocus}` : ''
                        }`}
                      >
                        <button
                          className={`${styles.navLink} ${
                            isActive(item.href) || isChildActive(item.children) ? styles.active : ''
                          }`}
                          onClick={() => {
                            if (useGridNav) {
                              pushGridNavFrame({
                                title: item.label,
                                items: item.children!,
                                parentIcon: item.icon,
                              });
                              return;
                            }
                            toggleExpand(item.href);
                          }}
                        >
                          {showNavIcons ? <span className={styles.icon}>{item.icon}</span> : null}
                          {!collapsed && (
                            <>
                              <span className={styles.label} title={item.label}>
                                {item.label}
                              </span>
                              <span
                                className={`${styles.arrow} ${
                                  !useGridNav && isItemExpanded ? styles.expanded : ''
                                }`}
                              >
                                {useGridNav ? '›' : '▼'}
                              </span>
                            </>
                          )}
                        </button>
                        {reorderControls}
                        {!collapsed && isSuperAdmin && item.resourceId && (
                          <button
                            type="button"
                            className={`${styles.accessIcon}${
                              useGridNav ? ` ${styles.accessIconGrid}` : ''
                            }${isAccessFocus(item.resourceId) ? ` ${styles.accessIconActive}` : ''}`}
                            onClick={(e) => {
                              e.preventDefault();
                              e.stopPropagation();
                              setAccessModalResourceId(item.resourceId!);
                            }}
                            title="Доступ"
                            aria-label={`Управление доступом: ${item.label}`}
                          >
                            <AdminAccessIcon size={useGridNav ? 14 : 16} />
                          </button>
                        )}
                      </div>
                      {!useGridNav && !collapsed && isItemExpanded && (
                        <div className={styles.submenu}>
                          {item.children.map((child) =>
                            child.children ? (
                              <div key={child.label} className={styles.submenuGroup}>
                                <div
                                  className={`${styles.submenuGroupRowWrap}${
                                    isAccessFocus(child.resourceId) ? ` ${styles.accessFocus}` : ''
                                  }`}
                                >
                                  <button
                                    type="button"
                                    className={`${styles.submenuGroupRow} ${
                                      isChildOrDescendantActive(child) ? styles.active : ''
                                    }`}
                                    onClick={() => toggleExpand(child.href)}
                                    aria-expanded={isNestedExpanded(child)}
                                    aria-label={`${child.label}, ${isNestedExpanded(child) ? 'свернуть' : 'развернуть'}`}
                                  >
                                    <span className={styles.submenuGroupLink}>{child.label}</span>
                                    <span
                                      className={`${styles.arrow} ${
                                        isNestedExpanded(child) ? styles.expanded : ''
                                      }`}
                                    >
                                      ▼
                                    </span>
                                  </button>
                                  {isSuperAdmin && child.resourceId && (
                                    <button
                                      type="button"
                                      className={`${styles.accessIconSubmenu}${
                                        isAccessFocus(child.resourceId)
                                          ? ` ${styles.accessIconActive}`
                                          : ''
                                      }`}
                                      onClick={(e) => {
                                        e.preventDefault();
                                        e.stopPropagation();
                                        setAccessModalResourceId(child.resourceId!);
                                      }}
                                      title="Доступ"
                                      aria-label={`Управление доступом: ${child.label}`}
                                    >
                                      <AdminAccessIcon size={14} />
                                    </button>
                                  )}
                                </div>
                                {isNestedExpanded(child) && (
                                  <div className={styles.submenuNested}>
                                    {child.children.map((nested) => (
                                      <div
                                        key={nested.href}
                                        className={`${styles.submenuLinkRow}${
                                          isAccessFocus(nested.resourceId)
                                            ? ` ${styles.accessFocus}`
                                            : ''
                                        }`}
                                      >
                                        <Link
                                          href={getSafeHref(nested.href, '/')}
                                          className={`${styles.submenuLink} ${
                                            isPathActive(nested.href, sectionNavHrefs)
                                              ? styles.active
                                              : ''
                                          }`}
                                          onClick={() => {
                                            if (isMobileViewport) onMobileClose?.();
                                          }}
                                        >
                                          {nested.label}
                                        </Link>
                                        {isSuperAdmin && nested.resourceId && (
                                          <button
                                            type="button"
                                            className={`${styles.accessIconSubmenu}${
                                              isAccessFocus(nested.resourceId)
                                                ? ` ${styles.accessIconActive}`
                                                : ''
                                            }`}
                                            onClick={(e) => {
                                              e.preventDefault();
                                              e.stopPropagation();
                                              setAccessModalResourceId(nested.resourceId!);
                                            }}
                                            title="Доступ"
                                            aria-label={`Управление доступом: ${nested.label}`}
                                          >
                                            <AdminAccessIcon size={14} />
                                          </button>
                                        )}
                                      </div>
                                    ))}
                                  </div>
                                )}
                              </div>
                            ) : (
                              <div
                                key={child.label}
                                className={`${styles.submenuLinkRow}${
                                  isAccessFocus(child.resourceId) ? ` ${styles.accessFocus}` : ''
                                }`}
                              >
                                <Link
                                  href={getSafeHref(child.href, '/')}
                                  className={`${styles.submenuLink} ${
                                    isPathActive(child.href, sectionNavHrefs) ? styles.active : ''
                                  }`}
                                  onClick={() => {
                                    if (isMobileViewport) onMobileClose?.();
                                  }}
                                >
                                  {child.label}
                                </Link>
                                {isSuperAdmin && child.resourceId && (
                                  <button
                                    type="button"
                                    className={`${styles.accessIconSubmenu}${
                                      isAccessFocus(child.resourceId)
                                        ? ` ${styles.accessIconActive}`
                                        : ''
                                    }`}
                                    onClick={(e) => {
                                      e.preventDefault();
                                      e.stopPropagation();
                                      setAccessModalResourceId(child.resourceId!);
                                    }}
                                    title="Доступ"
                                    aria-label={`Управление доступом: ${child.label}`}
                                  >
                                    <AdminAccessIcon size={14} />
                                  </button>
                                )}
                              </div>
                            )
                          )}
                        </div>
                      )}
                    </>
                  ) : (
                    <div
                      className={`${styles.navLinkRow}${
                        isAccessFocus(item.resourceId) ? ` ${styles.accessFocus}` : ''
                      }`}
                    >
                      <Link
                        href={getSafeHref(item.href, '/')}
                        className={`${styles.navLink} ${isActive(item.href) ? styles.active : ''}`}
                        onClick={() => {
                          // Pathname может не измениться (тот же раздел, только query) —
                          // тогда layout-эффект не закроет меню; закрываем явно.
                          if (isMobileViewport) onMobileClose?.();
                        }}
                      >
                        {showNavIcons ? <span className={styles.icon}>{item.icon}</span> : null}
                        {!collapsed && (
                          <span className={styles.label} title={item.label}>
                            {item.label}
                          </span>
                        )}
                      </Link>
                      {reorderControls}
                      {!collapsed && isSuperAdmin && item.resourceId && (
                        <button
                          type="button"
                          className={`${styles.accessIcon}${
                            useGridNav ? ` ${styles.accessIconGrid}` : ''
                          }${isAccessFocus(item.resourceId) ? ` ${styles.accessIconActive}` : ''}`}
                          onClick={(e) => {
                            e.preventDefault();
                            e.stopPropagation();
                            setAccessModalResourceId(item.resourceId!);
                          }}
                          title="Доступ"
                          aria-label={`Управление доступом: ${item.label}`}
                        >
                          <AdminAccessIcon size={useGridNav ? 14 : 16} />
                        </button>
                      )}
                    </div>
                  )}
                </div>
              );
            })
          )}
        </nav>

        {accessModalResourceId && typeof document !== 'undefined'
          ? createPortal(
              <AccessModal
                resourceId={accessModalResourceId}
                onClose={() => setAccessModalResourceId(null)}
              />,
              document.body
            )
          : null}
      </aside>
    </>
  );
}
