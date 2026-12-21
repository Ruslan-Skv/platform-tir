import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { UserRole } from '@prisma/client';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminBackupController } from './admin-backup.controller';

/** Дамп — все данные сайта: доступ к нему не должен случайно расшириться. */
describe('AdminBackupController', () => {
  const controller = AdminBackupController;

  it('маршрут — GET admin/backup/database', () => {
    expect(Reflect.getMetadata(PATH_METADATA, controller)).toBe('admin/backup');
    expect(Reflect.getMetadata(PATH_METADATA, controller.prototype.downloadDatabase)).toBe(
      'database',
    );
  });

  it('доступ — только суперадмину, по JWT', () => {
    expect(Reflect.getMetadata(ROLES_KEY, controller)).toEqual([UserRole.SUPER_ADMIN]);
    const guards = Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[];
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));
  });
});
