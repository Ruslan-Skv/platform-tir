/**
 * Страница 404: набор ссылок и логотип задаются оболочкой (сайт, админка, квизы).
 */
import { render, screen } from '@testing-library/react';

import type { ReactNode } from 'react';

import { NotFoundPage } from './NotFoundPage';

jest.mock(
  './NotFoundPage.module.css',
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
  'next/link',
  () =>
    function MockLink({ href, children }: { href: string; children?: ReactNode }) {
      return <a href={href}>{children}</a>;
    }
);

jest.mock('@/shared/ui/Logo', () => ({
  Logo: () => <span data-testid="logo">Логотип</span>,
}));

describe('NotFoundPage', () => {
  it('по умолчанию — логотип, главная и каталог', () => {
    render(<NotFoundPage />);

    expect(screen.getByRole('heading', { name: 'Страница не найдена' })).toBeInTheDocument();
    expect(screen.getByTestId('logo')).toBeInTheDocument();
    expect(screen.getByRole('link', { name: 'На главную' })).toHaveAttribute('href', '/');
    expect(screen.getByRole('link', { name: 'Перейти в каталог' })).toHaveAttribute(
      'href',
      '/catalog/products'
    );
  });

  it('для чужой оболочки — без логотипа и со своими ссылками', () => {
    render(
      <NotFoundPage
        withLogo={false}
        fullScreen={false}
        links={[{ href: '/admin', label: 'В админку' }]}
      />
    );

    expect(screen.queryByTestId('logo')).not.toBeInTheDocument();
    expect(screen.getAllByRole('link')).toHaveLength(1);
    expect(screen.getByRole('link', { name: 'В админку' })).toHaveAttribute('href', '/admin');
  });
});
