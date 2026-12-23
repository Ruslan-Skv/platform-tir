import { GUARDS_METADATA } from '@nestjs/common/constants';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminNotificationsController } from './admin-notifications.controller';

describe('AdminNotificationsController: невыходы на работу', () => {
  it('фид невыходов доступен только суперадмину и админу', () => {
    const handler = AdminNotificationsController.prototype.getBellWorkDayNoShowFeed;

    expect(Reflect.getMetadata(ROLES_KEY, handler)).toEqual(['SUPER_ADMIN', 'ADMIN']);
    expect(Reflect.getMetadata(GUARDS_METADATA, handler)).toContain(RolesGuard);
  });

  it('фид остальных событий учёта рабочего времени остаётся общим', () => {
    const handler = AdminNotificationsController.prototype.getBellWorkDayFeed;

    expect(Reflect.getMetadata(ROLES_KEY, handler)).toBeUndefined();
  });
});
