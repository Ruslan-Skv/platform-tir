import { type CartItem, type CartServiceItem, parseCartPrice } from '@/shared/api/cart';
import type { OrderItem, UserOrder } from '@/shared/api/user-orders';

import {
  YANDEX_METRIKA_CURRENCY,
  isYandexMetrikaActive,
  trackYandexMetrikaGoal,
} from './yandex-metrika';
import { YANDEX_METRIKA_GOALS } from './yandex-metrika-goals';

/** Товар в событии электронной коммерции — поля формата Google Analytics Enhanced Ecommerce. */
export interface YandexMetrikaEcommerceProduct {
  id?: string;
  name?: string;
  category?: string;
  /** Разновидность: размер, сторона открывания, вариант карточки */
  variant?: string;
  /** Цена за единицу */
  price?: number;
  quantity?: number;
}

interface EcommerceAction {
  products: YandexMetrikaEcommerceProduct[];
}

/** Запись контейнера данных: Метрика читает только поле `ecommerce`, остальное игнорирует. */
export interface YandexMetrikaEcommerceContainer {
  ecommerce: {
    currencyCode: string;
    /** Просмотр карточки товара */
    detail?: EcommerceAction;
    /** Добавление в корзину */
    add?: EcommerceAction;
    /** Удаление из корзины */
    remove?: EcommerceAction;
    /** Подтверждение заказа */
    purchase?: EcommerceAction & { actionField: { id: string; revenue?: number } };
  };
}

declare global {
  interface Window {
    /** Контейнер данных электронной коммерции — его читает tag.js, подключённый с `ecommerce: 'dataLayer'`. */
    dataLayer?: YandexMetrikaEcommerceContainer[];
  }
}

type EcommerceActionType = 'detail' | 'add' | 'remove';

/** Позиция услуги в корзине — так её присылает сервер внутри расшифровки по комнатам или списком. */
interface ServiceLine {
  itemId: string;
  quantity: number;
  name: string;
  price?: number;
  amount?: number;
}

/**
 * Лимит Метрики на одни передаваемые данные (8 КБ). Считаем по строке в том виде, в каком она
 * уходит в запрос к Метрике: кириллица в URL-кодировании занимает в шесть раз больше места.
 */
const CONTAINER_MAX_LENGTH = 8192;

/** Данные карточки товара, по которым Метрика строит отчёты электронной коммерции. */
export interface YandexMetrikaProductViewData {
  id: string;
  name: string;
  price: number | string;
  category?: { name: string; parent?: { name: string } | null } | null;
}

function joinNonEmpty(parts: Array<string | null | undefined>): string | undefined {
  return parts.filter(Boolean).join(', ') || undefined;
}

/** Категория с родителем через « / » — как Метрика понимает иерархию категорий. */
function joinCategory(
  parent: string | null | undefined,
  name: string | undefined
): string | undefined {
  return [parent, name].filter(Boolean).join(' / ') || undefined;
}

function roundMoney(value: number): number {
  return Math.round(value * 100) / 100;
}

function productsRevenue(products: YandexMetrikaEcommerceProduct[]): number {
  return roundMoney(
    products.reduce((sum, product) => sum + (product.price ?? 0) * (product.quantity ?? 1), 0)
  );
}

/** Контейнер данных — тот же массив `window.dataLayer`, который читает tag.js. */
function getEcommerceContainer(): YandexMetrikaEcommerceContainer[] {
  return (window.dataLayer ??= []);
}

function buildActionContainer(
  type: EcommerceActionType,
  products: YandexMetrikaEcommerceProduct[]
): YandexMetrikaEcommerceContainer {
  return { ecommerce: { currencyCode: YANDEX_METRIKA_CURRENCY, [type]: { products } } };
}

function buildPurchaseContainer(
  orderNumber: string,
  products: YandexMetrikaEcommerceProduct[],
  part: number
): YandexMetrikaEcommerceContainer {
  return {
    ecommerce: {
      currencyCode: YANDEX_METRIKA_CURRENCY,
      purchase: {
        // Заказ, не поместившийся в лимит, делится на подзаказы «номер-1», «номер-2»…
        actionField: {
          id: part > 0 ? `${orderNumber}-${part}` : orderNumber,
          revenue: productsRevenue(products),
        },
        products,
      },
    },
  };
}

