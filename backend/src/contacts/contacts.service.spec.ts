import { BadRequestException, NotFoundException } from '@nestjs/common';

import {
  ContactsService,
  isTemporaryWorkingHoursActive,
  normalizeContactSalonImages,
  normalizeTemporaryWorkingHours,
  todayCompanyDate,
} from './contacts.service';

const dbRecord = {
  id: 's1',
  name: ' Салон на Ленина ',
  address: ' ул. Ленина, 1 ',
  phone: ' 8 (800) 000-00-00 ',
  images: ['main.jpg'],
  workingHoursWeekdays: null,
  workingHoursSaturday: null,
  workingHoursSunday: null,
  temporaryWorkingHours: [],
  sortOrder: 0,
  isPublished: true,
  managers: [],
};

const generalWorkingHours = {
  id: 'main',
  workingHoursWeekdays: 'пн-пт: 11-19',
  workingHoursSaturday: 'сб: 12-16',
  workingHoursSunday: 'вс: выходной',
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
    footerBlock: { findFirst: jest.fn().mockResolvedValue(generalWorkingHours) },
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

/** Сдвиг даты ГГГГ-ММ-ДД на n дней (арифметика в UTC — часовые пояса не нужны). */
function shiftDate(iso: string, days: number): string {
  const date = new Date(`${iso}T00:00:00Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

const temporaryPeriods = (today: string) => [
  {
    title: 'Отпуск',
    dateFrom: shiftDate(today, -5),
    dateTo: shiftDate(today, 5),
    weekdays: 'пн-пт: 10-14',
    saturday: 'выходной',
    sunday: 'выходной',
  },
  {
    title: 'Праздники',
    dateFrom: shiftDate(today, 10),
    dateTo: shiftDate(today, 12),
    weekdays: 'выходной',
  },
  { title: 'Прошлые праздники', dateFrom: shiftDate(today, -20), dateTo: shiftDate(today, -6) },
  { title: 'До особого распоряжения', dateFrom: null, dateTo: null, sunday: 'вс: 12-16' },
];

describe('ContactsService — режим работы салона', () => {
  const today = todayCompanyDate();

  it('публично пустые строки режима салона заменяются общим режимом из подвала', async () => {
    const service = createService({
      contactSalon: {
        findMany: jest.fn().mockResolvedValue([{ ...dbRecord, workingHoursSaturday: 'сб: 10-14' }]),
      },
    });

    const data = await service.getPublic();

    expect(data.salons[0].workingHours).toEqual({
      weekdays: 'пн-пт: 11-19',
      saturday: 'сб: 10-14',
      sunday: 'вс: выходной',
    });
  });

  it('пока блока подвала нет — общий режим по умолчанию, как у подвала', async () => {
    const service = createService({
      contactSalon: { findMany: jest.fn().mockResolvedValue([dbRecord]) },
      footerBlock: { findFirst: jest.fn().mockResolvedValue(null) },
    });

    const data = await service.getPublic();

    expect(data.salons[0].workingHours).toEqual({
      weekdays: 'пн-пт: 11-19',
      saturday: 'сб: 12-16',
      sunday: 'вс: выходной',
    });
  });

  it('в админке режим салона — как заполнено, без подстановки общего', async () => {
    const service = createService({
      contactSalon: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ ...dbRecord, workingHoursWeekdays: 'пн-пт: 10-20' }]),
      },
    });

    const [salon] = await service.listAdminSalons();

    expect(salon.workingHours).toEqual({ weekdays: 'пн-пт: 10-20', saturday: null, sunday: null });
  });

  it('публично из временных режимов остаются только действующие сегодня', async () => {
    const service = createService({
      contactSalon: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ ...dbRecord, temporaryWorkingHours: temporaryPeriods(today) }]),
      },
    });

    const data = await service.getPublic();

    expect(data.salons[0].temporaryWorkingHours).toEqual([
      expect.objectContaining({ title: 'Отпуск', active: true }),
      expect.objectContaining({ title: 'До особого распоряжения', active: true }),
    ]);
  });

  it('публично пустые строки временного режима заменяются строками режима салона', async () => {
    const service = createService({
      contactSalon: {
        findMany: jest.fn().mockResolvedValue([
          {
            ...dbRecord,
            workingHoursWeekdays: 'пн-пт: 10-20',
            temporaryWorkingHours: [{ title: 'Праздники', weekdays: 'выходной' }],
          },
        ]),
      },
    });

    const data = await service.getPublic();

    // Указана только будничная строка; суббота и воскресенье — как обычно у салона
    // (суббота — из подвала, потому что у салона она не заполнена)
    expect(data.salons[0].temporaryWorkingHours[0]).toEqual({
      title: 'Праздники',
      dateFrom: null,
      dateTo: null,
      weekdays: 'выходной',
      saturday: 'сб: 12-16',
      sunday: 'вс: выходной',
      active: true,
    });
  });

  it('в админке строки временного режима — как заполнено, без подстановки', async () => {
    const service = createService({
      contactSalon: {
        findMany: jest.fn().mockResolvedValue([
          {
            ...dbRecord,
            workingHoursWeekdays: 'пн-пт: 10-20',
            temporaryWorkingHours: [{ title: 'Праздники', weekdays: 'выходной' }],
          },
        ]),
      },
    });

    const [salon] = await service.listAdminSalons();

    expect(salon.temporaryWorkingHours[0]).toEqual({
      title: 'Праздники',
      dateFrom: null,
      dateTo: null,
      weekdays: 'выходной',
      saturday: null,
      sunday: null,
      active: true,
    });
  });

  it('в админке — все временные режимы с признаком, действует ли каждый сегодня', async () => {
    const service = createService({
      contactSalon: {
        findMany: jest
          .fn()
          .mockResolvedValue([{ ...dbRecord, temporaryWorkingHours: temporaryPeriods(today) }]),
      },
    });

    const [salon] = await service.listAdminSalons();

    expect(salon.temporaryWorkingHours.map((t) => [t.title, t.active])).toEqual([
      ['Отпуск', true],
      ['Праздники', false],
      ['Прошлые праздники', false],
      ['До особого распоряжения', true],
    ]);
  });
});

describe('периоды временного режима', () => {
  it('границы включительные, пустая граница — без ограничения с этой стороны', () => {
    const period = { dateFrom: '2027-01-01', dateTo: '2027-01-08' };
    expect(isTemporaryWorkingHoursActive(period, '2027-01-01')).toBe(true);
    expect(isTemporaryWorkingHoursActive(period, '2027-01-08')).toBe(true);
    expect(isTemporaryWorkingHoursActive(period, '2026-12-31')).toBe(false);
    expect(isTemporaryWorkingHoursActive(period, '2027-01-09')).toBe(false);
    expect(
      isTemporaryWorkingHoursActive({ dateFrom: null, dateTo: '2027-01-08' }, '2020-01-01'),
    ).toBe(true);
    expect(
      isTemporaryWorkingHoursActive({ dateFrom: '2027-01-01', dateTo: null }, '2030-01-01'),
    ).toBe(true);
  });

  it('сегодня считается в часовом поясе компании', () => {
    // 23:30 UTC — в Москве уже следующий день
    expect(todayCompanyDate(new Date('2027-01-01T23:30:00Z'))).toBe('2027-01-02');
    expect(todayCompanyDate(new Date('2027-01-01T20:30:00Z'))).toBe('2027-01-01');
  });

  it('очищает записи: пустые отбрасываются, строки — без пробелов по краям, дата не того формата — null', () => {
    expect(
      normalizeTemporaryWorkingHours([
        {
          title: ' Отпуск ',
          dateFrom: '2027-01-01',
          dateTo: '2027-01-08',
          weekdays: ' пн-пт: 10-14 ',
          saturday: '',
          sunday: null,
        },
        { title: '', dateFrom: null, dateTo: null, weekdays: '   ' },
        'мусор',
        null,
        42,
        { title: 'Без даты', dateFrom: '01.01.2027' },
      ]),
    ).toEqual([
      {
        title: 'Отпуск',
        dateFrom: '2027-01-01',
        dateTo: '2027-01-08',
        weekdays: 'пн-пт: 10-14',
        saturday: null,
        sunday: null,
      },
      {
        title: 'Без даты',
        dateFrom: null,
        dateTo: null,
        weekdays: null,
        saturday: null,
        sunday: null,
      },
    ]);
    expect(normalizeTemporaryWorkingHours(null)).toEqual([]);
  });
});

describe('ContactsService — сохранение режима работы', () => {
  it('создание сохраняет строки режима и временные периоды', async () => {
    const create = jest.fn().mockResolvedValue(dbRecord);
    const service = createService({ contactSalon: { create } });

    await service.createSalon({
      name: 'Салон',
      address: 'ул. Ленина, 1',
      phone: null,
      workingHours: { weekdays: ' пн-пт: 10-20 ', saturday: '', sunday: null },
      temporaryWorkingHours: [
        { title: 'Отпуск', dateFrom: '2027-06-01', dateTo: '2027-06-15', weekdays: 'выходной' },
        { title: '', dateFrom: null, dateTo: null },
      ],
    });

    expect(create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        workingHoursWeekdays: 'пн-пт: 10-20',
        workingHoursSaturday: null,
        workingHoursSunday: null,
        temporaryWorkingHours: [
          {
            title: 'Отпуск',
            dateFrom: '2027-06-01',
            dateTo: '2027-06-15',
            weekdays: 'выходной',
            saturday: null,
            sunday: null,
          },
        ],
      }),
    );
  });

  it('период с началом позже окончания не сохраняется', async () => {
    const service = createService({ contactSalon: { create: jest.fn() } });

    await expect(
      service.createSalon({
        name: 'Салон',
        address: 'ул. Ленина, 1',
        phone: null,
        temporaryWorkingHours: [
          { dateFrom: '2027-01-10', dateTo: '2027-01-01', weekdays: 'выходной' },
        ],
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('обновление меняет режим только когда поле передано; пустой объект очищает строки', async () => {
    const update = jest.fn().mockResolvedValue(dbRecord);
    const service = createService({
      contactSalon: { findUnique: jest.fn().mockResolvedValue(dbRecord), update },
    });

    await service.updateSalon('s1', { workingHours: { weekdays: 'пн-пт: 10-20' } });
    await service.updateSalon('s1', { name: 'Новое название' });
    await service.updateSalon('s1', { workingHours: {} });
    await service.updateSalon('s1', { temporaryWorkingHours: [] });

    const data = update.mock.calls.map((call) => call[0].data);
    expect(data[0]).toMatchObject({
      workingHoursWeekdays: 'пн-пт: 10-20',
      workingHoursSaturday: null,
      workingHoursSunday: null,
    });
    expect(data[1]).not.toHaveProperty('workingHoursWeekdays');
    expect(data[1]).not.toHaveProperty('temporaryWorkingHours');
    expect(data[2]).toMatchObject({
      workingHoursWeekdays: null,
      workingHoursSaturday: null,
      workingHoursSunday: null,
    });
    expect(data[3].temporaryWorkingHours).toEqual([]);
  });
});
