/**
 * Шаг 2FA при входе: код из приложения завершает вход; при обязательной настройке показывает QR и
 * секрет, затем резервные коды; истёкшая заявка предлагает войти заново.
 */
import { render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';

import {
  TwoFactorApiError,
  completeTwoFactorEnrollment,
  startTwoFactorEnrollment,
  verifyTwoFactorChallenge,
} from '@/shared/api/auth/two-factor';

import { TwoFactorChallenge } from '../TwoFactorChallenge';

jest.mock(
  '../TwoFactorChallenge.module.css',
  () => new Proxy({}, { get: (_, key) => String(key) })
);
jest.mock(
  '../TwoFactorBackupCodes.module.css',
  () => new Proxy({}, { get: (_, key) => String(key) })
);
jest.mock('qrcode', () => ({
  __esModule: true,
  default: { toDataURL: jest.fn().mockResolvedValue('data:image/png;base64,qr') },
}));
jest.mock('@/shared/api/auth/two-factor', () => ({
  ...jest.requireActual('@/shared/api/auth/two-factor'),
  verifyTwoFactorChallenge: jest.fn(),
  startTwoFactorEnrollment: jest.fn(),
  completeTwoFactorEnrollment: jest.fn(),
}));

const payload = { access_token: 'jwt', user: { id: 'u1', email: 'a@b.ru', role: 'ADMIN' } };
const codeInput = () => screen.getByLabelText(/Код подтверждения|Введите код из приложения/i);

beforeEach(() => {
  jest.clearAllMocks();
});

describe('TwoFactorChallenge — подтверждение кодом', () => {
  it('отправляет токен заявки и код, затем передаёт сессию', async () => {
    (verifyTwoFactorChallenge as jest.Mock).mockResolvedValue(payload);
    const onCompleted = jest.fn();
    const onCancel = jest.fn();

    render(
      <TwoFactorChallenge
        step={{ challengeToken: 'tok', enrollment: false }}
        onCompleted={onCompleted}
        onCancel={onCancel}
      />
    );

    const submit = screen.getByRole('button', { name: 'Подтвердить' });
    expect(submit).toBeDisabled();
    await userEvent.type(codeInput(), '123 456');
    await userEvent.click(submit);

    await waitFor(() => expect(onCompleted).toHaveBeenCalledWith(payload));
    expect(verifyTwoFactorChallenge).toHaveBeenCalledWith({
      challengeToken: 'tok',
      code: '123 456',
    });
    expect(onCancel).not.toHaveBeenCalled();
  });

  it('истёкшая заявка: сообщение и кнопка «Войти заново» возвращает ко входу', async () => {
    (verifyTwoFactorChallenge as jest.Mock).mockRejectedValue(
      new TwoFactorApiError(
        'Время подтверждения истекло. Войдите заново.',
        401,
        'TWO_FACTOR_EXPIRED'
      )
    );
    const onCompleted = jest.fn();
    const onCancel = jest.fn();

    render(
      <TwoFactorChallenge
        step={{ challengeToken: 'tok', enrollment: false }}
        onCompleted={onCompleted}
        onCancel={onCancel}
      />
    );

    await userEvent.type(codeInput(), '123456');
    await userEvent.click(screen.getByRole('button', { name: 'Подтвердить' }));

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Время подтверждения истекло. Войдите заново.'
    );
    await userEvent.click(screen.getByRole('button', { name: 'Войти заново' }));
    expect(onCancel).toHaveBeenCalledTimes(1);
    expect(onCompleted).not.toHaveBeenCalled();
  });
});

describe('TwoFactorChallenge — обязательная настройка при входе', () => {
  it('показывает QR и секрет, после кода — резервные коды, и завершает вход', async () => {
    (startTwoFactorEnrollment as jest.Mock).mockResolvedValue({
      otpauthUri: 'otpauth://totp/Платформа:a@b.ru?secret=ABC',
      manualKey: 'ABCD EFGH IJKL',
      accountName: 'a@b.ru',
      issuer: 'Платформа',
    });
    (completeTwoFactorEnrollment as jest.Mock).mockResolvedValue({
      ...payload,
      backupCodes: ['AAAAA-BBBBB', 'CCCCC-DDDDD'],
    });
    const onCompleted = jest.fn();

    render(
      <TwoFactorChallenge
        step={{ challengeToken: 'tok', enrollment: true }}
        onCompleted={onCompleted}
        onCancel={jest.fn()}
      />
    );

    expect(await screen.findByText('ABCD EFGH IJKL')).toBeInTheDocument();
    expect(startTwoFactorEnrollment).toHaveBeenCalledWith('tok');
    await waitFor(() =>
      expect(screen.getByRole('img', { name: /QR-код/ })).toHaveAttribute(
        'src',
        'data:image/png;base64,qr'
      )
    );

    await userEvent.type(codeInput(), '654321');
    await userEvent.click(screen.getByRole('button', { name: 'Включить и войти' }));
    expect(completeTwoFactorEnrollment).toHaveBeenCalledWith({
      challengeToken: 'tok',
      code: '654321',
    });

    // Резервные коды показываются до завершения входа; продолжение — только после отметки
    expect(await screen.findByText('AAAAA-BBBBB')).toBeInTheDocument();
    expect(screen.getByText('CCCCC-DDDDD')).toBeInTheDocument();
    expect(onCompleted).not.toHaveBeenCalled();
    const proceed = screen.getByRole('button', { name: 'Продолжить' });
    expect(proceed).toBeDisabled();
    await userEvent.click(screen.getByRole('checkbox'));
    await userEvent.click(proceed);
    await waitFor(() => expect(onCompleted).toHaveBeenCalledTimes(1));
    expect((onCompleted.mock.calls[0] as unknown[])[0]).toMatchObject({
      access_token: 'jwt',
      backupCodes: ['AAAAA-BBBBB', 'CCCCC-DDDDD'],
    });
  });
});