function serializedLength(container: YandexMetrikaEcommerceContainer): number {
  return encodeURIComponent(JSON.stringify(container)).length;
}

/** Делит позиции на блоки, каждый из которых помещается в лимит Метрики. */
function splitByLimit(
  products: YandexMetrikaEcommerceProduct[],
  measure: (chunk: YandexMetrikaEcommerceProduct[]) => number
): YandexMetrikaEcommerceProduct[][] {
  const chunks: YandexMetrikaEcommerceProduct[][] = [];
  let chunk: YandexMetrikaEcommerceProduct[] = [];
  for (const product of products) {
    // Первая позиция блока уходит, даже если в лимит не помещается: иначе её не учесть вовсе
    if (chunk.length > 0 && measure([...chunk, product]) > CONTAINER_MAX_LENGTH) {
      chunks.push(chunk);
      chunk = [];
    }
    chunk.push(product);
  }
  if (chunk.length > 0) chunks.push(chunk);
  return chunks;
}

function pushAction(type: EcommerceActionType, products: YandexMetrikaEcommerceProduct[]): void {
  // Без названия и номера позицию Метрика не учтёт
  const tracked = products.filter((product) => product.id != null || product.name != null);
  if (tracked.length === 0) return;
  const measure = (chunk: YandexMetrikaEcommerceProduct[]) =>
    serializedLength(buildActionContainer(type, chunk));
  for (const chunk of splitByLimit(tracked, measure)) {
    getEcommerceContainer().push(buildActionContainer(type, chunk));
  }
}

function cartItemToProduct(item: CartItem): YandexMetrikaEcommerceProduct | null {
  if (item.product) {
    return {
      id: item.product.id,
      name: item.product.name,
      category: item.product.category.name,
      price: parseCartPrice(item.product.price),
      variant: joinNonEmpty([item.cardVariant?.name, item.size, item.openingSide]),
      quantity: item.quantity,
    };
  }
  if (item.component) {
    return {
      // Префикс отличает комплектующее от товара с тем же номером
      id: `component-${item.component.id}`,
      name: item.component.name,
      category: item.component.type,
      price: parseCartPrice(item.component.price),
      variant: joinNonEmpty([item.component.size, item.component.color, item.component.material]),
      quantity: item.quantity,
    };
  }
  // Ни товара, ни комплектующего: позиция уже недействительна, в отчётах ей места нет
  return null;
}

function serviceLineToProduct(line: ServiceLine): YandexMetrikaEcommerceProduct {
  const unitPrice =
    line.price != null && line.price > 0
      ? line.price
      : line.quantity > 0
        ? (line.amount ?? 0) / line.quantity
        : 0;
  return {
    // Префикс отличает услугу от товара с тем же номером
    id: `service-${line.itemId}`,
    name: line.name,
    price: unitPrice,
    quantity: line.quantity,
  };
}

/** Позиции услуги в корзине; без расшифровки — категория услуг целиком. */
function serviceItemToProducts(serviceItem: CartServiceItem): YandexMetrikaEcommerceProduct[] {
  const lines =
    serviceItem.itemsWithDetails ?? serviceItem.roomsWithDetails?.flatMap((room) => room.items);
  if (lines && lines.length > 0) return lines.map(serviceLineToProduct);
  return [
    {
      id: `service-category-${serviceItem.serviceCatalogCategoryId}`,
      name: serviceItem.category.name,
      price: serviceItem.total ?? 0,
      quantity: 1,
    },
  ];
}

function orderItemToProduct(item: OrderItem): YandexMetrikaEcommerceProduct {
  return {
    id: item.productId,
    name: item.product?.name,
    price: parseCartPrice(item.price),
    variant: joinNonEmpty([item.size, item.openingSide]),
    quantity: item.quantity,
  };
}

