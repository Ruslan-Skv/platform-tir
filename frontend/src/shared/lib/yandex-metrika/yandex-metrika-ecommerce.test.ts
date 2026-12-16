/**
 * События электронной коммерции без загрузки tag.js: Метрика читает `window.dataLayer`,
 * здесь проверяем, что в него попадает — состав контейнеров и цели.
 */
import type { CartItem, CartServiceItem } from '@/shared/api/cart';
import type { UserOrder } from '@/shared/api/user-orders';

import {
  type YandexMetrikaEcommerceContainer,
  startYandexMetrika,
  stopYandexMetrika,
  trackYandexMetrikaCartItemAdded,
  trackYandexMetrikaCartItemRemoved,
  trackYandexMetrikaCartServiceAdded,
  trackYandexMetrikaCartServiceRemoved,
  trackYandexMetrikaOrderSubmitted,
  trackYandexMetrikaProductView,
} from './index';

const COUNTER_ID = 12345;

/** Лимит Метрики на одни данные; в трекере считается по URL-кодированной строке */
const CONTAINER_MAX_LENGTH = 8192;

const PRODUCT_ITEM: CartItem = {
  id: 'cart-item-1',
  userId: 'user-1',
  productId: 'product-1',
  componentId: null,
  cardVariantId: null,
  quantity: 3,
  size: '120x60',
  openingSide: 'Левая',
  createdAt: '',
  updatedAt: '',
  product: {
    id: 'product-1',
    name: 'Шкаф-купе Милан',
    slug: 'shkaf-kupe-milan',
    price: '45900.00',
    images: [],
    category: { id: 'category-1', name: 'Шкафы-купе', slug: 'shkafy-kupe' },
  },
  cardVariant: null,
  component: null,
};

const COMPONENT_ITEM: CartItem = {
  id: 'cart-item-2',
  userId: 'user-1',
  productId: null,
  componentId: 'component-1',
  cardVariantId: null,
  quantity: 2,
  size: null,
  openingSide: null,
  createdAt: '',
  updatedAt: '',
  product: null,
  cardVariant: null,
  component: {
    id: 'component-1',
    name: 'Ручка матовая',
    type: 'Фурнитура',
    price: 850,
    product: { id: 'product-1', name: 'Шкаф-купе Милан', slug: 'shkaf-kupe-milan' },
  },
};

const SERVICE_ITEM: CartServiceItem = {
  id: 'service-cart-1',
  userId: 'user-1',
  serviceCatalogCategoryId: 'category-2',
  items: { items: [{ itemId: 'service-1', quantity: 20 }] },
  itemsWithDetails: [
    { itemId: 'service-1', quantity: 20, name: 'Монтаж натяжного потолка', unit: 'м²', price: 300 },
  ],
  total: 6000,
  createdAt: '',
  updatedAt: '',
  category: { id: 'category-2', name: 'Натяжные потолки', slug: 'natyazhnye-potolki' },
};

function buildOrder(items: UserOrder['items']): UserOrder {
  return {
    id: 'order-1',
    orderNumber: 'ORDER-1',
    status: 'PENDING_REVIEW',
    total: '0',
    subtotal: '0',
    tax: '0',
    shippingCost: '0',
    paymentStatus: 'PENDING',
    createdAt: '',
    shippedAt: null,
    deliveredAt: null,
    trackingNumber: null,
    approvedAt: null,
    items,
  };
}

const ORDER_ITEM: UserOrder['items'][number] = {
  id: 'order-item-1',
  productId: 'product-1',
  quantity: 3,
  price: '45900.00',
  size: '120x60',
  openingSide: null,
  product: { id: 'product-1', name: 'Шкаф-купе Милан', slug: 'shkaf-kupe-milan' },
};

function containers(): YandexMetrikaEcommerceContainer[] {
  return window.dataLayer ?? [];
}

/** Отправленные цели — имя и параметры */
function sentGoals(): Array<{ goal: string; params?: unknown }> {
  return (window.ym?.a ?? [])
    .filter((call) => call[1] === 'reachGoal')
    .map((call) => ({ goal: String(call[2]), params: call[3] }));
}

