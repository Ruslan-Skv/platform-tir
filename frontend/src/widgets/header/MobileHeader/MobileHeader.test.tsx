/**
 * Мобильная шапка: классическая и с «пилюлей» (вариант отображения floating из настройки
 * админки). Стили-модули в jest не транслируются: достаточно имён классов — по ним видно,
 * в каком состоянии шапка. Хук прокрутки настоящий: прокрутку имитируем через scrollY
 * и событие scroll.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { CatalogHeaderSearchState } from '../useCatalogHeaderSearch';
import { MobileHeader } from './MobileHeader';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('../Header/Header.module.css', mockCssProxy);
jest.mock('./MobileHeader.module.css', mockCssProxy);
jest.mock('../MobileMoreButton/MobileMoreButton.module.css', mockCssProxy);

const mockState = {
  mobileViewVariant: 'classic' as 'classic' | 'floating',
  pathname: '/',
  back: jest.fn(),
  isDarkTheme: false,
  toggleTheme: jest.fn(),
  openMeasurement: jest.fn(),
  /** Раскладка мобильного меню: бургер в шапке показывается только при header-burger. */
  navEntries: {
    variant: 'bottom-more' as 'bottom-more' | 'header-burger',
    bottom: [] as never[],
    more: [] as never[],
    isLinkActive: () => false,
  },
};

jest.mock('next/navigation', () => ({
  useRouter: () => ({ back: mockState.back }),
  usePathname: () => mockState.pathname,
}));

jest.mock('next/link', () => {
  function MockLink({
    href,
    className,
    children,
    'aria-label': ariaLabel,
  }: {
    href: string;
    className?: string;
    children?: ReactNode;
    'aria-label'?: string;
  }) {
    return (
      <a href={href} className={className} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  return MockLink;
});

// Логотип — простая ссылка на главную: svg и анимации сферы для этих тестов не нужны
const mockLogoHref = '/';
jest.mock('@/shared/ui/Logo', () => ({
  Logo: () => <a href={mockLogoHref}>На главную</a>,
}));

// Подпись локации ряда «локация + телефон» — просто текст: иконка и окошко контактов
// (HeaderLocation) — у компонента локации, здесь не нужны
jest.mock('../HeaderLocation', () => ({
  LocationLabel: () => <span>г. Мурманск</span>,
}));

// Индикатор «открыт хоть один салон» на кружке метки — из кэша контактов (react-query);
// для шапки достаточно, что он не мешает ряду локации
jest.mock('@/features/contacts/useAnySalonOpen', () => ({
  useAnySalonOpen: () => false,
}));

jest.mock('@/features/auth/context/UserAuthContext', () => ({
  useUserAuth: () => ({ isAuthenticated: false, user: null }),
}));

jest.mock('@/features/theme', () => ({
  useTheme: () => ({ isDarkTheme: mockState.isDarkTheme, toggleTheme: mockState.toggleTheme }),
}));

jest.mock('@/features/forms', () => ({
  useFormContext: () => ({
    measurementModal: { open: mockState.openMeasurement },
    callbackModal: { open: jest.fn() },
  }),
}));

// Вариант шапки — из публичной конфигурации; телефон компании — из профиля («Компания и бренд»)
jest.mock('@/shared/lib/contexts/SitePublicConfigContext', () => ({
  useSitePublicConfig: () => ({ mobileViewVariant: mockState.mobileViewVariant }),
  useCompanyContacts: () => ({
    phone: '8 (8152) 60-12-70',
    email: 'skvirya@mail.ru',
    phoneHref: 'tel:+78152601270',
    cityLabel: 'г. Мурманск',
  }),
}));

jest.mock('@/widgets/mobile-menu', () => ({
  // Закрытие поисковой кнопки — настоящим хуком: проверяем клики вне поля и Escape как в браузере
  useMobileNavPopupDismiss: jest.requireActual('@/widgets/mobile-menu/useMobileNavPopupDismiss')
    .useMobileNavPopupDismiss,
  useMobileNavEntries: () => mockState.navEntries,
  MobileNavMorePanel: () => null,
}));

function searchState(overrides: Partial<CatalogHeaderSearchState> = {}): CatalogHeaderSearchState {
  return {
    searchQuery: '',
    suggestions: [],
    listOpen: false,
    loadingSug: false,
    highlight: -1,
    listId: 'mobile-search-suggestions',
    setHighlight: jest.fn(),
    cancelBlurClose: jest.fn(),
    pickSuggestion: jest.fn(),
    handleSearchSubmit: jest.fn(),
    handleInputBlur: jest.fn(),
    handleInputFocus: jest.fn(),
    handleInputChange: jest.fn(),
    handleInputKeyDown: jest.fn(),
    showDropdown: false,
    showEmpty: false,
    ...overrides,
  } as unknown as CatalogHeaderSearchState;
}

/** Прокрутка страницы до `value` (px) — как настоящее событие scroll. */
function scrollTo(value: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value, configurable: true, writable: true });
    fireEvent.scroll(window);
  });
}