function orderServiceItemToProduct(
  item: NonNullable<UserOrder['orderServiceItems']>[number]
): YandexMetrikaEcommerceProduct {
  return {
    // Префикс отличает услугу от товара с тем же номером
    id: `service-${item.serviceCatalogItemId}`,
    name: item.name,
    category: item.categoryName,
    price: parseCartPrice(item.price),
    quantity: item.quantity,
  };
}

/** Открыта карточка товара — просмотр товара в отчётах электронной коммерции. */
export function trackYandexMetrikaProductView(product: YandexMetrikaProductViewData): void {
  if (!isYandexMetrikaActive()) return;
  pushAction('detail', [
    {
      id: product.id,
      name: product.name,
      category: joinCategory(product.category?.parent?.name, product.category?.name),
      price: parseCartPrice(product.price),
    },
  ]);
}

/**
 * Позиция добавлена в корзину. `quantity` — сколько добавили сейчас: сервер возвращает
 * позицию целиком, с уже накопленным количеством.
 */
export function trackYandexMetrikaCartItemAdded(item: CartItem, quantity: number): void {
  if (!isYandexMetrikaActive()) return;
  const product = cartItemToProduct(item);
  if (!product) return;
  pushAction('add', [{ ...product, quantity }]);
  trackYandexMetrikaGoal(YANDEX_METRIKA_GOALS.addToCart);
}

/** Позиция удалена из корзины. */
export function trackYandexMetrikaCartItemRemoved(item: CartItem): void {
  if (!isYandexMetrikaActive()) return;
  const product = cartItemToProduct(item);
  if (product) pushAction('remove', [product]);
}

/** Услуги добавлены в корзину. */
export function trackYandexMetrikaCartServiceAdded(serviceItem: CartServiceItem): void {
  if (!isYandexMetrikaActive()) return;
  pushAction('add', serviceItemToProducts(serviceItem));
  trackYandexMetrikaGoal(YANDEX_METRIKA_GOALS.addToCart);
}

/** Услуги удалены из корзины. */
export function trackYandexMetrikaCartServiceRemoved(serviceItem: CartServiceItem): void {
  if (!isYandexMetrikaActive()) return;
  pushAction('remove', serviceItemToProducts(serviceItem));
}

/**
 * Заказ отправлен менеджеру на проверку: покупка в электронной коммерции и цель «Заказ
 * отправлен» с доходом заказа. `previousOrders` — заказы покупателя до отправки: позиции,
 * которые уже были в заказе (его дополняли новыми товарами), повторно не считаются.
 */
export function trackYandexMetrikaOrderSubmitted(
  order: UserOrder,
  previousOrders: Array<UserOrder | null>
): void {
  if (!isYandexMetrikaActive()) return;
  const previous = previousOrders.find((candidate) => candidate?.id === order.id) ?? null;
  const knownItemIds = new Set(previous?.items.map((item) => item.id));
  const knownServiceIds = new Set((previous?.orderServiceItems ?? []).map((item) => item.id));

  const products: YandexMetrikaEcommerceProduct[] = [
    ...order.items.filter((item) => !knownItemIds.has(item.id)).map(orderItemToProduct),
    ...(order.orderServiceItems ?? [])
      .filter((item) => !knownServiceIds.has(item.id))
      .map(orderServiceItemToProduct),
  ];
  // Новых позиций нет (заказ повторно отправлен на проверку) — покупка уже учтена раньше
  if (products.length === 0) return;

  const revenue = productsRevenue(products);
  trackYandexMetrikaGoal(YANDEX_METRIKA_GOALS.orderSubmitted, {
    order_price: revenue,
    currency: YANDEX_METRIKA_CURRENCY,
  });

  const measure = (chunk: YandexMetrikaEcommerceProduct[]) =>
    serializedLength(buildPurchaseContainer(order.orderNumber, chunk, 0));
  const chunks = splitByLimit(products, measure);
  chunks.forEach((chunk, index) => {
    getEcommerceContainer().push(
      buildPurchaseContainer(order.orderNumber, chunk, chunks.length > 1 ? index + 1 : 0)
    );
  });
}
