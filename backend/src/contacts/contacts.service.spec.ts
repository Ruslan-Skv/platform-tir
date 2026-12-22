import { NotFoundException } from '@nestjs/common';

import { ContactsService, normalizeContactSalonImages } from './contacts.service';

const dbRecord = {
  id: 's1',
  name: ' Салон на Ленина ',
  address: ' ул. Ленина, 1 ',
  phone: ' 8 (800) 000-00-00 ',
  images: ['main.jpg'],
  sortOrder: 0,
  isPublished: true,
  managers: [],
};

/** Двойник Prisma: каждый метод — jest.fn с заданным результатом. */
function createService(prisma: Record<string, unknown> = {}) {
  const service = new ContactsService({
    contactsPageBlock: { findUnique: jest.fn() },
    contactSalon: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    contactSalonManager: { deleteMany: jest.fn() },
    $transaction: jest.fn((fn) => fn(prisma)),
    ...prisma,
  } as never);
  return service;
}

describe('normalizeContactSalonImages', () => {
  it('оставляет только непустые строки и убирает повторы, сохраняя порядок', () => {
    expect(normalizeContactSalonImages([' b.jpg ', '', 'a.jpg', 'b.jpg', 42, null])).toEqual([
      'b.jpg',
      'a.jpg',
    ]);
  });

  it('не массив — пустой список', () => {
    expect(normalizeContactSalonImages(null)).toEqual([]);
    expect(normalizeContactSalonImages('a.jpg')).toEqual([]);
  });
});