function encodedLength(container: YandexMetrikaEcommerceContainer): number {
  return encodeURIComponent(JSON.stringify(container)).length;
}

beforeEach(() => {
  jest.useFakeTimers();
  delete window.ym;
  delete window.dataLayer;
});

afterEach(() => {
  stopYandexMetrika(COUNTER_ID);
  jest.runOnlyPendingTimers();
  jest.useRealTimers();
});

describe('события электронной коммерции', () => {
  it('просмотр карточки товара — событие detail с ценой и категорией с родителем', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaProductView({
      id: 'product-1',
      name: 'Шкаф-купе Милан',
      price: '45900.00',
      category: { name: 'Шкафы-купе', parent: { name: 'Мебель' } },
    });

    expect(containers()).toEqual([
      {
        ecommerce: {
          currencyCode: 'RUB',
          detail: {
            products: [
              {
                id: 'product-1',
                name: 'Шкаф-купе Милан',
                category: 'Мебель / Шкафы-купе',
                price: 45900,
              },
            ],
          },
        },
      },
    ]);
  });

  it('добавление в корзину — событие add с добавленным количеством и цель', () => {
    startYandexMetrika(COUNTER_ID);

    // В корзине уже было 3 таких: сервер вернул позицию с накопленным количеством
    trackYandexMetrikaCartItemAdded(PRODUCT_ITEM, 1);

    expect(containers()).toEqual([
      {
        ecommerce: {
          currencyCode: 'RUB',
          add: {
            products: [
              {
                id: 'product-1',
                name: 'Шкаф-купе Милан',
                category: 'Шкафы-купе',
                price: 45900,
                variant: '120x60, Левая',
                quantity: 1,
              },
            ],
          },
        },
      },
    ]);
    expect(sentGoals()).toEqual([{ goal: 'add_to_cart' }]);
  });

  it('комплектующее — отдельный товар с префиксом в номере', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaCartItemAdded(COMPONENT_ITEM, 2);

    expect(containers()[0].ecommerce.add?.products).toEqual([
      {
        id: 'component-component-1',
        name: 'Ручка матовая',
        category: 'Фурнитура',
        price: 850,
        quantity: 2,
      },
    ]);
  });

  it('услуги — событие add с позициями услуги и цель', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaCartServiceAdded(SERVICE_ITEM);

    expect(containers()[0].ecommerce.add?.products).toEqual([
      { id: 'service-service-1', name: 'Монтаж натяжного потолка', price: 300, quantity: 20 },
    ]);
    expect(sentGoals()).toEqual([{ goal: 'add_to_cart' }]);
  });

  it('удаление из корзины — событие remove со всей позицией', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaCartItemRemoved(PRODUCT_ITEM);
    trackYandexMetrikaCartServiceRemoved(SERVICE_ITEM);

    expect(containers()[0].ecommerce.remove?.products).toEqual([
      expect.objectContaining({ id: 'product-1', quantity: 3 }),
    ]);
    expect(containers()[1].ecommerce.remove?.products).toEqual([
      expect.objectContaining({ id: 'service-service-1', quantity: 20 }),
    ]);
    // Удаление — не целевое действие
    expect(sentGoals()).toEqual([]);
  });

  it('позиция без товара и комплектующего в отчёты не попадает', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaCartItemAdded({ ...PRODUCT_ITEM, product: null }, 1);

    expect(containers()).toEqual([]);
    expect(sentGoals()).toEqual([]);
  });

  it('без работающего счётчика события не собираются', () => {
    trackYandexMetrikaProductView({ id: 'product-1', name: 'Шкаф-купе Милан', price: 100 });
    trackYandexMetrikaCartItemAdded(PRODUCT_ITEM, 1);
    trackYandexMetrikaOrderSubmitted(buildOrder([ORDER_ITEM]), [null]);

    expect(window.dataLayer).toBeUndefined();
    expect(window.ym).toBeUndefined();
  });
});

