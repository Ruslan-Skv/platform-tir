/**
 * Корзина и Метрика: добавление и удаление позиции отмечаются событиями электронной
 * коммерции; позиция, которую сервер не принял, в отчёты не попадает.
 */
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';

import React from 'react';

import * as cartApi from '@/shared/api/cart';
import type { CartItem, CartServiceItem } from '@/shared/api/cart';
import { getUserOrders } from '@/shared/api/user-orders';
import {
  trackYandexMetrikaCartItemAdded,
  trackYandexMetrikaCartItemRemoved,
  trackYandexMetrikaCartServiceAdded,
} from '@/shared/lib/yandex-metrika';

import { CartProvider, useCart } from './CartContext';

jest.mock('@/shared/api/cart', () => ({
  ...jest.requireActual('@/shared/api/cart'),
  addToCart: jest.fn(),
  addServiceToCart: jest.fn(),
  getCart: jest.fn(),
  getCartServiceItems: jest.fn(),
  removeCartItemById: jest.fn(),
}));

jest.mock('@/shared/api/user-orders', () => ({ getUserOrders: jest.fn() }));

jest.mock('@/shared/lib/yandex-metrika', () => ({
  trackYandexMetrikaCartItemAdded: jest.fn(),
  trackYandexMetrikaCartItemRemoved: jest.fn(),
  trackYandexMetrikaCartServiceAdded: jest.fn(),
}));

const PRODUCT_ITEM: CartItem = {
  id: 'cart-item-1',
  userId: 'user-1',
  productId: 'product-1',
  componentId: null,
  cardVariantId: null,
  quantity: 3,
  size: null,
  openingSide: null,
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

const SERVICE_ITEM = {
  id: 'service-cart-1',
  serviceCatalogCategoryId: 'category-2',
  category: { id: 'category-2', name: 'Натяжные потолки', slug: 'natyazhnye-potolki' },
} as CartServiceItem;

/** Показывает корзину и кнопки, которые её меняют */
const Probe: React.FC = () => {
  const { cart, addToCart, removeCartItemById, addServiceToCart } = useCart();
  const [error, setError] = React.useState('');
  return (
    <>
      <span>positions: {cart.length}</span>
      <span>error: {error}</span>
      <button
        type="button"
        onClick={() => void addToCart('product-1', 1).catch(() => setError('add failed'))}
      >
        add product
      </button>
      <button
        type="button"
        onClick={() =>
          void removeCartItemById('cart-item-1').catch(() => setError('remove failed'))
        }
      >
        remove product
      </button>
      <button
        type="button"
        onClick={() =>
          void addServiceToCart('category-2', { items: [{ itemId: 'service-1', quantity: 20 }] })
        }
      >
        add service
      </button>
    </>
  );
};

const renderProvider = () =>
  render(
    <CartProvider>
      <Probe />
    </CartProvider>
  );

beforeEach(() => {
  // Корзина загружается с сервера только для вошедшего
  localStorage.setItem('user_token', 'token');
  jest.mocked(cartApi.getCart).mockResolvedValue([PRODUCT_ITEM]);
  jest.mocked(cartApi.getCartServiceItems).mockResolvedValue([]);
  jest.mocked(getUserOrders).mockResolvedValue([]);
  jest.mocked(cartApi.addToCart).mockReset();
  jest.mocked(cartApi.addServiceToCart).mockReset();
  jest.mocked(cartApi.removeCartItemById).mockReset();
  jest.mocked(trackYandexMetrikaCartItemAdded).mockReset();
  jest.mocked(trackYandexMetrikaCartItemRemoved).mockReset();
  jest.mocked(trackYandexMetrikaCartServiceAdded).mockReset();
});

afterEach(() => {
  cleanup();
  localStorage.clear();
});

describe('CartProvider — события Метрики', () => {
  it('добавление товара — в Метрику уходит новая позиция и добавленное количество', async () => {
    // В корзине уже было 3 таких: сервер вернул позицию с накопленным количеством
    jest.mocked(cartApi.addToCart).mockResolvedValue({ ...PRODUCT_ITEM, quantity: 4 });
    renderProvider();

    fireEvent.click(screen.getByRole('button', { name: 'add product' }));

    await waitFor(() =>
      expect(trackYandexMetrikaCartItemAdded).toHaveBeenCalledWith(
        expect.objectContaining({ id: 'cart-item-1', quantity: 4 }),
        1
      )
    );
  });

  it('сервер не принял позицию — событие не отправляется', async () => {
    jest.mocked(cartApi.addToCart).mockRejectedValue(new Error('Ошибка при добавлении в корзину'));
    renderProvider();

    fireEvent.click(screen.getByRole('button', { name: 'add product' }));

    await waitFor(() => expect(screen.getByText('error: add failed')).toBeInTheDocument());
    expect(trackYandexMetrikaCartItemAdded).not.toHaveBeenCalled();
  });

  it('удаление позиции — событие со всей удалённой позицией', async () => {
    jest.mocked(cartApi.removeCartItemById).mockResolvedValue();
    renderProvider();
    await waitFor(() => expect(screen.getByText('positions: 1')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: 'remove product' }));

    await waitFor(() =>
      expect(trackYandexMetrikaCartItemRemoved).toHaveBeenCalledWith(PRODUCT_ITEM)
    );
  });

  it('добавление услуги — событие с позицией услуги', async () => {
    jest.mocked(cartApi.addServiceToCart).mockResolvedValue(SERVICE_ITEM);
    renderProvider();

    fireEvent.click(screen.getByRole('button', { name: 'add service' }));

    await waitFor(() =>
      expect(trackYandexMetrikaCartServiceAdded).toHaveBeenCalledWith(SERVICE_ITEM)
    );
  });
});
