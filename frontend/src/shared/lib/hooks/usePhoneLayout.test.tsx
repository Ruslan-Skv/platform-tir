/**
 * «Телефон» для форм в модалках: признак берётся из matchMedia и обновляется при смене.
 */
import { act, render, screen } from '@testing-library/react';

import { usePhoneLayout } from './usePhoneLayout';

type Listener = (event: { matches: boolean }) => void;

/** matchMedia как в браузере: слушатели события change и ручная смена признака */
function mockMatchMedia(matches: boolean) {
  const listeners = new Set<Listener>();
  const mq = {
    matches,
    media: '(max-width: 767px)',
    addEventListener: (_: 'change', listener: Listener) => listeners.add(listener),
    removeEventListener: (_: 'change', listener: Listener) => listeners.delete(listener),
    change: (next: boolean) => {
      mq.matches = next;
      listeners.forEach((listener) => listener({ matches: next }));
    },
  };
  Object.defineProperty(window, 'matchMedia', {
    configurable: true,
    writable: true,
    value: (query: string) => {
      expect(query).toBe('(max-width: 767px)');
      return mq;
    },
  });
  return mq;
}

function Probe() {
  return <span>phone: {String(usePhoneLayout())}</span>;
}

describe('usePhoneLayout', () => {
  it('на десктопе — false, на телефоне — true', () => {
    mockMatchMedia(false);
    render(<Probe />);
    expect(screen.getByText('phone: false')).toBeInTheDocument();
  });

  it('следит за шириной окна', () => {
    const mq = mockMatchMedia(false);
    render(<Probe />);

    act(() => mq.change(true));
    expect(screen.getByText('phone: true')).toBeInTheDocument();

    act(() => mq.change(false));
    expect(screen.getByText('phone: false')).toBeInTheDocument();
  });
});
