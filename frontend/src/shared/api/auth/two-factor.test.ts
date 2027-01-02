import { TwoFactorApiError, parseLoginResponse } from './two-factor';

const session = { access_token: 'jwt', user: { id: 'u1', email: 'a@b.ru', role: 'USER' } };

describe('parseLoginResponse', () => {
  it('ответ с токеном — сессия', () => {
    expect(parseLoginResponse(session)).toEqual({ kind: 'session', payload: session });
  });

  it('ответ с twoFactorRequired — шаг 2FA с признаком настройки', () => {
    expect(
      parseLoginResponse({ twoFactorRequired: true, challengeToken: 'tok', enrollment: false })
    ).toEqual({
      kind: 'twoFactor',
      step: { challengeToken: 'tok', enrollment: false },
    });
    expect(parseLoginResponse({ twoFactorRequired: true, challengeToken: 'tok' })).toEqual({
      kind: 'twoFactor',
      step: { challengeToken: 'tok', enrollment: false },
    });
    expect(
      parseLoginResponse({ twoFactorRequired: true, challengeToken: 'tok', enrollment: true })
    ).toEqual({
      kind: 'twoFactor',
      step: { challengeToken: 'tok', enrollment: true },
    });
  });

  it('некорректный ответ — null (нет ни токена, ни заявки)', () => {
    expect(parseLoginResponse(null)).toBeNull();
    expect(parseLoginResponse({})).toBeNull();
    expect(parseLoginResponse({ twoFactorRequired: true })).toBeNull();
    expect(parseLoginResponse({ twoFactorRequired: 'yes', challengeToken: 'tok' })).toBeNull();
    expect(parseLoginResponse({ access_token: 'jwt' })).toBeNull();
    expect(parseLoginResponse({ user: session.user })).toBeNull();
  });
});

describe('TwoFactorApiError', () => {
  it('истёкшая и исчерпанная заявка — терминальные причины (нужно входить заново)', () => {
    expect(new TwoFactorApiError('Время истекло', 401, 'TWO_FACTOR_EXPIRED').isTerminal).toBe(true);
    expect(
      new TwoFactorApiError('Слишком много попыток', 401, 'TWO_FACTOR_TOO_MANY_ATTEMPTS').isTerminal
    ).toBe(true);
    expect(new TwoFactorApiError('Не настроена', 401, 'TWO_FACTOR_NOT_CONFIGURED').isTerminal).toBe(
      true
    );
  });

  it('неверный код и ошибки сети позволяют повторить ввод', () => {
    expect(new TwoFactorApiError('Неверный код', 401, 'TWO_FACTOR_INVALID_CODE').isTerminal).toBe(
      false
    );
    expect(new TwoFactorApiError('Ошибка подключения', 0).isTerminal).toBe(false);
  });
});
