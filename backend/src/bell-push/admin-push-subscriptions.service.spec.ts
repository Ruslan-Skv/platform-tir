import * as webpush from 'web-push';

import {
  AdminPushPayload,
  AdminPushSubscriptionsService,
} from './admin-push-subscriptions.service';

jest.mock('web-push', () => ({ setVapidDetails: jest.fn(), sendNotification: jest.fn() }));

const sendNotificationMock = webpush.sendNotification as jest.Mock;

const subscription = { id: 's1', endpoint: 'https://push.example.ru/x', p256dh: 'k', auth: 'a' };

function setup(profile: { icon192Url: string | null; faviconUrl: string | null }) {
  const env: Record<string, string> = {
    VAPID_PUBLIC_KEY: 'BJDummyPublicKeyDummyPublicKeyDummyPublicKeyDummyPublicKey',
    VAPID_PRIVATE_KEY: 'dummy-private-key',
  };
  const prisma = {
    adminPushSubscription: {
      findMany: jest.fn(async () => [subscription]),
      delete: jest.fn(),
    },
  };
  const config = { get: jest.fn((key: string) => env[key]) };
  const companyProfile = { getEffective: jest.fn(async () => profile) };
  const service = new AdminPushSubscriptionsService(
    prisma as unknown as ConstructorParameters<typeof AdminPushSubscriptionsService>[0],
    config as unknown as ConstructorParameters<typeof AdminPushSubscriptionsService>[1],
    companyProfile as unknown as ConstructorParameters<typeof AdminPushSubscriptionsService>[2],
  );
  return { service, prisma, companyProfile };
}

const payload: AdminPushPayload = { title: 'Новая заявка', body: 'Текст', url: '/admin/leads' };

function sentPayloads(): AdminPushPayload[] {
  return sendNotificationMock.mock.calls.map((call) => JSON.parse(call[1] as string));
}

describe('AdminPushSubscriptionsService — значок push-уведомления из профиля компании', () => {
  beforeEach(() => {
    sendNotificationMock.mockResolvedValue(undefined);
  });

  afterEach(() => {
    jest.clearAllMocks();
  });

  it('к отправке добавляется иконка компании: icon и badge', async () => {
    const { service } = setup({
      icon192Url: '/brand/icon-192.png',
      faviconUrl: '/brand/favicon.ico',
    });

    await service.sendToUser('user-1', payload);

    expect(sentPayloads()).toEqual([
      { ...payload, icon: '/brand/icon-192.png', badge: '/brand/icon-192.png' },
    ]);
  });

  it('без PWA-иконки берётся фавикон; без значков в профиле payload не меняется', async () => {
    const withFavicon = setup({ icon192Url: null, faviconUrl: '/uploads/company/f.ico' });
    await withFavicon.service.sendToUser('user-1', payload);
    expect(sentPayloads()[0]).toMatchObject({ icon: '/uploads/company/f.ico' });

    sendNotificationMock.mockClear();
    const bare = setup({ icon192Url: null, faviconUrl: null });
    await bare.service.sendToUser('user-1', payload);
    expect(sentPayloads()).toEqual([payload]);
  });

  it('явный значок в payload важнее профиля', async () => {
    const { service } = setup({ icon192Url: '/brand/icon-192.png', faviconUrl: null });

    await service.sendToUser('user-1', { ...payload, icon: '/custom.png' });

    expect(sentPayloads()).toEqual([{ ...payload, icon: '/custom.png' }]);
  });

  it('устаревшая подписка (410) удаляется, остальные ошибки только логируются', async () => {
    const { service, prisma } = setup({ icon192Url: null, faviconUrl: null });

    sendNotificationMock.mockRejectedValueOnce(
      Object.assign(new Error('gone'), { statusCode: 410 }),
    );
    await service.sendToUser('user-1', payload);
    expect(prisma.adminPushSubscription.delete).toHaveBeenCalledWith({ where: { id: 's1' } });

    prisma.adminPushSubscription.delete.mockClear();
    sendNotificationMock.mockRejectedValueOnce(
      Object.assign(new Error('boom'), { statusCode: 500 }),
    );
    await service.sendToUser('user-1', payload);
    expect(prisma.adminPushSubscription.delete).not.toHaveBeenCalled();
  });
});
