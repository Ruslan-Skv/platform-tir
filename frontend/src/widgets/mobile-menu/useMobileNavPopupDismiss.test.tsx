/**
 * Закрытие окошка мобильного меню: Escape, клик или касание вне кнопки и окошка, смена страницы.
 */
import { act, fireEvent, renderHook } from '@testing-library/react';

import { useMobileNavPopupDismiss } from './useMobileNavPopupDismiss';

const mockState = { pathname: '/' };

jest.mock('next/navigation', () => ({
  usePathname: () => mockState.pathname,
}));

let anchor: HTMLButtonElement;
let panel: HTMLDivElement;
let outside: HTMLDivElement;

beforeEach(() => {
  anchor = document.createElement('button');
  panel = document.createElement('div');
  outside = document.createElement('div');
  document.body.append(anchor, panel, outside);
});

afterEach(() => {
  document.body.innerHTML = '';
});

function setup(open = true) {
  const onClose = jest.fn();
  const anchorRef = { current: anchor as HTMLElement | null };
  const panelRef = { current: panel as HTMLElement | null };
  const view = renderHook(
    ({ isOpen }: { isOpen: boolean }) =>
      useMobileNavPopupDismiss(isOpen, anchorRef, panelRef, onClose),
    { initialProps: { isOpen: open } }
  );
  return { onClose, view };
}

describe('useMobileNavPopupDismiss', () => {
  it('открытое окошко закрывается по Escape, клику и касанию вне его', () => {
    const { onClose } = setup();
    // Монтирование считается сменой страницы — обработчик вызывается один раз
    onClose.mockClear();

    fireEvent.keyDown(window, { key: 'Escape' });
    expect(onClose).toHaveBeenCalledTimes(1);

    fireEvent.mouseDown(outside);
    expect(onClose).toHaveBeenCalledTimes(2);

    fireEvent.touchStart(outside);
    expect(onClose).toHaveBeenCalledTimes(3);
  });

  it('клик по кнопке, которая открывает окошко, и по самому окошку его не закрывает', () => {
    const { onClose } = setup();
    onClose.mockClear();

    fireEvent.mouseDown(anchor);
    fireEvent.touchStart(panel);
    fireEvent.keyDown(window, { key: 'Enter' });

    expect(onClose).not.toHaveBeenCalled();
  });

  it('закрывается при смене страницы', () => {
    const { onClose, view } = setup();
    onClose.mockClear();

    mockState.pathname = '/blog';
    act(() => view.rerender({ isOpen: true }));

    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it('пока окошко закрыто, ничего не слушает — клики и Escape его не трогают', () => {
    const { onClose, view } = setup();
    onClose.mockClear();

    act(() => view.rerender({ isOpen: false }));
    fireEvent.keyDown(window, { key: 'Escape' });
    fireEvent.mouseDown(outside);

    expect(onClose).not.toHaveBeenCalled();
  });
});
