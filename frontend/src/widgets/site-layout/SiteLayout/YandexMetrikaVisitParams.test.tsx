/**
 * Метка визита по авторизации: пока сессия проверяется, ничего не отправляется; дальше —
 * «нет» для гостя и роль для вошедшего.
 */
import { render } from '@testing-library/react';

import { type User, useUserAuth } from '@/features/auth/context/UserAuthContext';
import { setYandexMetrikaVisitParams } from '@/shared/lib/yandex-metrika';

import { YandexMetrikaVisitParams } from './YandexMetrikaVisitParams';

jest.mock('@/features/auth/context/UserAuthContext', () => ({ useUserAuth: jest.fn() }));
jest.mock('@/shared/lib/yandex-metrika', () => ({ setYandexMetrikaVisitParams: jest.fn() }));

const useUserAuthMock = useUserAuth as jest.Mock;
const setVisitParamsMock = setYandexMetrikaVisitParams as jest.Mock;

const USER: User = {
  id: 'user-1',
  email: 'anna@example.com',
  firstName: 'Анна',
  lastName: null,
  role: 'USER',
};

function mockAuth(state: Partial<ReturnType<typeof useUserAuth>>): void {
  useUserAuthMock.mockReturnValue({
    user: null,
    isAuthenticated: false,
    isLoading: false,
    ...state,
  });
}

beforeEach(() => {
  setVisitParamsMock.mockClear();
});

describe('YandexMetrikaVisitParams', () => {
  it('пока сессия проверяется, визит не помечается', () => {
    mockAuth({ isLoading: true });

    render(<YandexMetrikaVisitParams />);

    expect(setVisitParamsMock).not.toHaveBeenCalled();
  });

  it('гость — «Авторизован: нет»', () => {
    mockAuth({});

    render(<YandexMetrikaVisitParams />);

    expect(setVisitParamsMock).toHaveBeenCalledTimes(1);
    expect(setVisitParamsMock).toHaveBeenCalledWith({ Авторизован: 'нет' });
  });

  it('вошедший — «Авторизован: да» и его роль', () => {
    mockAuth({ user: USER, isAuthenticated: true });

    render(<YandexMetrikaVisitParams />);

    expect(setVisitParamsMock).toHaveBeenCalledWith({ Авторизован: 'да', Роль: 'USER' });
  });

  it('вход в ходе визита обновляет метку', () => {
    mockAuth({});
    const { rerender } = render(<YandexMetrikaVisitParams />);

    mockAuth({ user: USER, isAuthenticated: true });
    rerender(<YandexMetrikaVisitParams />);

    expect(setVisitParamsMock.mock.calls).toEqual([
      [{ Авторизован: 'нет' }],
      [{ Авторизован: 'да', Роль: 'USER' }],
    ]);
  });

  it('ничего не рисует', () => {
    mockAuth({});

    const { container } = render(<YandexMetrikaVisitParams />);

    expect(container).toBeEmptyDOMElement();
  });
});
