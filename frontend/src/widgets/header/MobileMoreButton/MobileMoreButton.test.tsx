/**
 * Кнопка-бургер в мобильной шапке — второй вариант мобильного меню: появляется только
 * при варианте header-burger и открывает список «Прочее» под шапкой.
 * Стили-модули в jest не транслируются: достаточно имён классов. Мобильное меню подменено.
 */
import { act, fireEvent, render, screen, within } from '@testing-library/react';

import type { MouseEvent, RefObject } from 'react';

import type { NavEntry } from '@/widgets/mobile-menu';

import { MobileMoreButton } from './MobileMoreButton';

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
jest.mock('./MobileMoreButton.module.css', mockCssProxy);

const mockState = {
  entries: {
    variant: 'bottom-more' as 'bottom-more' | 'header-burger',
    bottom: [] as NavEntry[],
    more: [] as NavEntry[],
    isLinkActive: () => false,
  },
  push: jest.fn(),
  openMeasurement: jest.fn(),
  /** С чем бургер вызвал закрытие окошка: флаг, ссылки на кнопку и окошко, обработчик. */
  dismiss: null as null | {
    open: boolean;
    anchorRef: RefObject<HTMLElement | null>;
    panelRef: RefObject<HTMLElement | null>;
    onClose: () => void;
  },
};

const link = (key: string, label: string, href: string): NavEntry => ({
  kind: 'link',
  key,
  href,
  label,
  icon: null,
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

jest.mock('@/widgets/mobile-menu', () => {
  const React = require('react');
  return {
    useMobileNavEntries: () => mockState.entries,
    useMobileNavPopupDismiss: (
      open: boolean,
      anchorRef: RefObject<HTMLElement | null>,
      panelRef: RefObject<HTMLElement | null>,
      onClose: () => void
    ) => {
      mockState.dismiss = { open, anchorRef, panelRef, onClose };
    },
    // Окошко «Прочее»: список кнопок; после перехода или действия закрывается
    MobileNavMorePanel: ({
      id,
      entries,
      onClose,
    }: {
      id: string;
      entries: NavEntry[];
      onClose: () => void;
    }) =>
      React.createElement(
        'div',
        { id, role: 'dialog', 'aria-label': 'Дополнительные разделы' },
        entries.map((entry: NavEntry) =>
          entry.kind === 'action'
            ? React.createElement(
                'button',
                {
                  key: entry.key,
                  type: 'button',
                  onClick: () => {
                    entry.onSelect();
                    onClose();
                  },
                },
                entry.label
              )
            : React.createElement(
                'a',
                {
                  key: entry.key,
                  href: entry.href,
                  onClick: (e: MouseEvent<HTMLAnchorElement>) => {
                    e.preventDefault();
                    mockState.push(entry.href);
                    onClose();
                  },
                },
                entry.label
              )
        )
      ),
  };
});

beforeEach(() => {
  mockState.entries = { variant: 'bottom-more', bottom: [], more: [], isLinkActive: () => false };
  mockState.dismiss = null;
  jest.clearAllMocks();
});

describe('MobileMoreButton', () => {
  it('при первом варианте меню («Прочее» в нижней панели) бургера в шапке нет', () => {
    mockState.entries.variant = 'bottom-more';
    mockState.entries.more = [link('nav:blog', 'Полезные статьи', '/blog')];
    render(<MobileMoreButton />);

    expect(screen.queryByRole('button', { name: /меню/ })).not.toBeInTheDocument();
    expect(mockState.dismiss?.open).toBe(false);
  });

  it('при втором варианте бургер открывает под шапкой всё содержимое «Прочее»', () => {
    mockState.entries.variant = 'header-burger';
    mockState.entries.more = [
      link('nav:blog', 'Полезные статьи', '/blog'),
      action('system:measurement', 'Записаться на замер', mockState.openMeasurement),
    ];
    render(<MobileMoreButton />);

    const burger = screen.getByRole('button', { name: 'Открыть меню' });
    expect(burger).toHaveAttribute('aria-expanded', 'false');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(mockState.dismiss?.open).toBe(false);
    // Закрытие следит за кликами вне самой кнопки и её окошка
    expect(mockState.dismiss?.anchorRef?.current).toContainElement(burger);

    fireEvent.click(burger);

    expect(screen.getByRole('button', { name: 'Закрыть меню' })).toHaveAttribute(
      'aria-expanded',
      'true'
    );
    const panel = screen.getByRole('dialog', { name: 'Дополнительные разделы' });
    expect(within(panel).getByRole('link', { name: 'Полезные статьи' })).toHaveAttribute(
      'href',
      '/blog'
    );
    expect(within(panel).getByRole('button', { name: 'Записаться на замер' })).toBeInTheDocument();
    expect(mockState.dismiss?.open).toBe(true);

    // Переход по кнопке закрывает окошко
    fireEvent.click(within(panel).getByRole('link', { name: 'Полезные статьи' }));
    expect(mockState.push).toHaveBeenCalledWith('/blog');
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('повторный клик и действие закрывают окошко; закрытие передаётся при смене страницы', () => {
    mockState.entries.variant = 'header-burger';
    mockState.entries.more = [
      action('system:measurement', 'Записаться на замер', mockState.openMeasurement),
    ];
    render(<MobileMoreButton />);

    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }));
    fireEvent.click(screen.getByRole('button', { name: 'Записаться на замер' }));
    expect(mockState.openMeasurement).toHaveBeenCalledTimes(1);
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Закрыть меню' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();

    // Хук закрытия сам закрывает окошко при смене страницы — бургер передал ему свой обработчик
    fireEvent.click(screen.getByRole('button', { name: 'Открыть меню' }));
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    act(() => mockState.dismiss?.onClose());
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
  });

  it('если в «Прочее» нет кнопок, бургер не показывается даже при втором варианте', () => {
    mockState.entries.variant = 'header-burger';
    mockState.entries.more = [];
    render(<MobileMoreButton />);

    expect(screen.queryByRole('button', { name: /меню/ })).not.toBeInTheDocument();
  });
});