beforeEach(() => {
  mockState.mobileViewVariant = 'classic';
  mockState.pathname = '/';
  mockState.isDarkTheme = false;
  mockState.navEntries = {
    variant: 'bottom-more',
    bottom: [],
    more: [],
    isLinkActive: () => false,
  };
  scrollTo(0);
  jest.clearAllMocks();
});

describe('MobileHeader — классический вариант', () => {
  it('рисует ряд логотипа с иконками, под ним ряд «локация + телефон» и ряд «Назад» с поиском', () => {
    const { container } = render(<MobileHeader catalogSearch={searchState()} />);

    expect(container.firstChild).toHaveClass('mobileHeader');
    expect(screen.getByRole('link', { name: 'На главную' })).toBeInTheDocument();
    // Иконки телефона в сплошной шапке нет — номер целиком во втором ряду, ссылкой
    expect(screen.queryByRole('link', { name: 'Позвонить' })).not.toBeInTheDocument();
    expect(screen.getByText('г. Мурманск')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '8 (8152) 60-12-70' })).toHaveAttribute(
      'href',
      'tel:+78152601270'
    );
    expect(screen.getByRole('button', { name: 'Включить тёмную тему' })).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'Личный кабинет' })).toHaveAttribute('href', '/login');
    expect(screen.getByRole('button', { name: 'Назад' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Поиск' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Искать' })).toBeInTheDocument();
  });

  it('ряд «локация + телефон» — сразу под рядом логотипа, над рядом поиска', () => {
    const { container } = render(<MobileHeader catalogSearch={searchState()} />);

    const row = container.querySelector('.locationRow');
    expect(row).toBeInTheDocument();
    expect(row?.previousElementSibling).toHaveClass('mobileHeaderRow');
    expect(row?.nextElementSibling).toHaveClass('mobileSearchRow');
  });

  it('при прокрутке ничего не меняется: ни «пилюли», ни кнопок-иконок; телефон остаётся в ряду', () => {
    const { container } = render(<MobileHeader catalogSearch={searchState()} />);

    scrollTo(600);

    expect(container.firstChild).toHaveClass('mobileHeader');
    expect(screen.getAllByRole('button', { name: 'Назад' })).toHaveLength(1);
    expect(screen.queryByRole('button', { name: 'Записаться на замер' })).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Поиск' })).not.toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Позвонить' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '8 (8152) 60-12-70' })).toBeInTheDocument();
  });
});

