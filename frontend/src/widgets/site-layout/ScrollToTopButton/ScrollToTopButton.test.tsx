/**
 * Кнопка «Наверх»: появляется после прокрутки, скрывается у верха страницы, по клику
 * прокручивает начало. Поведение общее для телефона и десктопа (место кнопки — в css).
 * Стили-модули в jest не транслируются: достаточно имён классов.
 */
import { act, fireEvent, render, screen } from '@testing-library/react';

import { ScrollToTopButton } from './ScrollToTopButton';

jest.mock(
  './ScrollToTopButton.module.css',
  () =>
    new Proxy(
      {},
      {
        get: (_, key) =>
          typeof key === 'string' && key.startsWith('__') ? undefined : String(key),
      }
    )
);

/** Прокрутка страницы до `value` (px) — как настоящее событие scroll. */
function scrollTo(value: number) {
  act(() => {
    Object.defineProperty(window, 'scrollY', { value, configurable: true, writable: true });
    fireEvent.scroll(window);
  });
}

const scrollToSpy = jest.spyOn(window, 'scrollTo').mockImplementation(() => {});

beforeEach(() => {
  scrollTo(0);
  scrollToSpy.mockClear();
});

describe('ScrollToTopButton', () => {
  it('в начале страницы кнопки нет — появляется после прокрутки', () => {
    render(<ScrollToTopButton />);
    expect(screen.queryByRole('button', { name: 'Прокрутить наверх' })).not.toBeInTheDocument();

    scrollTo(600);

    expect(screen.getByRole('button', { name: 'Прокрутить наверх' })).toBeInTheDocument();
  });

  it('по клику плавно прокручивает страницу к началу', () => {
    render(<ScrollToTopButton />);
    scrollTo(600);

    fireEvent.click(screen.getByRole('button', { name: 'Прокрутить наверх' }));

    expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'smooth' });
  });

  it('у верха страницы снова скрывается, а на границе порога не мигает', () => {
    render(<ScrollToTopButton />);
    scrollTo(600);

    // Выше порога выхода, но ниже порога появления — кнопка остаётся
    scrollTo(440);
    expect(screen.getByRole('button', { name: 'Прокрутить наверх' })).toBeInTheDocument();

    scrollTo(390);
    expect(screen.queryByRole('button', { name: 'Прокрутить наверх' })).not.toBeInTheDocument();
  });

  it('при системной настройке «уменьшить движение» прокручивает без анимации', () => {
    Object.defineProperty(window, 'matchMedia', {
      configurable: true,
      value: jest.fn().mockReturnValue({ matches: true }),
    });

    try {
      render(<ScrollToTopButton />);
      scrollTo(600);

      fireEvent.click(screen.getByRole('button', { name: 'Прокрутить наверх' }));

      expect(scrollToSpy).toHaveBeenCalledWith({ top: 0, behavior: 'auto' });
    } finally {
      Object.defineProperty(window, 'matchMedia', { configurable: true, value: undefined });
    }
  });
});