describe('заказ отправлен на проверку', () => {
  it('новый заказ — покупка со всеми позициями и цель с доходом заказа', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaOrderSubmitted(buildOrder([ORDER_ITEM]), [null, null]);

    expect(containers()).toEqual([
      {
        ecommerce: {
          currencyCode: 'RUB',
          purchase: {
            actionField: { id: 'ORDER-1', revenue: 137700 },
            products: [
              {
                id: 'product-1',
                name: 'Шкаф-купе Милан',
                price: 45900,
                variant: '120x60',
                quantity: 3,
              },
            ],
          },
        },
      },
    ]);
    expect(sentGoals()).toEqual([
      { goal: 'order_submitted', params: { order_price: 137700, currency: 'RUB' } },
    ]);
  });

  it('заказ дополняли новыми товарами — учитываются только новые позиции', () => {
    startYandexMetrika(COUNTER_ID);
    const secondItem: UserOrder['items'][number] = {
      ...ORDER_ITEM,
      id: 'order-item-2',
      productId: 'product-2',
      quantity: 1,
      price: '12500',
      product: { id: 'product-2', name: 'Комод Ларсен', slug: 'komod-larsen' },
    };

    trackYandexMetrikaOrderSubmitted(buildOrder([ORDER_ITEM, secondItem]), [
      null,
      buildOrder([ORDER_ITEM]),
      null,
    ]);

    expect(containers()).toHaveLength(1);
    expect(containers()[0].ecommerce.purchase).toEqual({
      actionField: { id: 'ORDER-1', revenue: 12500 },
      products: [expect.objectContaining({ id: 'product-2', quantity: 1 })],
    });
    expect(sentGoals()).toEqual([
      { goal: 'order_submitted', params: { order_price: 12500, currency: 'RUB' } },
    ]);
  });

  it('заказ этого покупателя другой — все позиции новые', () => {
    startYandexMetrika(COUNTER_ID);
    const otherOrder = buildOrder([ORDER_ITEM]);
    otherOrder.id = 'order-0';

    trackYandexMetrikaOrderSubmitted(buildOrder([ORDER_ITEM]), [otherOrder]);

    expect(containers()[0].ecommerce.purchase?.products).toHaveLength(1);
  });

  it('повторная отправка без новых позиций — покупка второй раз не считается', () => {
    startYandexMetrika(COUNTER_ID);

    trackYandexMetrikaOrderSubmitted(buildOrder([ORDER_ITEM]), [buildOrder([ORDER_ITEM])]);

    expect(containers()).toEqual([]);
    expect(sentGoals()).toEqual([]);
  });

  it('крупный заказ делится на подзаказы в пределах лимита Метрики', () => {
    startYandexMetrika(COUNTER_ID);
    const items = Array.from({ length: 60 }, (_, index): UserOrder['items'][number] => ({
      id: `order-item-${index}`,
      productId: `product-${index}`,
      quantity: 2,
      price: '12500.50',
      product: {
        id: `product-${index}`,
        name: `Дверь межкомнатная глухая белая с фрезеровкой, артика ${index}`,
        slug: `dver-${index}`,
      },
    }));

    trackYandexMetrikaOrderSubmitted(buildOrder(items), [null]);

    const purchases = containers().map((container) => container.ecommerce.purchase);
    expect(purchases.length).toBeGreaterThan(1);
    expect(purchases.map((purchase) => purchase?.actionField.id)).toEqual(
      purchases.map((_, index) => `ORDER-1-${index + 1}`)
    );
    // Ничего не потеряли и не посчитали дважды
    expect(purchases.reduce((sum, purchase) => sum + (purchase?.products.length ?? 0), 0)).toBe(60);
    expect(
      purchases.reduce((sum, purchase) => sum + (purchase?.actionField.revenue ?? 0), 0)
    ).toBeCloseTo(60 * 12500.5 * 2, 2);
    for (const container of containers()) {
      expect(encodedLength(container)).toBeLessThanOrEqual(CONTAINER_MAX_LENGTH);
    }
  });
});
