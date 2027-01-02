import { AuthSettingsService, DEFAULT_TWO_FACTOR_REQUIRED_ROLES } from './auth-settings.service';
import { PrismaService } from '../database/prisma.service';

describe('AuthSettingsService: 2FA по умолчанию не обязательна', () => {
  let findUnique: jest.Mock;
  let service: AuthSettingsService;

  beforeEach(() => {
    findUnique = jest.fn();
    service = new AuthSettingsService({
      authSettings: { findUnique },
    } as unknown as PrismaService);
  });

  it('дефолт — пустой список ролей: никто не обязан настраивать 2FA', () => {
    expect(DEFAULT_TWO_FACTOR_REQUIRED_ROLES).toEqual([]);
  });

  it('пока строки настроек нет — роли не требуются', async () => {
    findUnique.mockResolvedValue(null);
    expect(await service.getTwoFactorRequiredRoles()).toEqual([]);
    expect((await service.getSettings()).twoFactorRequiredRoles).toEqual([]);
  });

  it('список ролей берётся из настроек, когда он задан вручную', async () => {
    findUnique.mockResolvedValue({ twoFactorRequiredRoles: ['SUPER_ADMIN'] });
    expect(await service.getTwoFactorRequiredRoles()).toEqual(['SUPER_ADMIN']);
  });

  it('пустой список в настройках не подменяется дефолтом', async () => {
    findUnique.mockResolvedValue({ twoFactorRequiredRoles: [] });
    expect(await service.getTwoFactorRequiredRoles()).toEqual([]);
  });
});
