/**
 * Нижняя панель телефона: кнопки и блок «Прочее» строятся из раскладки бэкенда,
 * а не из зашитого списка. Стили-модули в jest не транслируются: достаточно имён классов.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import type { MouseEvent, ReactNode } from 'react';

import type { MobileNavItem, MobileNavLayout } from '@/shared/api/mobile-nav';

import { MobileBottomNav } from './MobileBottomNav';

jest.mock(
  './MobileBottomNav.module.css',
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
  '@/widgets/mobile-menu/MobileNavMorePanel.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);

const EMPTY_LAYOUT: MobileNavLayout = { variant: 'bottom-more', bottom: [], more: [] };

const mockState = {
  layout: EMPTY_LAYOUT as MobileNavLayout,
  pathname: '/',
  push: jest.fn(),
  isAuthenticated: false,
  role: undefined as string | undefined,
  rolesShowAdminLinkMobile: [] as string[],
  mobileViewVariant: 'classic' as 'classic' | 'floating',
  cartCount: 0,
  compareCount: 0,
  wishlistCount: 0,
  chatSupport: false,
  openChat: jest.fn(),
  openMeasurement: jest.fn(),
  openCallback: jest.fn(),
};

jest.mock('next/navigation', () => ({
  usePathname: () => mockState.pathname,
  useRouter: () => ({ push: mockState.push }),
}));

jest.mock(
  'next/link',
  () =>
    function MockLink({
      href,
      className,
      children,
      onClick,
      'aria-current': ariaCurrent,
    }: {
      href: string;
      className?: string;
      children?: ReactNode;
      onClick?: (e: MouseEvent<HTMLAnchorElement>) => void;
      'aria-current'?: 'page';
    }) {
      return (
        <a href={href} className={className} aria-current={ariaCurrent} onClick={onClick}>
          {children}
        </a>
      );
    }
);

jest.mock('@/shared/lib/contexts/MobileNavContext', () => ({
  useMobileNavLayout: () => mockState.layout,
}));

jest.mock('@/features/auth/context/UserAuthContext', () => ({
  useUserAuth: () => ({
    isAuthenticated: mockState.isAuthenticated,
    user: { role: mockState.role },
  }),
}));

jest.mock('@/features/forms', () => ({
  useFormContext: () => ({
    measurementModal: { open: mockState.openMeasurement },
    callbackModal: { open: mockState.openCallback },
  }),
}));

jest.mock('@/shared/lib/contexts/SitePublicConfigContext', () => ({
  useSitePublicConfig: () => ({
    rolesShowAdminLinkMobile: mockState.rolesShowAdminLinkMobile,
    mobileViewVariant: mockState.mobileViewVariant,
  }),
}));

jest.mock('@/shared/lib/hooks', () => ({
  useCart: () => ({ count: mockState.cartCount }),
  useCompare: () => ({ count: mockState.compareCount }),
  useWishlist: () => ({ count: mockState.wishlistCount }),
}));

jest.mock('@/widgets/chat-support', () => ({
  useChatSupportOpen: () => ({ openChat: mockState.openChat, available: mockState.chatSupport }),
}));

jest.mock('@/widgets/site-decorations', () => ({ MobileGarland: () => null }));

jest.mock('@/shared/config/admin-resources', () => ({
  resolveAdminHomePathForRole: () => '/admin/dashboard',
}));

function nav(id: string, label: string, href: string, icon: string | null = null): MobileNavItem {
  return {
    key: `nav:${id}`,
    kind: 'nav',
    placement: 'bottom',
    label,
    icon,
    href,
    navigationItemId: id,
    systemCode: null,
  };
}

function system(code: string, label: string): MobileNavItem {
  return {
    key: `system:${code}`,
    kind: 'system',
    placement: 'bottom',
    label,
    icon: null,
    href: null,
    navigationItemId: null,
    systemCode: code,
  };
}

function setLayout(
  bottom: MobileNavItem[],
  more: MobileNavItem[],
  variant: MobileNavLayout['variant'] = 'bottom-more'
): void {
  mockState.layout = {
    variant,
    bottom: bottom.map((item) => ({ ...item, placement: 'bottom' as const })),
    more: more.map((item) => ({ ...item, placement: 'more' as const })),
  };
}

/** Прокрутка страницы до `value` (px) — как настоящее событие scroll. */
function scrollTo(value: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value, configurable: true, writable: true });
    fireEvent.scroll(window);
  });
}

