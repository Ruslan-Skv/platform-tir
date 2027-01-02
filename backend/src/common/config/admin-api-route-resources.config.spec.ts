import { matchAdminApiResourceRule } from './admin-api-resource-rules.config';
import { resolveAdminApiRouteResource } from './admin-api-route-resources.config';
import { AdminResourcePermissionLevel } from '../types/admin-resource-permission-level';

describe('resolveAdminApiRouteResource', () => {
  it('does not map own profile endpoints to admin.users', () => {
    expect(resolveAdminApiRouteResource('PATCH', '/api/v1/users/me')).toBeNull();
    expect(
      resolveAdminApiRouteResource('GET', '/api/v1/users/me/notification-settings'),
    ).toBeNull();
    expect(resolveAdminApiRouteResource('POST', '/api/v1/users/me/avatar')).toBeNull();
  });

  it('still maps admin user management routes to admin.users', () => {
    expect(resolveAdminApiRouteResource('GET', '/api/v1/users')).toEqual({
      resourceId: 'admin.users',
      isMutation: false,
    });
    expect(resolveAdminApiRouteResource('PATCH', '/api/v1/users/cm123')).toEqual({
      resourceId: 'admin.users',
      isMutation: true,
    });
  });

  it('skips resource check for online meetings (roles checked by controller)', () => {
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/meetings')).toBeNull();
    expect(matchAdminApiResourceRule('POST', '/api/v1/admin/meetings/m1/join')).toBeNull();
    expect(matchAdminApiResourceRule('PATCH', '/api/v1/admin/meetings/m1?x=1')).toBeNull();
  });

  it('maps contract-document-objects to Договора, not settings hub', () => {
    expect(resolveAdminApiRouteResource('GET', '/api/v1/admin/contract-document-objects')).toEqual({
      resourceId: 'admin.contract-documents.repair',
      isMutation: false,
    });
    expect(
      resolveAdminApiRouteResource('POST', '/api/v1/admin/contract-document-objects/auto-sync'),
    ).toEqual({
      resourceId: 'admin.contract-documents.repair',
      isMutation: true,
    });
  });
});

describe('matchAdminApiResourceRule поставщики спецификации «Дверей»', () => {
  const base = '/api/v1/admin/contract-document-packages/doors-settings';

  it('список для спецификации доступен по правам на договоры, а не на раздел «Поставщики»', () => {
    expect(matchAdminApiResourceRule('GET', `${base}/specification-suppliers`)).toEqual({
      resourceId: 'admin.contract-documents.repair',
      level: AdminResourcePermissionLevel.VIEW,
    });
    expect(matchAdminApiResourceRule('GET', base)).toEqual({
      resourceId: 'admin.contract-documents.repair',
      level: AdminResourcePermissionLevel.VIEW,
    });
  });

  it('изменение списка — мутация договоров', () => {
    expect(matchAdminApiResourceRule('PUT', base)).toEqual({
      resourceId: 'admin.contract-documents.repair',
      level: AdminResourcePermissionLevel.EDIT,
    });
  });
});

describe('matchAdminApiResourceRule crm-directions shared reads', () => {
  it('skips resource check for shared CRM direction lookups', () => {
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/crm-directions')).toBeNull();
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/crm-directions/users/list')).toBeNull();
    expect(
      matchAdminApiResourceRule('GET', '/api/v1/admin/crm-directions/users/me/directions'),
    ).toBeNull();
  });

  it('skips resource check for shared office list lookup', () => {
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/offices')).toBeNull();
    expect(
      matchAdminApiResourceRule('GET', '/api/v1/admin/offices?includeInactive=true'),
    ).toBeNull();
  });

  it('skips resource check for shared installer and service-catalog category lookups', () => {
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/installers')).toBeNull();
    expect(
      matchAdminApiResourceRule(
        'GET',
        '/api/v1/admin/service-catalog/categories?includeInactive=true',
      ),
    ).toBeNull();
  });

  it('still guards office detail and mutations via admin.crm.offices', () => {
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/offices/office-1')).toEqual({
      resourceId: 'admin.crm.offices',
      level: AdminResourcePermissionLevel.VIEW,
    });
    expect(matchAdminApiResourceRule('POST', '/api/v1/admin/offices')).toEqual({
      resourceId: 'admin.crm.offices',
      level: AdminResourcePermissionLevel.EDIT,
    });
  });

  it('still guards installer/service-catalog mutations and nested routes', () => {
    expect(matchAdminApiResourceRule('POST', '/api/v1/admin/installers')).toEqual({
      resourceId: 'admin.crm.installers',
      level: AdminResourcePermissionLevel.EDIT,
    });
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/installers/i1')).toEqual({
      resourceId: 'admin.crm.installers',
      level: AdminResourcePermissionLevel.VIEW,
    });
    expect(matchAdminApiResourceRule('POST', '/api/v1/admin/service-catalog/categories')).toEqual({
      resourceId: 'admin.service-catalog',
      level: AdminResourcePermissionLevel.EDIT,
    });
  });

  it('still guards CRM direction mutations via admin.crm', () => {
    expect(matchAdminApiResourceRule('POST', '/api/v1/admin/crm-directions')).toEqual({
      resourceId: 'admin.crm',
      level: AdminResourcePermissionLevel.EDIT,
    });
    expect(
      matchAdminApiResourceRule('PUT', '/api/v1/admin/crm-directions/users/u1/directions'),
    ).toEqual({
      resourceId: 'admin.crm',
      level: AdminResourcePermissionLevel.EDIT,
    });
  });
});

