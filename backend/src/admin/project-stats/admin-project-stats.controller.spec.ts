import { GUARDS_METADATA, PATH_METADATA } from '@nestjs/common/constants';
import { UserRole } from '@prisma/client';

import { JwtAuthGuard } from '../../auth/guards/jwt-auth.guard';
import { ROLES_KEY } from '../../common/decorators/roles.decorator';
import { RolesGuard } from '../../common/guards/roles.guard';
import { AdminProjectStatsController } from './admin-project-stats.controller';

/** Индикатор строк кода — только для суперадмина: доступ к нему не должен случайно расшириться. */
describe('AdminProjectStatsController', () => {
  const controller = AdminProjectStatsController;

  it('маршрут — GET admin/project-stats', () => {
    expect(Reflect.getMetadata(PATH_METADATA, controller)).toBe('admin/project-stats');
    expect(Reflect.getMetadata(PATH_METADATA, controller.prototype.getProjectStats)).toBe('/');
  });

  it('доступ — только суперадмину, по JWT', () => {
    expect(Reflect.getMetadata(ROLES_KEY, controller)).toEqual([UserRole.SUPER_ADMIN]);
    const guards = Reflect.getMetadata(GUARDS_METADATA, controller) as unknown[];
    expect(guards).toEqual(expect.arrayContaining([JwtAuthGuard, RolesGuard]));
  });
});