beforeEach(() => {
  mockState.layout = EMPTY_LAYOUT;
  mockState.pathname = '/';
  mockState.isAuthenticated = false;
  mockState.role = undefined;
  mockState.rolesShowAdminLinkMobile = [];
  mockState.mobileViewVariant = 'classic';
  scrollTo(0);
  mockState.cartCount = 0;
  mockState.compareCount = 0;
  mockState.wishlistCount = 0;
  mockState.chatSupport = false;
  jest.clearAllMocks();
});

describe('MobileBottomNav', () => {
  it('рисует нижнюю панель и «Прочее» из раскладки — в порядке и с подписями бэкенда', () => {
    setLayout(
      [
        nav('windows', 'Окна', '/windows', 'Window'),
        system('cart', 'Корзина'),
        nav('catalog', 'Каталог', '/catalog/products'),
      ],
      [
        nav('furniture', 'Мебель на заказ', '/furniture'),
        system('measurement', 'Записаться на замер'),
      ]
    );
    render(<MobileBottomNav />);

    const navLandmark = screen.getByRole('navigation', { name: 'Мобильная навигация' });
    const bottomLabels = within(navLandmark)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(bottomLabels).toEqual(['Окна', 'Корзина', 'Каталог']);
    expect(screen.getByRole('link', { name: 'Окна' })).toHaveAttribute('href', '/windows');

    // «Прочее» открывается и показывает свои кнопки в порядке раскладки
    fireEvent.click(screen.getByRole('button', { name: 'Прочее' }));
    const panel = screen.getByRole('dialog', { name: 'Дополнительные разделы' });
    const moreLabels = within(panel)
      .getAllByRole('link')
      .map((link) => link.textContent);
    expect(moreLabels).toEqual(['Мебель на заказ']);
    expect(within(panel).getByRole('button', { name: 'Записаться на замер' })).toBeInTheDocument();
  });

  it('подсвечивает кнопку-ссылку, когда открыт её раздел, и ведёт туда же из «Прочее»', () => {
    setLayout(
      [nav('catalog', 'Каталог', '/catalog/products')],
      [nav('blog', 'Полезные статьи', '/blog')]
    );
    mockState.pathname = '/catalog/products/doors';
    render(<MobileBottomNav />);

    expect(screen.getByRole('link', { name: 'Каталог' })).toHaveAttribute('aria-current', 'page');

    fireEvent.click(screen.getByRole('button', { name: 'Прочее' }));
    fireEvent.click(screen.getByRole('link', { name: 'Полезные статьи' }));
    expect(mockState.push).toHaveBeenCalledWith('/blog');
    // После выбора кнопки панель закрывается
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('кнопка-действие, перенесённая в нижнюю панель, открывает форму и не меняет адрес', () => {
    setLayout(
      [
        system('measurement', 'Записаться на замер'),
        system('callback', 'Заказать обратный звонок'),
      ],
      []
    );
    render(<MobileBottomNav />);

    fireEvent.click(screen.getByRole('button', { name: 'Записаться на замер' }));
    fireEvent.click(screen.getByRole('button', { name: 'Заказать обратный звонок' }));

    expect(mockState.openMeasurement).toHaveBeenCalledTimes(1);
    expect(mockState.openCallback).toHaveBeenCalledTimes(1);
    expect(mockState.push).not.toHaveBeenCalled();
  });

  it('показывает счётчики корзины, сравнения и избранного, где бы они ни стояли', () => {
    setLayout(
      [system('favorites', 'Избранное'), system('cart', 'Корзина')],
      [system('compare', 'Сравнить')]
    );
    mockState.cartCount = 120;
    mockState.wishlistCount = 2;
    mockState.compareCount = 0;
    render(<MobileBottomNav />);

    expect(
      within(screen.getByRole('link', { name: /Корзина/ })).getByText('99+')
    ).toBeInTheDocument();
    expect(
      within(screen.getByRole('link', { name: /Избранное/ })).getByText('2')
    ).toBeInTheDocument();

    // Пустой счётчик значка не рисует
    fireEvent.click(screen.getByRole('button', { name: 'Прочее' }));
    const compare = screen.getByRole('link', { name: 'Сравнить' });
    expect(compare).toHaveAttribute('href', '/compare');
    expect(compare.querySelector('.badge')).not.toBeInTheDocument();
  });

  it('прячет кнопку «Прочее», когда в блоке нет кнопок', () => {
    setLayout([nav('catalog', 'Каталог', '/catalog/products'), system('cart', 'Корзина')], []);
    render(<MobileBottomNav />);

    expect(screen.queryByRole('button', { name: 'Прочее' })).not.toBeInTheDocument();
  });

  it('чат поддержки — только авторизованным, «Админка» — только сотрудникам с доступом', () => {
    setLayout([], [system('chat-support', 'Чат поддержки'), system('admin', 'Админка')]);
    mockState.chatSupport = true;
    mockState.rolesShowAdminLinkMobile = ['SUPER_ADMIN'];

    // Гостю нечего показать в «Прочее» — кнопки блока нет вовсе
    const guest = render(<MobileBottomNav />);
    expect(screen.queryByRole('button', { name: 'Прочее' })).not.toBeInTheDocument();
    guest.unmount();

    // Авторизованный сотрудник видит обе кнопки
    mockState.isAuthenticated = true;
    mockState.role = 'SUPER_ADMIN';
    render(<MobileBottomNav />);
    fireEvent.click(screen.getByRole('button', { name: 'Прочее' }));
    expect(screen.getByRole('link', { name: 'Админка' })).toHaveAttribute(
      'href',
      '/admin/dashboard'
    );
    // Действие закрывает панель
    fireEvent.click(screen.getByRole('button', { name: 'Чат поддержки' }));
    expect(mockState.openChat).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('небезопасный адрес кнопки-ссылки заменяется заглушкой, неизвестные кнопки пропускаются', () => {
    setLayout(
      [nav('bad', 'Опасная', 'javascript:alert(1)'), system('unknown', 'Будущая кнопка')],
      []
    );
    render(<MobileBottomNav />);

    expect(screen.getByRole('link', { name: 'Опасная' })).toHaveAttribute('href', '#');
    expect(screen.queryByText('Будущая кнопка')).not.toBeInTheDocument();
  });

  it('во втором варианте меню (бургер в шапке) кнопки «Прочее» в панели нет — в неё входит шестая кнопка', () => {
    setLayout(
      [
        nav('catalog', 'Каталог', '/catalog/products'),
        nav('windows', 'Окна', '/windows'),
        nav('ceilings', 'Потолки', '/stretch-ceilings'),
        nav('blinds', 'Жалюзи', '/blinds'),
        nav('furniture', 'Мебель', '/furniture'),
        system('cart', 'Корзина'),
      ],
      [system('compare', 'Сравнить'), nav('blog', 'Полезные статьи', '/blog')],
      'header-burger'
    );
    render(<MobileBottomNav />);

    const navLandmark = screen.getByRole('navigation', { name: 'Мобильная навигация' });
    expect(
      within(navLandmark)
        .getAllByRole('link')
        .map((link) => link.textContent)
    ).toEqual(['Каталог', 'Окна', 'Потолки', 'Жалюзи', 'Мебель', 'Корзина']);
    // «Прочее» открывает бургер в шапке — в панели нет ни кнопки, ни окошка
    expect(within(navLandmark).queryByRole('button', { name: 'Прочее' })).not.toBeInTheDocument();
    expect(screen.queryByText('Сравнить')).not.toBeInTheDocument();
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });
});

describe('MobileBottomNav — второй вариант отображения («пилюля» при прокрутке)', () => {
  it('в классическом варианте меню при прокрутке остаётся сплошной полосой', () => {
    render(<MobileBottomNav />);

    scrollTo(600);

    expect(screen.getByRole('navigation', { name: 'Мобильная навигация' })).toHaveClass(
      'bottomNav'
    );
    expect(screen.getByRole('navigation', { name: 'Мобильная навигация' })).not.toHaveClass(
      'bottomNavPill'
    );
  });

  it('во втором варианте при прокрутке меню превращается в «пилюлю», наверху — снова полоса', () => {
    mockState.mobileViewVariant = 'floating';
    render(<MobileBottomNav />);
    const nav = screen.getByRole('navigation', { name: 'Мобильная навигация' });

    scrollTo(600);
    expect(nav).toHaveClass('bottomNavPill');

    // Зона нечувствительности: чуть выше порога пилюля остаётся, наверху — исчезает
    scrollTo(5);
    expect(nav).toHaveClass('bottomNavPill');
    scrollTo(0);
    expect(nav).not.toHaveClass('bottomNavPill');
  });

  it('в «пилюле» кнопки и «Прочее» работают как раньше', () => {
    mockState.mobileViewVariant = 'floating';
    setLayout([system('cart', 'Корзина')], [system('measurement', 'Записаться на замер')]);
    render(<MobileBottomNav />);
    scrollTo(600);

    expect(screen.getByRole('link', { name: 'Корзина' })).toHaveAttribute('href', '/cart');
    fireEvent.click(screen.getByRole('button', { name: 'Прочее' }));
    expect(screen.getByRole('dialog', { name: 'Дополнительные разделы' })).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Записаться на замер' }));
    expect(mockState.openMeasurement).toHaveBeenCalledTimes(1);
  });
});