describe('MobileHeader — вариант с «пилюлей»', () => {
  beforeEach(() => {
    mockState.mobileViewVariant = 'floating';
  });

  it('в начале страницы — та же шапка, что в классическом варианте, и кнопка замера под «Назад»', () => {
    const { container } = render(<MobileHeader catalogSearch={searchState()} />);

    expect(container.firstChild).toHaveClass('pill');
    expect(container.firstChild).not.toHaveClass('pillScrolled');
    // Ряд поиска на месте и доступен
    expect(screen.getByRole('button', { name: 'Назад' })).toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Поиск' })).toBeInTheDocument();
    // Телефон — номером в ряду под логотипом, иконки нет
    expect(screen.getByText('г. Мурманск')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: '8 (8152) 60-12-70' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Позвонить' })).not.toBeInTheDocument();
    // Кнопка замера видна всегда — пока только под кнопкой «Назад» из ряда поиска
    expect(screen.getByRole('button', { name: 'Записаться на замер' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Поиск' })).not.toBeInTheDocument();
  });

  it('при прокрутке шапка становится «пилюлей»: ряд поиска сворачивается, под ней — «Назад» и «Поиск»', () => {
    const { container } = render(<MobileHeader catalogSearch={searchState()} />);

    scrollTo(600);

    expect(container.firstChild).toHaveClass('pillScrolled');
    // Свёрнутый ряд скрыт от вспомогательных технологий — остаётся одна доступная кнопка «Назад»
    const widgets = container.querySelector('.widgets');
    expect(widgets).toBeInTheDocument();
    expect(
      within(widgets as HTMLElement).getByRole('button', { name: 'Назад' })
    ).toBeInTheDocument();
    expect(
      within(widgets as HTMLElement).getByRole('button', { name: 'Поиск' })
    ).toBeInTheDocument();
    expect(screen.getAllByRole('button', { name: 'Назад' })).toHaveLength(1);
    expect(screen.queryByRole('searchbox', { name: 'Поиск' })).not.toBeInTheDocument();
    // Кнопка замера остаётся на месте — под «Назад», и не дублируется
    expect(screen.getAllByRole('button', { name: 'Записаться на замер' })).toHaveLength(1);
    expect(container.querySelector('.widgets .widgetMeasurement')).not.toBeInTheDocument();
  });

  it('в «пилюле» телефон — иконкой в ряду логотипа, а ряд «локация + телефон» сворачивается', () => {
    const { container } = render(<MobileHeader catalogSearch={searchState()} />);

    scrollTo(600);

    const callLink = screen.getByRole('link', { name: 'Позвонить' });
    expect(callLink).toHaveAttribute('href', 'tel:+78152601270');
    // Иконка — в ряду логотипа, перед иконкой темы
    expect(callLink.closest('.mobileHeaderRow')).not.toBeNull();
    expect(callLink.nextElementSibling).toHaveAccessibleName('Включить тёмную тему');
    // Ряд с номером свёрнут и скрыт от программ чтения с экрана
    expect(container.querySelector('.locationRow')).toHaveAttribute('aria-hidden', 'true');
    expect(screen.queryByRole('link', { name: '8 (8152) 60-12-70' })).not.toBeInTheDocument();
  });

  it('наверху страницы шапка возвращается к сплошной, кнопки «Назад» и «Поиск» исчезают', () => {
    const { container } = render(<MobileHeader catalogSearch={searchState()} />);

    scrollTo(600);
    scrollTo(0);

    expect(container.firstChild).not.toHaveClass('pillScrolled');
    expect(container.querySelector('.widgets')).not.toBeInTheDocument();
    expect(screen.getByRole('searchbox', { name: 'Поиск' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Записаться на замер' })).toBeInTheDocument();
    // Телефон — снова номером в ряду под логотипом
    expect(screen.queryByRole('link', { name: 'Позвонить' })).not.toBeInTheDocument();
    expect(screen.getByRole('link', { name: '8 (8152) 60-12-70' })).toBeInTheDocument();
  });

  it('превращается с началом прокрутки и остаётся «пилюлей», пока страница не наверху', () => {
    const { container } = render(<MobileHeader catalogSearch={searchState()} />);
    const scrolled = () => (container.firstChild as HTMLElement).classList.contains('pillScrolled');

    scrollTo(5);
    expect(scrolled()).toBe(false);
    scrollTo(15);
    expect(scrolled()).toBe(true);
    // Зона нечувствительности: чуть выше порога пилюля не исчезает
    scrollTo(5);
    expect(scrolled()).toBe(true);
    scrollTo(0);
    expect(scrolled()).toBe(false);
  });

  it('«Назад» возвращает на предыдущую страницу, «Записаться на замер» открывает форму замера', () => {
    render(<MobileHeader catalogSearch={searchState()} />);
    scrollTo(600);

    fireEvent.click(screen.getByRole('button', { name: 'Назад' }));
    fireEvent.click(screen.getByRole('button', { name: 'Записаться на замер' }));

    expect(mockState.back).toHaveBeenCalledTimes(1);
    expect(mockState.openMeasurement).toHaveBeenCalledTimes(1);
  });

  it('кнопка замера открывает форму и в начале страницы — до превращения шапки', () => {
    render(<MobileHeader catalogSearch={searchState()} />);

    fireEvent.click(screen.getByRole('button', { name: 'Записаться на замер' }));

    expect(mockState.openMeasurement).toHaveBeenCalledTimes(1);
  });

  describe('кнопка «Поиск» под «пилюлей»', () => {
    it('по нажатию разворачивается в поле и принимает в себя фокус; «Назад» и замер остаются на месте', () => {
      const { container } = render(<MobileHeader catalogSearch={searchState()} />);
      scrollTo(600);

      fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));

      const form = container.querySelector('.floatingSearch') as HTMLFormElement;
      expect(form).toHaveClass('floatingSearchOpen');
      const input = within(form).getByRole('searchbox', { name: 'Поиск' });
      expect(input).toHaveFocus();
      // Лупа на месте: теперь она отправляет поиск
      expect(within(form).getByRole('button', { name: 'Искать' })).toHaveAttribute(
        'aria-expanded',
        'true'
      );
      // Кнопки слева не пропали и доступны
      expect(screen.getByRole('button', { name: 'Назад' })).toBeInTheDocument();
      expect(screen.getByRole('button', { name: 'Записаться на замер' })).toBeInTheDocument();
    });

    it('свёрнутая кнопка не отправляет поиск, а развёрнутое поле — отправляет', () => {
      const catalogSearch = searchState();
      const { container } = render(<MobileHeader catalogSearch={catalogSearch} />);
      scrollTo(600);

      fireEvent.submit(container.querySelector('.floatingSearch') as HTMLFormElement);
      expect(catalogSearch.handleSearchSubmit).not.toHaveBeenCalled();
      expect(container.querySelector('.floatingSearch')).toHaveClass('floatingSearchOpen');

      fireEvent.submit(container.querySelector('.floatingSearch') as HTMLFormElement);
      expect(catalogSearch.handleSearchSubmit).toHaveBeenCalledTimes(1);
    });

    it('свёрнутое поле недоступно ни табом, ни программам чтения с экрана', () => {
      const { container } = render(<MobileHeader catalogSearch={searchState()} />);
      scrollTo(600);

      const input = container.querySelector('.floatingSearch input') as HTMLInputElement;
      expect(input).toHaveAttribute('tabindex', '-1');
      expect(input).toHaveAttribute('aria-hidden', 'true');
    });

    it('сворачивается по Escape, по клику вне поля и при смене страницы; клик по полю не сворачивает', () => {
      const { container, rerender } = render(<MobileHeader catalogSearch={searchState()} />);
      const isOpen = () =>
        container.querySelector('.floatingSearch')?.classList.contains('floatingSearchOpen');
      scrollTo(600);
      const form = container.querySelector('.floatingSearch') as HTMLFormElement;

      fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));
      expect(isOpen()).toBe(true);
      fireEvent.mouseDown(within(form).getByRole('searchbox', { name: 'Поиск' }));
      expect(isOpen()).toBe(true);

      fireEvent.keyDown(window, { key: 'Escape' });
      expect(isOpen()).toBe(false);
      expect(document.body).toHaveFocus();

      fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));
      expect(isOpen()).toBe(true);
      fireEvent.mouseDown(document.body);
      expect(isOpen()).toBe(false);

      fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));
      expect(isOpen()).toBe(true);
      mockState.pathname = '/catalog/products';
      rerender(<MobileHeader catalogSearch={searchState()} />);
      expect(isOpen()).toBe(false);
    });

    it('введённый запрос и подсказки — общие с полем в шапке; список подсказок в документе один', () => {
      const catalogSearch = searchState({
        searchQuery: 'жал',
        showDropdown: true,
        suggestions: [
          { id: 'p1', name: 'Жалюзи день-ночь', slug: 'zhalyuzi', sku: 'A-1', imageUrl: null },
        ],
      });
      const { container } = render(<MobileHeader catalogSearch={catalogSearch} />);

      // В начале страницы подсказки рисует поле в шапке
      expect(document.getElementById(catalogSearch.listId)).toBeInTheDocument();
      expect(screen.getByRole('option', { name: /Жалюзи день-ночь/ })).toBeInTheDocument();

      scrollTo(600);
      fireEvent.click(screen.getByRole('button', { name: 'Поиск' }));

      const form = container.querySelector('.floatingSearch') as HTMLFormElement;
      expect(within(form).getByRole('searchbox', { name: 'Поиск' })).toHaveValue('жал');
      expect(document.querySelectorAll(`#${catalogSearch.listId}`)).toHaveLength(1);
      fireEvent.click(within(form).getByRole('option', { name: /Жалюзи день-ночь/ }));
      expect(catalogSearch.pickSuggestion).toHaveBeenCalledTimes(1);
    });

    it('пока состояние поиска не готово — кнопка есть, но отключена', () => {
      const { container } = render(<MobileHeader catalogSearch={null} />);
      scrollTo(600);

      const form = container.querySelector('.floatingSearch') as HTMLFormElement;
      // Плейсхолдер скрыт от программ чтения с экрана: доступного поиска пока нет
      expect(form).toHaveAttribute('aria-hidden', 'true');
      expect(form.querySelector('button')).toBeDisabled();
      expect(container.querySelector('.floatingSearch input')).not.toBeInTheDocument();
    });
  });
});
