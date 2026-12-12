/**
 * Окошко «Прочее» мобильного меню: список кнопок — ссылок и действий — и переход по ним.
 * Стили-модули в jest не транслируются: достаточно имён классов.
 */
import { fireEvent, render, screen, within } from '@testing-library/react';

import type { MouseEvent, ReactNode } from 'react';

import { MobileNavMorePanel } from './MobileNavMorePanel';
import type { NavEntry } from './navEntry';

// Объявление функцией: jest поднимает jest.mock выше остальных строк, фабрика должна видеть её сразу
function mockCssProxy() {
  return new Proxy(
    {},
    {
      get: (_, key) => (typeof key === 'string' && key.startsWith('__') ? undefined : String(key)),
    }
  );
}

jest.mock('./MobileNavMorePanel.module.css', mockCssProxy);

const mockState = {
  push: jest.fn(),
};

jest.mock('next/navigation', () => ({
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

const link = (key: string, label: string, href: string): NavEntry => ({
  kind: 'link',
  key,
  href,
  label,
  icon: 'Tag',
  systemCode: null,
  count: 0,
});
const action = (key: string, label: string, onSelect: () => void): NavEntry => ({
  kind: 'action',
  key,
  label,
  icon: null,
  systemCode: 'measurement',
  onSelect,
});

beforeEach(() => {
  jest.clearAllMocks();
});

describe('MobileNavMorePanel', () => {
  it('рисует кнопки в порядке раскладки: ссылки, действия и иконки', () => {
    const onSelect = jest.fn();
    render(
      <MobileNavMorePanel
        id="more-panel"
        entries={[
          link('nav:blog', 'Полезные статьи', '/blog'),
          action('system:m', 'Замер', onSelect),
        ]}
        isLinkActive={() => false}
        onClose={jest.fn()}
      />
    );

    const dialog = screen.getByRole('dialog', { name: 'Дополнительные разделы' });
    expect(within(dialog).getByRole('link', { name: 'Полезные статьи' })).toHaveAttribute(
      'href',
      '/blog'
    );
    expect(within(dialog).getByRole('button', { name: 'Замер' })).toBeInTheDocument();
    // Иконка каждой кнопки: по ключу для ссылки на раздел, по коду — для служебной
    expect(dialog.querySelectorAll('svg')).toHaveLength(2);
  });

  it('подсвечивает кнопку-ссылку текущего раздела и добавляет класс позиции', () => {
    render(
      <MobileNavMorePanel
        id="more-panel"
        entries={[link('nav:blog', 'Блог', '/blog'), link('nav:photo', 'Наши работы', '/photo')]}
        isLinkActive={(href) => href === '/blog'}
        className="myPosition"
        onClose={jest.fn()}
      />
    );

    const dialog = screen.getByRole('dialog');
    expect(dialog).toHaveClass('myPosition');
    expect(within(dialog).getByRole('link', { name: 'Блог' })).toHaveAttribute(
      'aria-current',
      'page'
    );
    expect(within(dialog).getByRole('link', { name: 'Наши работы' })).not.toHaveAttribute(
      'aria-current'
    );
  });

  it('обычный клик по ссылке переходит по адресу и закрывает окошко', () => {
    const onClose = jest.fn();
    render(
      <MobileNavMorePanel
        id="more-panel"
        entries={[link('nav:blog', 'Блог', '/blog')]}
        isLinkActive={() => false}
        onClose={onClose}
      />
    );

    const href = screen.getByRole('link', { name: 'Блог' }).getAttribute('href');
    fireEvent.click(screen.getByRole('link', { name: 'Блог' }));

    expect(href).toBe('/blog');
    expect(mockState.push).toHaveBeenCalledWith('/blog');
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('клик с модификатором (новая вкладка) оставляет переход браузеру, но закрывает окошко', () => {
    const onClose = jest.fn();
    render(
      <MobileNavMorePanel
        id="more-panel"
        entries={[link('nav:blog', 'Блог', '/blog')]}
        isLinkActive={() => false}
        onClose={onClose}
      />
    );

    fireEvent.click(screen.getByRole('link', { name: 'Блог' }), { ctrlKey: true });

    expect(mockState.push).not.toHaveBeenCalled();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('действие выполняется и закрывает окошко, адрес страницы не меняется', () => {
    const onSelect = jest.fn();
    const onClose = jest.fn();
    render(
      <MobileNavMorePanel
        id="more-panel"
        entries={[action('system:m', 'Замер', onSelect)]}
        isLinkActive={() => false}
        onClose={onClose}
      />
    );

    fireEvent.click(screen.getByRole('button', { name: 'Замер' }));

    expect(onSelect).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(mockState.push).not.toHaveBeenCalled();
  });
});
