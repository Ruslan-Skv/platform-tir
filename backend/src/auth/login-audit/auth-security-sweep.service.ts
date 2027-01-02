import { Injectable, Logger, OnModuleDestroy, OnModuleInit } from '@nestjs/common';
import { LoginAuditService } from './login-audit.service';
import { TwoFactorService } from '../two-factor/two-factor.service';

const SWEEP_INTERVAL_MS = 24 * 60 * 60_000;

/**
 * Ежесуточная уборка данных безопасности: истёкшие заявки шага 2FA и события входа
 * старше срока хранения. Запускается при старте приложения, чтобы короткоживущие
 * экземпляры тоже успевали почистить журнал.
 */
@Injectable()
export class AuthSecuritySweepService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(AuthSecuritySweepService.name);
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly loginAudit: LoginAuditService,
    private readonly twoFactor: TwoFactorService,
  ) {}

  onModuleInit() {
    void this.run();
    this.timer = setInterval(() => void this.run(), SWEEP_INTERVAL_MS);
  }

  onModuleDestroy() {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
  }

  async run(now = new Date()): Promise<{ deletedChallenges: number; deletedLoginEvents: number }> {
    try {
      const [deletedChallenges, deletedLoginEvents] = await Promise.all([
        this.twoFactor.sweepChallenges(now),
        this.loginAudit.sweep(now),
      ]);
      return { deletedChallenges, deletedLoginEvents };
    } catch (error) {
      // Уборка повторится через сутки; сбой (например, БД недоступна) не должен ронять процесс
      const message = error instanceof Error ? error.message : String(error);
      this.logger.warn(`Уборка данных безопасности не удалась: ${message}`);
      return { deletedChallenges: 0, deletedLoginEvents: 0 };
    }
  }
}