describe('ContactsService — фото и задачи менеджеров', () => {
  it('публичные контакты отдают фото салона списком и менеджёров с задачами и фото', async () => {
    const findMany = jest.fn().mockResolvedValue([
      {
        ...dbRecord,
        images: ['main.jpg', 'second.jpg'],
        managers: [
          {
            id: 'm2',
            name: ' Пётр ',
            phone: null,
            email: ' p@example.ru ',
            responsibilities: ' Замеры и договоры ',
            photoUrl: ' /uploads/contacts/p.jpg ',
            sortOrder: 2,
          },
          {
            id: 'm1',
            name: 'Анна',
            phone: '+79000000000',
            email: null,
            responsibilities: null,
            photoUrl: null,
            sortOrder: 1,
          },
        ],
      },
    ]);
    const service = createService({
      contactSalon: { findMany },
      contactsPageBlock: { findUnique: jest.fn().mockResolvedValue(null) },
    });

    const data = await service.getPublic();

    expect(findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { isPublished: true } }),
    );
    expect(data.salons[0].images).toEqual(['main.jpg', 'second.jpg']);
    // Менеджеры — по порядку сортировки
    expect(data.salons[0].managers).toEqual([
      {
        id: 'm1',
        name: 'Анна',
        phone: '+79000000000',
        email: null,
        responsibilities: null,
        photoUrl: null,
        sortOrder: 1,
      },
      {
        id: 'm2',
        name: 'Пётр',
        phone: null,
        email: 'p@example.ru',
        responsibilities: 'Замеры и договоры',
        photoUrl: '/uploads/contacts/p.jpg',
        sortOrder: 2,
      },
    ]);
  });

  it('испорченный список фото в базе не ломает выдачу', async () => {
    const service = createService({
      contactSalon: {
        findMany: jest.fn().mockResolvedValue([
          { ...dbRecord, images: { not: 'a list' }, managers: [] },
          { ...dbRecord, id: 's2', images: null, managers: [] },
        ]),
      },
      contactsPageBlock: { findUnique: jest.fn().mockResolvedValue(null) },
    });

    const data = await service.getPublic();

    expect(data.salons.map((s) => s.images)).toEqual([[], []]);
  });

  it('создание салона сохраняет список фото, задачи и фото менеджеров', async () => {
    const create = jest.fn().mockResolvedValue(dbRecord);
    const service = createService({ contactSalon: { create } });

    await service.createSalon({
      name: ' Салон ',
      address: ' ул. Ленина, 1 ',
      phone: null,
      images: [' a.jpg ', '', 'a.jpg', 'b.jpg'],
      sortOrder: 0,
      isPublished: true,
      managers: [
        {
          name: ' Анна ',
          phone: '+79000000000',
          email: null,
          responsibilities: ' Консультации ',
          photoUrl: ' /uploads/contacts/a.jpg ',
          sortOrder: 0,
        },
        { name: '   ', phone: null, email: null, responsibilities: null, photoUrl: null },
      ],
    });

    expect(create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({
          name: 'Салон',
          address: 'ул. Ленина, 1',
          images: ['a.jpg', 'b.jpg'],
          managers: {
            create: [
              {
                name: 'Анна',
                phone: '+79000000000',
                email: null,
                responsibilities: 'Консультации',
                photoUrl: '/uploads/contacts/a.jpg',
                sortOrder: 0,
              },
            ],
          },
        }),
      }),
    );
  });

  it('создание салона без списка фото понимает устаревшее одиночное imageUrl', async () => {
    const create = jest.fn().mockResolvedValue(dbRecord);
    const legacy = createService({ contactSalon: { create } });

    await legacy.createSalon({ name: 'Салон', address: 'ул.', phone: null, imageUrl: ' old.jpg ' });
    await legacy.createSalon({ name: 'Салон', address: 'ул.', phone: null });

    expect(create.mock.calls.map((c) => c[0].data.images)).toEqual([['old.jpg'], []]);
  });

  it('обновление меняет фото, только если передан список (или устаревшее imageUrl)', async () => {
    const update = jest.fn().mockResolvedValue(dbRecord);
    const prisma = { contactSalon: { findUnique: jest.fn().mockResolvedValue(dbRecord), update } };
    const service = createService(prisma);

    await service.updateSalon('s1', { name: 'Новое название' });
    await service.updateSalon('s1', { images: ['x.jpg'] });
    await service.updateSalon('s1', { imageUrl: null });

    expect(update.mock.calls.map((c) => c[0].data.images)).toEqual([undefined, ['x.jpg'], []]);
  });

  it('обновление менеджеров пересоздаёт их с задачами и фото', async () => {
    const update = jest.fn().mockResolvedValue(dbRecord);
    const deleteMany = jest.fn().mockResolvedValue({ count: 2 });
    const service = createService({
      contactSalon: { findUnique: jest.fn().mockResolvedValue(dbRecord), update },
      contactSalonManager: { deleteMany },
    });

    await service.updateSalon('s1', {
      managers: [
        {
          name: 'Анна',
          phone: null,
          email: null,
          responsibilities: '  Жалюзи и карнизы  ',
          photoUrl: null,
          sortOrder: 4,
        },
      ],
    });

    expect(deleteMany).toHaveBeenCalledWith({ where: { salonId: 's1' } });
    expect(update.mock.calls[0][0].data.managers).toEqual({
      create: [
        {
          name: 'Анна',
          phone: null,
          email: null,
          responsibilities: 'Жалюзи и карнизы',
          photoUrl: null,
          sortOrder: 4,
        },
      ],
    });
  });

  it('обновление без поля managers оставляет менеджеров на месте', async () => {
    const update = jest.fn().mockResolvedValue(dbRecord);
    const deleteMany = jest.fn();
    const service = createService({
      contactSalon: { findUnique: jest.fn().mockResolvedValue(dbRecord), update },
      contactSalonManager: { deleteMany },
    });

    await service.updateSalon('s1', { phone: '8 (800) 000-00-00' });

    expect(deleteMany).not.toHaveBeenCalled();
    expect(update.mock.calls[0][0].data).not.toHaveProperty('managers');
  });

  it('салон, которого нет, не обновляется', async () => {
    const service = createService({
      contactSalon: { findUnique: jest.fn().mockResolvedValue(null), update: jest.fn() },
    });

    await expect(service.updateSalon('missing', { name: 'x' })).rejects.toBeInstanceOf(
      NotFoundException,
    );
  });
});
