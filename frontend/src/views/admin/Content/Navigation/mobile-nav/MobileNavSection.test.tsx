/**
 * Блок «Мобильное меню» в админке: перенос кнопок между нижней панелью и «Прочее»,
 * порядок, лимит панели, своя подпись и иконка. API подменён.
 * Стили-модули в jest не транслируются: достаточно имён классов.
 */
import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';

import type {
  AdminMobileNavItem,
  AdminMobileNavLayout,
  MobileNavVariant,
} from '@/shared/api/mobile-nav';
import {
  MOBILE_NAV_MAX_BOTTOM_ITEMS,
  getAdminMobileNavLayout,
  saveAdminMobileNavLayout,
} from '@/shared/api/mobile-nav';
import { revalidateNavigationCache } from '@/shared/api/navigation';

import { MobileNavSection } from './MobileNavSection';

jest.mock(
  '../NavigationSectionPage.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);
jest.mock(
  './MobileNavSection.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);

// Как настоящий useAuth: getAuthHeaders стабилен между рендерами (useCallback по токену)
function mockGetAuthHeaders() {
  return { Authorization: 'Bearer test' };
}

jest.mock('@/features/auth', () => ({
  useAuth: () => ({ getAuthHeaders: mockGetAuthHeaders }),
}));

jest.mock('@/shared/api/navigation', () => ({
  revalidateNavigationCache: jest.fn(),
}));

// API подменяем, а лимиты панели (константа) берём настоящие
jest.mock('@/shared/api/mobile-nav', () => ({
  getAdminMobileNavLayout: jest.fn(),
  saveAdminMobileNavLayout: jest.fn(),
  MOBILE_NAV_MAX_BOTTOM_ITEMS:
    jest.requireActual('@/shared/api/mobile-nav').MOBILE_NAV_MAX_BOTTOM_ITEMS,
}));

const mockedGet = getAdminMobileNavLayout as jest.Mock;
const mockedSave = saveAdminMobileNavLayout as jest.Mock;
const mockedRevalidate = revalidateNavigationCache as jest.Mock;

function nav(
  id: string,
  name: string,
  href: string,
  extra: Partial<AdminMobileNavItem> = {}
): AdminMobileNavItem {
  return {
    key: `nav:${id}`,
    kind: 'nav',
    placement: 'bottom',
    label: name,
    icon: null,
    href,
    navigationItemId: id,
    systemCode: null,
    name,
    customLabel: null,
    note: null,
    ...extra,
  };
}

function system(code: string, label: string, note: string | null = null): AdminMobileNavItem {
  return {
    key: `system:${code}`,
    kind: 'system',
    placement: 'bottom',
    label,
    icon: null,
    href: null,
    navigationItemId: null,
    systemCode: code,
    name: label,
    customLabel: null,
    note,
  };
}

function layout(
  bottom: AdminMobileNavItem[],
  more: AdminMobileNavItem[],
  variant: MobileNavVariant = 'bottom-more'
): AdminMobileNavLayout {
  return {
    bottom: bottom.map((item) => ({ ...item, placement: 'bottom' })),
    more: more.map((item) => ({ ...item, placement: 'more' })),
    variant,
    maxBottomItems: MOBILE_NAV_MAX_BOTTOM_ITEMS[variant],
  };
}

type Ref = {
  kind: 'nav' | 'system';
  navigationItemId?: string;
  systemCode?: string;
  label?: string | null;
  icon?: string | null;
};
type Payload = { bottom: Ref[]; more: Ref[]; variant?: MobileNavVariant };

/**
 * Раскладка как после реального сохранения: сервер расставляет кнопки по спискам запроса,
 * берёт из него вариант меню, а для кнопки-ссылки — свою подпись и иконку.
 */
function savedAs(payload: Payload): AdminMobileNavLayout {
  const all = [...current.bottom, ...current.more];
  const variant = payload.variant ?? current.variant;
  const resolve = (
    ref: Ref,
    placement: 'bottom' | 'more',
    sortOrder: number
  ): AdminMobileNavItem => {
    const key = ref.kind === 'nav' ? `nav:${ref.navigationItemId}` : `system:${ref.systemCode}`;
    const base = all.find((item) => item.key === key);
    if (!base) throw new Error(`Неизвестная кнопка: ${key}`);
    if (ref.kind !== 'nav') return { ...base, placement, sortOrder };
    return {
      ...base,
      placement,
      sortOrder,
      customLabel: ref.label ?? null,
      label: ref.label ?? base.name,
      icon: ref.icon ?? null,
    };
  };
  return {
    bottom: payload.bottom.map((ref, index) => resolve(ref, 'bottom', index)),
    more: payload.more.map((ref, index) => resolve(ref, 'more', index)),
    variant,
    maxBottomItems: MOBILE_NAV_MAX_BOTTOM_ITEMS[variant],
  };
}

let current: AdminMobileNavLayout;

beforeEach(() => {
  jest.clearAllMocks();
  current = layout(
    [nav('catalog', 'Каталог', '/catalog/products'), system('compare', 'Сравнить')],
    [
      nav('furniture', 'Мебель на заказ', '/furniture', { label: 'Мебель', customLabel: 'Мебель' }),
      nav('blog', 'Блог', '/blog'),
      system('admin', 'Админка', 'Показывается сотрудникам.'),
    ]
  );
  mockedGet.mockResolvedValue(current);
  mockedSave.mockImplementation(async (payload: Payload) => savedAs(payload));
});

async function renderLoaded() {
  render(<MobileNavSection />);
  expect(await screen.findByRole('heading', { name: 'Нижнее меню' })).toBeInTheDocument();
}

/** Колонка, в которой стоит элемент. */
const columnOf = (el: HTMLElement) => el.closest('div[class*="column"]') as HTMLElement;
/** Строка списка, в которой стоит элемент. */
const rowOf = (el: HTMLElement) => el.closest('li') as HTMLElement;
const rowButton = (label: string, name: string) =>
  within(rowOf(screen.getByText(label))).getByRole('button', { name });

describe('MobileNavSection', () => {
  it('рисует два списка из API: подписи, адреса, счётчик нижней панели и пояснения', async () => {
    await renderLoaded();

    expect(getAdminMobileNavLayout).toHaveBeenCalledTimes(1);
    const bottom = columnOf(screen.getByText('Каталог'));
    expect(within(bottom).getByText('Заполнено 2 из 5')).toBeInTheDocument();
    expect(bottom.querySelectorAll('li')).toHaveLength(2);
    expect(within(bottom).getByText('/catalog/products')).toBeInTheDocument();
    expect(within(bottom).queryByText('Кнопок:')).not.toBeInTheDocument();

    const more = columnOf(screen.getByText('Админка'));
    expect(within(more).getByText('Кнопок: 3')).toBeInTheDocument();
    // Своя подпись отличается от названия пункта меню — рядом показываем исходное
    expect(within(more).getByText('/furniture · в меню «Мебель на заказ»')).toBeInTheDocument();
    expect(within(more).getByText('/blog')).toBeInTheDocument();
    expect(within(more).getByText('Показывается сотрудникам.')).toBeInTheDocument();
  });

  it('«В «Прочее»» переносит кнопку в конец блока и сохраняет раскладку целиком', async () => {
    await renderLoaded();

    fireEvent.click(rowButton('Каталог', 'В «Прочее»'));

    await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));
    expect(mockedSave.mock.calls[0][0]).toEqual({
      bottom: [{ kind: 'system', systemCode: 'compare' }],
      more: [
        { kind: 'nav', navigationItemId: 'furniture', label: 'Мебель', icon: null },
        { kind: 'nav', navigationItemId: 'blog', label: null, icon: null },
        { kind: 'system', systemCode: 'admin' },
        { kind: 'nav', navigationItemId: 'catalog', label: null, icon: null },
      ],
    });
    expect(mockedRevalidate).toHaveBeenCalledTimes(1);
    // Раскладка в интерфейсе — та, что вернул сервер
    await waitFor(() =>
      expect(within(columnOf(screen.getByText('Админка'))).getByText('Каталог')).toBeInTheDocument()
    );
    expect(
      within(columnOf(screen.getByText('Сравнить'))).queryByText('Каталог')
    ).not.toBeInTheDocument();
  });

  it('«В нижнее меню» переносит кнопку из «Прочее» в панель', async () => {
    await renderLoaded();

    fireEvent.click(rowButton('Блог', 'В нижнее меню'));

    await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));
    const payload = mockedSave.mock.calls[0][0] as {
      bottom: Array<{ navigationItemId?: string; systemCode?: string }>;
    };
    expect(payload.bottom.map((r) => r.navigationItemId ?? r.systemCode)).toEqual([
      'catalog',
      'compare',
      'blog',
    ]);
  });

  it('когда панель заполнена, «В нижнее меню» недоступно и ничего не отправляет', async () => {
    current = layout(
      ['a', 'b', 'c', 'd', 'e'].map((id) => nav(id, `Раздел ${id}`, `/${id}`)),
      [nav('furniture', 'Мебель на заказ', '/furniture')]
    );
    mockedGet.mockResolvedValue(current);
    await renderLoaded();
    expect(screen.getByText('Заполнено 5 из 5')).toBeInTheDocument();

    const move = rowButton('Мебель на заказ', 'В нижнее меню');
    expect(move).toBeDisabled();
    expect(move).toHaveAttribute('title', expect.stringContaining('не больше 5 кнопок'));
    expect(mockedSave).not.toHaveBeenCalled();
  });

  it('стрелки меняют кнопку местами с соседней внутри списка', async () => {
    current = layout(
      [],
      [nav('a', 'Первый', '/a'), nav('b', 'Второй', '/b'), nav('c', 'Третий', '/c')]
    );
    mockedGet.mockResolvedValue(current);
    await renderLoaded();
    // Крайние кнопки списка двигать некуда
    expect(rowButton('Первый', 'Поднять')).toBeDisabled();
    expect(rowButton('Третий', 'Опустить')).toBeDisabled();

    fireEvent.click(rowButton('Третий', 'Поднять'));

    await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));
    const payload = mockedSave.mock.calls[0][0] as { more: Array<{ navigationItemId: string }> };
    expect(payload.more.map((r) => r.navigationItemId)).toEqual(['a', 'c', 'b']);
  });

  it('своя подпись и иконка сохраняются для кнопки-ссылки; пустые — сбрасываются', async () => {
    await renderLoaded();

    // Кнопка-ссылка редактируется, служебная — нет
    expect(
      within(rowOf(screen.getByText('Сравнить'))).queryByText('Подпись и иконка')
    ).not.toBeInTheDocument();
    fireEvent.click(rowButton('Блог', 'Подпись и иконка'));
    fireEvent.change(screen.getByPlaceholderText('Блог'), { target: { value: 'Статьи' } });
    fireEvent.click(screen.getByRole('button', { name: 'DocumentText' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));
    type Ref = { navigationItemId?: string; label?: string | null; icon?: string | null };
    const first = mockedSave.mock.calls[0][0] as { bottom: Ref[]; more: Ref[] };
    expect(first.more.find((r) => r.navigationItemId === 'blog')).toEqual({
      kind: 'nav',
      navigationItemId: 'blog',
      label: 'Статьи',
      icon: 'DocumentText',
    });
    // Остальные кнопки передаются как были
    expect(first.more.find((r) => r.navigationItemId === 'furniture')).toMatchObject({
      label: 'Мебель',
      icon: null,
    });
    await waitFor(() =>
      expect(screen.queryByRole('button', { name: 'Сохранить' })).not.toBeInTheDocument()
    );

    // Пустая подпись и «По умолчанию» — сброс
    fireEvent.click(rowButton('Мебель', 'Подпись и иконка'));
    fireEvent.change(screen.getByPlaceholderText('Мебель на заказ'), { target: { value: '   ' } });
    fireEvent.click(screen.getByRole('button', { name: 'По умолчанию' }));
    fireEvent.click(screen.getByRole('button', { name: 'Сохранить' }));

    await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(2));
    const second = mockedSave.mock.calls[1][0] as { more: Ref[] };
    expect(second.more.find((r) => r.navigationItemId === 'furniture')).toMatchObject({
      label: null,
      icon: null,
    });
  });

  it('при ошибке загрузки предлагает повторить и не ломает страницу', async () => {
    mockedGet.mockRejectedValue(new Error('network'));
    render(<MobileNavSection />);

    expect(await screen.findByRole('button', { name: 'Повторить' })).toBeInTheDocument();
    expect(screen.getByRole('heading', { name: 'Мобильное меню' })).toBeInTheDocument();

    mockedGet.mockResolvedValue(current);
    fireEvent.click(screen.getByRole('button', { name: 'Повторить' }));
    expect(await screen.findByText('Каталог')).toBeInTheDocument();
  });

  it('ошибку сервера показывает текстом и оставляет раскладку на месте', async () => {
    mockedSave.mockRejectedValue(new Error('Ошибка сохранения раскладки'));
    await renderLoaded();

    fireEvent.click(rowButton('Каталог', 'В «Прочее»'));

    expect(await screen.findByText('Ошибка сохранения раскладки')).toBeInTheDocument();
    expect(within(columnOf(screen.getByText('Сравнить'))).getByText('Каталог')).toBeInTheDocument();
  });

  describe('вариант меню — где открывается «Прочее»', () => {
    const radio = (name: RegExp) => screen.getByRole('radio', { name });

    it('по умолчанию выбран вариант с кнопкой «Прочее» в нижней панели', async () => {
      await renderLoaded();

      expect(radio(/Кнопка «Прочее» в нижней панели/)).toBeChecked();
      expect(radio(/Кнопка-бургер в шапке/)).not.toBeChecked();
      expect(screen.getByText('Заполнено 2 из 5')).toBeInTheDocument();
    });

    it('бургер в шапке включается сразу: вариант сохраняется вместе с раскладкой, в панели становится 6 мест', async () => {
      await renderLoaded();

      fireEvent.click(radio(/Кнопка-бургер в шапке/));

      await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));
      const payload = mockedSave.mock.calls[0][0] as Payload;
      expect(payload.variant).toBe('header-burger');
      // Списки кнопок уходят на сервер как есть
      expect(payload.bottom.map((r) => r.navigationItemId ?? r.systemCode)).toEqual([
        'catalog',
        'compare',
      ]);
      expect(mockedRevalidate).toHaveBeenCalledTimes(1);

      await waitFor(() => expect(screen.getByText('Заполнено 2 из 6')).toBeInTheDocument());
      expect(radio(/Кнопка-бургер в шапке/)).toBeChecked();
      expect(
        screen.getByText(`Открывается бургером в шапке · кнопок: ${current.more.length}`)
      ).toBeInTheDocument();
    });

    it('вернуть «Прочее» в панель нельзя, пока в ней шесть кнопок', async () => {
      current = layout(
        ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => nav(id, `Раздел ${id}`, `/${id}`)),
        [],
        'header-burger'
      );
      mockedGet.mockResolvedValue(current);
      await renderLoaded();

      // Шестая кнопка занимает место «Прочее» — вариант недоступен, раскладка не отправляется
      const bottomMore = radio(/Кнопка «Прочее» в нижней панели/);
      expect(bottomMore).toBeDisabled();
      expect(bottomMore).toHaveAttribute('title', expect.stringContaining('не больше 5 кнопок'));
      expect(screen.getByText(/В нижнем меню сейчас 6 кнопок/)).toBeInTheDocument();
      fireEvent.click(bottomMore);
      expect(mockedSave).not.toHaveBeenCalled();
    });

    it('после переноса лишней кнопки в «Прочее» вариант с кнопкой снова доступен', async () => {
      current = layout(
        ['a', 'b', 'c', 'd', 'e', 'f'].map((id) => nav(id, `Раздел ${id}`, `/${id}`)),
        [],
        'header-burger'
      );
      mockedGet.mockResolvedValue(current);
      await renderLoaded();

      fireEvent.click(rowButton('Раздел f', 'В «Прочее»'));
      await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));

      const bottomMore = await waitFor(() => {
        const el = radio(/Кнопка «Прочее» в нижней панели/);
        expect(el).toBeEnabled();
        return el;
      });
      fireEvent.click(bottomMore);

      await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(2));
      expect((mockedSave.mock.calls[1][0] as Payload).variant).toBe('bottom-more');
      await waitFor(() => expect(screen.getByText('Заполнено 5 из 5')).toBeInTheDocument());
      expect(radio(/Кнопка «Прочее» в нижней панели/)).toBeChecked();
    });

    it('при варианте с бургером шестая кнопка входит в нижнюю панель', async () => {
      current = layout(
        ['a', 'b', 'c', 'd', 'e'].map((id) => nav(id, `Раздел ${id}`, `/${id}`)),
        [nav('furniture', 'Мебель на заказ', '/furniture')],
        'header-burger'
      );
      mockedGet.mockResolvedValue(current);
      await renderLoaded();

      const move = rowButton('Мебель на заказ', 'В нижнее меню');
      expect(move).toBeEnabled();
      fireEvent.click(move);

      await waitFor(() => expect(mockedSave).toHaveBeenCalledTimes(1));
      const payload = mockedSave.mock.calls[0][0] as Payload;
      expect(payload.bottom).toHaveLength(MOBILE_NAV_MAX_BOTTOM_ITEMS['header-burger']);
    });
  });
});