describe('matchAdminApiResourceRule notification bell personal routes', () => {
  it('skips resource check for own settings, delivery prefs, bell and push', () => {
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/notifications/settings')).toBeNull();
    expect(
      matchAdminApiResourceRule('PATCH', '/api/v1/admin/notifications/settings/me'),
    ).toBeNull();
    expect(
      matchAdminApiResourceRule('GET', '/api/v1/admin/notifications/bell/dismissed'),
    ).toBeNull();
    expect(
      matchAdminApiResourceRule('POST', '/api/v1/admin/notifications/bell/dismissed'),
    ).toBeNull();
    expect(
      matchAdminApiResourceRule('GET', '/api/v1/admin/notifications/bell/training'),
    ).toBeNull();
    expect(
      matchAdminApiResourceRule('GET', '/api/v1/admin/notifications/bell/work-days/no-show'),
    ).toBeNull();
    expect(
      matchAdminApiResourceRule('GET', '/api/v1/admin/notifications/push/vapid-public-key'),
    ).toBeNull();
    expect(
      matchAdminApiResourceRule('POST', '/api/v1/admin/notifications/push/subscribe'),
    ).toBeNull();
  });

  it('still guards role/user notification settings via admin.settings.notifications', () => {
    expect(matchAdminApiResourceRule('PATCH', '/api/v1/admin/notifications/settings')).toEqual({
      resourceId: 'admin.settings.notifications',
      level: AdminResourcePermissionLevel.EDIT,
    });
    expect(
      matchAdminApiResourceRule('GET', '/api/v1/admin/notifications/settings/by-role'),
    ).toEqual({
      resourceId: 'admin.settings.notifications',
      level: AdminResourcePermissionLevel.VIEW,
    });
    expect(
      matchAdminApiResourceRule('GET', '/api/v1/admin/notifications/settings/by-user/u1'),
    ).toEqual({
      resourceId: 'admin.settings.notifications',
      level: AdminResourcePermissionLevel.VIEW,
    });
  });

  it('skips resource check for reviews list used by bell, keeps settings protected', () => {
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/reviews')).toBeNull();
    expect(matchAdminApiResourceRule('GET', '/api/v1/admin/reviews/settings')).toEqual({
      resourceId: 'admin.settings.reviews',
      level: AdminResourcePermissionLevel.VIEW,
    });
    expect(matchAdminApiResourceRule('PATCH', '/api/v1/admin/reviews/r1/reply')).toEqual({
      resourceId: 'admin.settings.reviews',
      level: AdminResourcePermissionLevel.EDIT,
    });
  });
});

describe('платёжные ссылки', () => {
  it('маршруты платёжных ссылок относятся к бухгалтерии «Счета на оплату»', () => {
    expect(
      resolveAdminApiRouteResource('POST', '/api/v1/admin/contract-document-payment-links'),
    ).toEqual({ resourceId: 'admin.accounting.invoices', isMutation: true });
    expect(
      resolveAdminApiRouteResource(
        'GET',
        '/api/v1/admin/contract-document-payment-links?packageId=p1',
      ),
    ).toEqual({ resourceId: 'admin.accounting.invoices', isMutation: false });
  });
});
