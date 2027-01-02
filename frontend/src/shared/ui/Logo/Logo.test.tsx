/**
 * Логотип компании: загруженный файл → встроенный пресет → короткое название.
 * Какой профиль у компонента — решает тест; стили-модули в jest не транслируются.
 */
import { render, screen } from '@testing-library/react';

import type { ReactNode } from 'react';

import type { CompanyProfile } from '@/shared/types/company-profile';

import { Logo } from './Logo';

let mockProfile: CompanyProfile;

jest.mock('@/shared/lib/contexts/SitePublicConfigContext', () => ({
  useCompanyProfile: () => mockProfile,
}));

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./Logo.module.css', mockCssProxy);
jest.mock('@/shared/ui/BadgeTooltip/BadgeTooltip.module.css', mockCssProxy);

jest.mock('next/link', () => {
  function MockLink({
    href,
    children,
    'aria-label': ariaLabel,
  }: {
    href: string;
    children?: ReactNode;
    'aria-label'?: string;
  }) {
    return (
      <a href={href} aria-label={ariaLabel}>
        {children}
      </a>
    );
  }
  return MockLink;
});

const profile = (overrides: Partial<CompanyProfile> = {}): CompanyProfile => ({
  name: 'Территория интерьерных решений',
  shortName: 'ТИР',
  city: '',
  phone: '',
  email: '',
  domain: '',
  siteUrl: '',
  logoUrl: null,
  logoDarkUrl: null,
  brandPreset: '',
  icon192Url: null,
  icon512Url: null,
  faviconUrl: null,
  ogImageUrl: null,
  yandexMetrikaCounterId: null,
  ...overrides,
});

beforeEach(() => {
  mockProfile = profile();
});

describe('Logo', () => {
  it('загруженный логотип — картинка из профиля вместо встроенной графики', () => {
    mockProfile = profile({ logoUrl: '/uploads/company/brand-1.svg', brandPreset: 'tir' });

    const { container } = render(<Logo />);

    const image = screen.getByRole('img', { name: 'ТИР' });
    expect(image).toHaveAttribute('src', '/uploads/company/brand-1.svg');
    expect(container.querySelector('svg')).toBeNull();
  });

  it('для тёмной темы — вторая картинка, светлая остаётся для светлой', () => {
    mockProfile = profile({
      logoUrl: '/uploads/company/light.svg',
      logoDarkUrl: '/uploads/company/dark.svg',
    });

    const { container } = render(<Logo />);

    // Дублирующая тёмная версия скрыта от скринридера, поэтому ищем по разметке
    const images = Array.from(container.querySelectorAll('img'));
    expect(images).toHaveLength(2);
    expect(images[0]).toHaveAttribute('src', '/uploads/company/light.svg');
    expect(images[1]).toHaveAttribute('src', '/uploads/company/dark.svg');
    expect(images[1]).toHaveAttribute('aria-hidden');
  });

  it('без файла, с пресетом «tir» — встроенная фирменная графика', () => {
    mockProfile = profile({ brandPreset: 'tir' });

    const { container } = render(<Logo />);

    expect(container.querySelector('svg')).not.toBeNull();
    expect(screen.queryByRole('img')).toBeNull();
  });

  it('без файла и пресета — короткое название вместо чужой графики', () => {
    mockProfile = profile({ name: 'Ромашка', shortName: 'Ромашка' });

    const { container } = render(<Logo />);

    expect(container.querySelector('svg')).toBeNull();
    expect(screen.getByText('Р')).toBeInTheDocument();
    expect(screen.getByText('Ромашка')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'На главную — Ромашка' })).toHaveAttribute('href', '/');
  });

  it('markOnly — только знак из первой буквы, без названия', () => {
    mockProfile = profile({ name: 'Ромашка', shortName: '' });

    render(<Logo markOnly />);

    expect(screen.getByText('Р')).toBeInTheDocument();
    expect(screen.queryByText('Ромашка')).not.toBeInTheDocument();
  });

  it('название компании — в доступном имени ссылки, если своё не задано', () => {
    mockProfile = profile({ brandPreset: 'tir' });

    render(<Logo />);

    expect(
      screen.getByRole('link', { name: 'На главную — Территория интерьерных решений' })
    ).toBeInTheDocument();
  });

  it('явный ariaLabel важнее названия из профиля', () => {
    mockProfile = profile({ name: 'Ромашка' });

    render(<Logo ariaLabel="Логотип квиза" href="https://example.ru" />);

    expect(screen.getByRole('link', { name: 'Логотип квиза' })).toHaveAttribute(
      'href',
      'https://example.ru'
    );
  });

  it('unlinked — без ссылки', () => {
    mockProfile = profile({ brandPreset: 'tir' });

    render(<Logo unlinked />);

    expect(screen.queryByRole('link')).toBeNull();
  });
});
