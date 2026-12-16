/**
 * Страница 404: при переходе без перезагрузки она внутри layout'а сайта (счётчик уже подключён,
 * своя шапка), при прямой загрузке — сама по себе под корневым layout'ом.
 */
import { render, screen } from '@testing-library/react';

import { InsideSiteLayoutContext } from '@/widgets/site-layout';

import { SiteNotFoundPage } from './SiteNotFoundPage';

const mockTrackNotFound = jest.fn();

jest.mock('@/features/yandex-metrika', () => ({
  YandexMetrika: () => <div data-testid="metrika" />,
}));

jest.mock('@/shared/lib/yandex-metrika', () => ({
  trackYandexMetrikaNotFoundPage: (...args: unknown[]) => mockTrackNotFound(...args),
}));

// Значения по умолчанию — как у настоящего компонента
jest.mock('@/shared/ui/NotFoundPage', () => ({
  NotFoundPage: ({
    withLogo = true,
    fullScreen = true,
  }: {
    withLogo?: boolean;
    fullScreen?: boolean;
  }) => (
    <div
      data-testid="not-found-page"
      data-logo={String(withLogo)}
      data-full-screen={String(fullScreen)}
    />
  ),
}));

// Контекст без тяжёлого layout'а сайта
jest.mock('@/widgets/site-layout', () => {
  const React = require('react');
  return { InsideSiteLayoutContext: React.createContext(false) };
});

describe('SiteNotFoundPage', () => {
  beforeEach(() => {
    mockTrackNotFound.mockClear();
    window.history.replaceState(null, '', '/blog/no-such-post');
  });

  it('помечает визит как 404 с адресом страницы', () => {
    render(<SiteNotFoundPage />);

    expect(mockTrackNotFound).toHaveBeenCalledWith('/blog/no-such-post');
  });

  it('при прямой загрузке — отдельная страница со счётчиком', () => {
    render(<SiteNotFoundPage />);

    expect(screen.getByTestId('metrika')).toBeInTheDocument();
    expect(screen.getByTestId('not-found-page')).toHaveAttribute('data-logo', 'true');
    expect(screen.getByTestId('not-found-page')).toHaveAttribute('data-full-screen', 'true');
  });

  it("внутри layout'а сайта — без второго счётчика и как раздел сайта", () => {
    render(
      <InsideSiteLayoutContext.Provider value>
        <SiteNotFoundPage />
      </InsideSiteLayoutContext.Provider>
    );

    expect(screen.queryByTestId('metrika')).not.toBeInTheDocument();
    expect(screen.getByTestId('not-found-page')).toHaveAttribute('data-logo', 'false');
    expect(screen.getByTestId('not-found-page')).toHaveAttribute('data-full-screen', 'false');
  });
});
