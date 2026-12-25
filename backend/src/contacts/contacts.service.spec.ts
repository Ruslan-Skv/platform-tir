import { BadRequestException, NotFoundException } from '@nestjs/common';

import {
  isTemporaryWorkingHoursActive,
  managerDisplayName,
  normalizeContactSalonImages,
  normalizeTemporaryWorkingHours,
  todayCompanyDate,
} from './contacts-schedule.mapper';
import { ContactsScheduleService } from './contacts-schedule.service';
import { ContactsService } from './contacts.service';

const dbRecord = {
  id: 's1',
  name: ' Салон на Ленина ',
  address: ' ул. Ленина, 1 ',
  phone: ' 8 (800) 000-00-00 ',
  images: ['main.jpg'],
  workingHoursMode: 'MANUAL',
  officeId: null,
  office: null,
  workingHoursWeekdays: null,
  workingHoursSaturday: null,
  workingHoursSunday: null,
  temporaryWorkingHours: [],
  workOnHolidays: false,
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

/** Двойник Prisma: каждый метод — jest.fn с заданным результатом. Оба сервиса работают с ним. */
function createService(prisma: Record<string, unknown> = {}) {
  const db = {
    contactsPageBlock: { findUnique: jest.fn() },
    contactSalon: {
      findMany: jest.fn(),
      findUnique: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      delete: jest.fn(),
    },
    contactSalonManager: { deleteMany: jest.fn() },
    office: { findMany: jest.fn().mockResolvedValue([]), findUnique: jest.fn() },
    user: { findMany: jest.fn().mockResolvedValue([]) },
    workDaySettings: { findUnique: jest.fn().mockResolvedValue(null) },
    workDayHoliday: { findMany: jest.fn().mockResolvedValue([]) },
    workDayLeave: { findMany: jest.fn().mockResolvedValue([]) },
    workDayRequest: { findMany: jest.fn().mockResolvedValue([]) },
    workDay: { findMany: jest.fn().mockResolvedValue([]) },
    footerBlock: { findFirst: jest.fn().mockResolvedValue(generalWorkingHours) },
    $transaction: jest.fn((fn) => fn(prisma)),
    ...prisma,
  } as never;
  return new ContactsService(db, new ContactsScheduleService(db));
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
    // Менеджеры — по порядку сортировки; имя на сайте — как введено (без привязки к сотруднику),
    // рабочего дня (кружка у имени) — нет
    expect(data.salons[0].managers).toEqual([
      {
        id: 'm1',
        name: 'Анна',
        displayName: 'Анна',
        phone: '+79000000000',
        email: null,
        responsibilities: null,
        photoUrl: null,
        sortOrder: 1,
        workDay: null,
      },
      {
        id: 'm2',
        name: 'Пётр',
        displayName: 'Пётр',
        phone: null,
        email: 'p@example.ru',
        responsibilities: 'Замеры и договоры',
        photoUrl: '/uploads/contacts/p.jpg',
        sortOrder: 2,
        workDay: null,
      },
    ]);
    // В публичной выдаче нет данных аккаунта сотрудника
    expect(data.salons[0].managers[0]).not.toHaveProperty('employee');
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
                userId: null,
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
          userId: null,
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
      // Ещё не начался, но начинается в ближайшие пять недель — показываем заранее
      expect.objectContaining({ title: 'Праздники', active: false }),
      expect.objectContaining({ title: 'До особого распоряжения', active: true }),
      // Прошедшие периоды не показываются
    ]);
    expect(data.salons[0].temporaryWorkingHours).toHaveLength(3);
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

describe('managerDisplayName', () => {
  it('имя сотрудника из аккаунта — без фамилии; нет имени или привязки — введённое вручную', () => {
    expect(managerDisplayName('Иванова', 'Мария')).toBe('Мария');
    expect(managerDisplayName('Иванова', '  ')).toBe('Иванова');
    expect(managerDisplayName('Пётр', null)).toBe('Пётр');
    expect(managerDisplayName('', 'Мария')).toBe('Мария');
  });
});

describe('ContactsService — режим по офису и менеджерам', () => {
  /** Понедельник 7 июня 2027, 11:00 по Москве */
  const now = new Date('2027-06-07T08:00:00Z');
  const office = {
    id: 'o1',
    name: 'Книповича',
    prefix: null,
    isActive: true,
    allowedIps: [],
    skipWorkDayIpCheck: false,
    workDayStartTime: '09:00',
    workDayEndTime: '18:00',
    workDaysOfWeek: [1, 2, 3, 4, 5],
    gracePeriodMinutes: 10,
    workDayWeeklySchedule: null,
  };
  const manager = (id: string, name: string, user: object | null, sortOrder = 0) => ({
    id,
    name,
    phone: null,
    email: null,
    responsibilities: null,
    photoUrl: null,
    sortOrder,
    user,
  });
  /** Аккаунт сотрудника; по умолчанию с включённым учётом времени — салон считается по нему. */
  const employeeUser = (
    id: string,
    firstName: string | null,
    lastName: string | null,
    tracked = true,
  ) => ({
    id,
    firstName,
    lastName,
    workDaySchedulePeriods: [],
    office,
    workDayTrackingEnabled: tracked,
  });
  const approved = (userId: string, type: string, proposedEndTime: string | null = null) => ({
    userId,
    type,
    status: 'APPROVED',
    requestDate: new Date('2027-06-07T00:00:00.000Z'),
    requestDateTo: null,
    proposedEndTime,
  });

  function createOfficeService(salon: object, rest: Record<string, unknown> = {}) {
    return createService({
      contactSalon: {
        findMany: jest.fn().mockResolvedValue([salon]),
        findUnique: jest.fn().mockResolvedValue(salon),
      },
      office: {
        findMany: jest.fn().mockResolvedValue([office]),
        findUnique: jest.fn().mockResolvedValue({ id: 'o1' }),
      },
      user: { findMany: jest.fn().mockResolvedValue([]) },
      workDaySettings: { findUnique: jest.fn().mockResolvedValue(null) },
      workDayHoliday: { findMany: jest.fn().mockResolvedValue([]) },
      workDayLeave: { findMany: jest.fn().mockResolvedValue([]) },
      workDayRequest: { findMany: jest.fn().mockResolvedValue([]) },
      ...rest,
    });
  }

  beforeEach(() => {
    jest.useFakeTimers({ now });
  });

  afterEach(() => {
    jest.useRealTimers();
  });

  it('публично: график офиса, статус на сегодня; имя менеджера — имя сотрудника без фамилии', async () => {
    const salon = {
      ...dbRecord,
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      office: { id: 'o1', name: 'Книповича' },
      managers: [
        manager('m1', 'Иванова', employeeUser('u1', ' Мария ', 'Иванова')),
        manager('m2', 'Пётр', null, 1),
      ],
    };

    const [result] = (await createOfficeService(salon).getPublic()).salons;

    expect(result).toMatchObject({
      workingHoursMode: 'OFFICE',
      office: { id: 'o1', name: 'Книповича' },
      temporaryWorkingHours: [],
    });
    expect(result.schedule).toEqual({
      // График офиса: оба менеджера работают по нему (у Марии нет индивидуального графика)
      weeklyLines: ['пн-пт: 9-18', 'сб-вс: выходной'],
      deviations: [],
    });
    // Понедельник, 9:00–18:00 по Москве
    expect(result.today).toMatchObject({
      date: '2027-06-07',
      isOpen: true,
      opensAt: '2027-06-07T06:00:00.000Z',
      closesAt: '2027-06-07T15:00:00.000Z',
    });
    expect(result.nextOpenAt).toBe('2027-06-08T06:00:00.000Z');
    expect(result.managers.map((m) => [m.name, m.displayName])).toEqual([
      ['Иванова', 'Мария'],
      ['Пётр', 'Пётр'],
    ]);
    expect(result.managers[0]).not.toHaveProperty('employee');
  });

  it('согласованные заявки менеджеров — в дне салона; менеджер без привязки на график не влияет', async () => {
    const salon = {
      ...dbRecord,
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      office: { id: 'o1', name: 'Книповича' },
      managers: [
        manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова'), 0),
        manager('m2', 'Смирнов', employeeUser('u2', 'Пётр', 'Смирнов'), 1),
        manager('m3', 'Анна', null, 2),
      ],
    };
    const service = createOfficeService(salon, {
      workDayRequest: {
        findMany: jest
          .fn()
          .mockResolvedValue([approved('u1', 'LATE_ARRIVAL', '13:00'), approved('u2', 'DAY_OFF')]),
      },
    });

    const [result] = (await service.getPublic()).salons;

    // Салон считается по менеджерам с учётом времени: Мария придёт к 13:00 — салон открывается
    // в 13:00, хотя Анна без привязки числилась бы работающей по графику офиса с 9:00
    expect(result.today).toMatchObject({ isOpen: true, opensAt: '2027-06-07T10:00:00.000Z' });
    expect(
      result.today?.managers.map((m) => [m.managerId, m.isWorking, m.startTime, m.offKind, m.late]),
    ).toEqual([
      ['m1', true, '13:00', null, true],
      ['m2', false, null, 'approved_day_off', false],
    ]);
    // Сегодняшний день виден в статусе салона, выходные 12–13 июня — в его недельном графике
    expect(result.schedule?.deviations).toEqual([]);
  });

  it('единственный менеджер с индивидуальным графиком — график салона по нему; закрытый рабочий день — в примечаниях', async () => {
    const salon = {
      ...dbRecord,
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      office: { id: 'o1', name: 'Книповича' },
      managers: [
        manager('m1', 'Юлия', {
          ...employeeUser('u1', 'Юлия', 'Иванова'),
          workDaySchedulePeriods: [
            {
              dateFrom: null,
              dateTo: null,
              weeklySchedule: {
                '1': {
                  enabled: false,
                  startTime: '11:00',
                  endTime: '19:00',
                  gracePeriodMinutes: 10,
                },
                '2': {
                  enabled: true,
                  startTime: '10:15',
                  endTime: '17:30',
                  gracePeriodMinutes: 10,
                },
                '3': {
                  enabled: true,
                  startTime: '10:15',
                  endTime: '17:30',
                  gracePeriodMinutes: 10,
                },
                '4': {
                  enabled: true,
                  startTime: '10:15',
                  endTime: '17:30',
                  gracePeriodMinutes: 10,
                },
                '5': {
                  enabled: true,
                  startTime: '10:15',
                  endTime: '17:30',
                  gracePeriodMinutes: 10,
                },
                '6': {
                  enabled: true,
                  startTime: '12:00',
                  endTime: '16:00',
                  gracePeriodMinutes: 10,
                },
                '7': {
                  enabled: false,
                  startTime: '12:00',
                  endTime: '16:00',
                  gracePeriodMinutes: 10,
                },
              },
            },
          ],
        }),
      ],
    };
    const service = createOfficeService(salon, {
      workDayRequest: {
        findMany: jest.fn().mockResolvedValue([
          // Сегодня (понедельник) — выходной по графику, в пятницу — согласованный выходной
          { ...approved('u1', 'DAY_OFF'), requestDate: new Date('2027-06-11T00:00:00.000Z') },
        ]),
      },
    });

    const [result] = (await service.getPublic()).salons;

    // Не график офиса (пн-пт 9-18), а график менеджера
    expect(result.schedule).toEqual({
      weeklyLines: ['пн: выходной', 'вт-пт: 10:15-17:30', 'сб: 12-16', 'вс: выходной'],
      deviations: [
        {
          kind: 'closed',
          closedKind: 'approved_day_off',
          dateFrom: '2027-06-11',
          dateTo: '2027-06-11',
        },
      ],
    });
    expect(result.today).toMatchObject({ isOpen: false, closedKind: 'day_off' });
    expect(result.nextOpenAt).toBe('2027-06-08T07:15:00.000Z');
  });

  describe('менеджеры с учётом времени', () => {
    const day = (enabled: boolean, startTime: string, endTime: string) => ({
      enabled,
      startTime,
      endTime,
      gracePeriodMinutes: 10,
    });
    /** Офис «Книповича»: пн-пт 11-19, сб 12-16, вс 9-18 — шире, чем салон работает на деле */
    const knipovich = {
      ...office,
      workDayWeeklySchedule: {
        '1': day(true, '11:00', '19:00'),
        '2': day(true, '11:00', '19:00'),
        '3': day(true, '11:00', '19:00'),
        '4': day(true, '11:00', '19:00'),
        '5': day(true, '11:00', '19:00'),
        '6': day(true, '12:00', '16:00'),
        '7': day(true, '09:00', '18:00'),
      },
    };
    /** График пн-пт с указанными часами; saturday — ещё и сб 12-16 */
    const weekdays = (startTime: string, endTime: string, saturday = false) => ({
      '1': day(true, startTime, endTime),
      '2': day(true, startTime, endTime),
      '3': day(true, startTime, endTime),
      '4': day(true, startTime, endTime),
      '5': day(true, startTime, endTime),
      '6': saturday ? day(true, '12:00', '16:00') : day(false, '12:00', '16:00'),
      '7': day(false, '12:00', '16:00'),
    });
    /** Сотрудник офиса «Книповича» с бессрочным индивидуальным графиком */
    const withSchedule = (
      id: string,
      firstName: string,
      lastName: string,
      weeklySchedule: object,
      tracked = true,
    ) => ({
      ...employeeUser(id, firstName, lastName, tracked),
      office: knipovich,
      workDaySchedulePeriods: [{ dateFrom: null, dateTo: null, weeklySchedule }],
    });
    const knipovichService = (salon: object, rest: Record<string, unknown> = {}) =>
      createOfficeService(salon, {
        office: {
          findMany: jest.fn().mockResolvedValue([knipovich]),
          findUnique: jest.fn().mockResolvedValue({ id: 'o1' }),
        },
        ...rest,
      });
    const officeSalon = (managers: object[]) => ({
      ...dbRecord,
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      office: { id: 'o1', name: 'Книповича' },
      managers,
    });

    it('салон работает по менеджерам с учётом времени: менеджер без учёта на график не влияет', async () => {
      const salon = officeSalon([
        // Ольга: учёт включён, свой график — пн-пт 12-19, сб 12-16
        manager(
          'm1',
          'Ольга',
          withSchedule('u1', 'Ольга', 'Кулик', weekdays('12:00', '19:00', true)),
        ),
        // Татьяна: учёт выключен, график в карточке — пн-пт 10:20-17:20
        manager(
          'm2',
          'Татьяна',
          withSchedule('u2', 'Татьяна', 'Дорошенко', weekdays('10:20', '17:20'), false),
          1,
        ),
      ]);
      const service = knipovichService(salon, {
        workDayRequest: {
          // Завтра у Татьяны согласованный выходной — на салон не влияет
          findMany: jest
            .fn()
            .mockResolvedValue([
              { ...approved('u2', 'DAY_OFF'), requestDate: new Date('2027-06-08T00:00:00.000Z') },
            ]),
        },
      });

      const [result] = (await service.getPublic()).salons;

      // Не по всем («пн-пт: 10:20-19 · сб: 12-16») и не по офису («пн-пт: 11-19 · сб: 12-16 · вс: 9-18»)
      expect(result.schedule).toEqual({
        weeklyLines: ['пн-пт: 12-19', 'сб: 12-16', 'вс: выходной'],
        deviations: [],
      });
      // Понедельник: Ольга работает 12:00–19:00 по Москве
      expect(result.today).toMatchObject({
        isOpen: true,
        opensAt: '2027-06-07T09:00:00.000Z',
        closesAt: '2027-06-07T16:00:00.000Z',
      });
      expect(result.nextOpenAt).toBe('2027-06-08T09:00:00.000Z');
      // Оба менеджера остаются на сайте
      expect(result.managers.map((m) => m.displayName)).toEqual(['Ольга', 'Татьяна']);
    });

    it('учёта нет ни у одного привязанного менеджера — салон считается по всем, как прежде', async () => {
      const salon = officeSalon([
        manager(
          'm1',
          'Татьяна',
          withSchedule('u1', 'Татьяна', 'Дорошенко', weekdays('10:20', '17:20'), false),
        ),
        manager('m2', 'Анна', null, 1),
      ]);

      const [result] = (await knipovichService(salon).getPublic()).salons;

      // Татьяна — по своему графику, Анна без привязки — по графику офиса
      expect(result.schedule).toEqual({
        weeklyLines: ['пн-пт: 10:20-19', 'сб: 12-16', 'вс: 9-18'],
        deviations: [],
      });
      expect(result.today).toMatchObject({ opensAt: '2027-06-07T07:20:00.000Z' });
    });
  });

  describe('рабочий день менеджера — кружок у имени на сайте', () => {
    const salonWithManagers = (managers: object[]) => ({
      ...dbRecord,
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      office: { id: 'o1', name: 'Книповича' },
      managers,
    });
    /** Двойник запроса открытых дней: вернёт открытые дни перечисленных сотрудников. */
    const openDayQuery = (...userIds: string[]) =>
      jest.fn().mockResolvedValue(userIds.map((userId) => ({ userId })));

    it('сотрудник с учётом времени открыл день, и рабочий день по графику идёт — на работе; остальные — без кружка', async () => {
      const findOpenDays = openDayQuery('u1');
      const service = createOfficeService(
        salonWithManagers([
          manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова')),
          // Без привязки к сотруднику и с выключенным учётом — кружка не будет
          manager('m2', 'Пётр', null, 1),
          manager('m3', 'Смирнов', employeeUser('u3', 'Пётр', 'Смирнов', false), 2),
        ]),
        { workDay: { findMany: findOpenDays } },
      );

      const [result] = (await service.getPublic()).salons;

      // Понедельник, 11:00 по Москве: день офиса 9:00–18:00 ещё идёт
      expect(result.managers.map((m) => m.workDay)).toEqual([
        { isOpen: true, endsAt: '2027-06-07T15:00:00.000Z' },
        null,
        null,
      ]);
      // Открытые дни спрашиваем только у сотрудников с учётом времени: у Смирнова он выключен
      expect(findOpenDays).toHaveBeenCalledWith({
        where: {
          userId: { in: ['u1'] },
          workDate: new Date('2027-06-07T00:00:00.000Z'),
          status: 'OPEN',
        },
        select: { userId: true },
      });
    });

    it('день открыт, но рабочий день по графику уже кончился — не на работе, хотя день не закрыт', async () => {
      // 20:00 по Москве
      jest.setSystemTime(new Date('2027-06-07T17:00:00.000Z'));
      const service = createOfficeService(
        salonWithManagers([manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова'))]),
        { workDay: { findMany: openDayQuery('u1') } },
      );

      const [result] = (await service.getPublic()).salons;

      expect(result.managers[0]?.workDay).toEqual({
        isOpen: false,
        endsAt: '2027-06-07T15:00:00.000Z',
      });
    });

    it('день не открыт — не на работе; без сотрудников с учётом времени дни не запрашиваются', async () => {
      const service = createOfficeService(
        salonWithManagers([
          manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова')),
          manager('m2', 'Смирнов', employeeUser('u2', 'Пётр', 'Смирнов', false), 1),
        ]),
        { workDay: { findMany: openDayQuery() } },
      );

      const [result] = (await service.getPublic()).salons;

      expect(result.managers.map((m) => m.workDay)).toEqual([
        { isOpen: false, endsAt: '2027-06-07T15:00:00.000Z' },
        null,
      ]);

      const findOpenDays = openDayQuery();
      const noTracked = createOfficeService(
        salonWithManagers([manager('m2', 'Смирнов', employeeUser('u2', 'Пётр', 'Смирнов', false))]),
        { workDay: { findMany: findOpenDays } },
      );
      await noTracked.getPublic();
      expect(findOpenDays).not.toHaveBeenCalled();
    });

    it('время автозакрытия дня — из настроек «Рабочих дней»: им кончается день вышедшего в отпуск', async () => {
      const service = createOfficeService(
        salonWithManagers([manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова'))]),
        {
          workDay: { findMany: openDayQuery('u1') },
          workDayLeave: {
            findMany: jest.fn().mockResolvedValue([
              {
                userId: 'u1',
                type: 'VACATION',
                dateFrom: new Date('2027-06-07T00:00:00.000Z'),
                dateTo: new Date('2027-06-10T00:00:00.000Z'),
              },
            ]),
          },
          workDaySettings: {
            findUnique: jest.fn().mockResolvedValue({
              defaultGracePeriodMinutes: 10,
              autoCloseHour: 20,
              autoCloseMinute: 30,
            }),
          },
        },
      );

      const [result] = (await service.getPublic()).salons;

      // Сотрудник в отпуске, но день открыт: графика на сегодня нет — день кончается
      // в 20:30 по Москве, когда «Рабочие дни» закрывают его сами
      expect(result.managers[0]?.workDay).toEqual({
        isOpen: true,
        endsAt: '2027-06-07T17:30:00.000Z',
      });
    });

    it('отдельный ответ для опроса: рабочие дни менеджеров только опубликованных салонов, по их id', async () => {
      const findSalons = jest
        .fn()
        .mockResolvedValue([
          salonWithManagers([
            manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова')),
            manager('m2', 'Пётр', null, 1),
          ]),
        ]);
      const service = createService({
        contactSalon: { findMany: findSalons, findUnique: jest.fn() },
        office: { findMany: jest.fn().mockResolvedValue([office]) },
        workDay: { findMany: openDayQuery('u1') },
      });

      const result = await service.getManagersAtWork();

      // Только менеджеры с кружком — по id менеджера
      expect(result).toEqual({
        managers: { m1: { isOpen: true, endsAt: '2027-06-07T15:00:00.000Z' } },
      });
      expect(findSalons).toHaveBeenCalledWith(
        expect.objectContaining({ where: { isPublished: true } }),
      );
    });
  });

  it('все менеджеры с привязкой сегодня не работают — салон закрыт, следующее открытие — завтра', async () => {
    const salon = {
      ...dbRecord,
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      office: { id: 'o1', name: 'Книповича' },
      managers: [
        manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова')),
        manager('m2', 'Смирнов', employeeUser('u2', 'Пётр', 'Смирнов'), 1),
      ],
    };
    const service = createOfficeService(salon, {
      workDayRequest: {
        findMany: jest
          .fn()
          .mockResolvedValue([approved('u1', 'DAY_OFF'), approved('u2', 'DAY_OFF')]),
      },
    });

    const [result] = (await service.getPublic()).salons;

    expect(result.today).toMatchObject({
      isOpen: false,
      closedKind: 'approved_day_off',
      opensAt: null,
      closesAt: null,
    });
    expect(result.nextOpenAt).toBe('2027-06-08T06:00:00.000Z');
  });

  it('без привязанного офиса — общий режим из подвала и статус по его строкам; графики не запрашиваются', async () => {
    const salon = { ...dbRecord, workingHoursMode: 'OFFICE', officeId: null, office: null };
    const findOffices = jest.fn();
    const loadRequests = jest.fn();

    const [result] = (
      await createOfficeService(salon, {
        office: { findMany: findOffices },
        workDayRequest: { findMany: loadRequests },
      }).getPublic()
    ).salons;

    expect(result.schedule).toEqual({
      weeklyLines: ['пн-пт: 11-19', 'сб: 12-16', 'вс: выходной'],
      deviations: [],
    });
    expect(result.today).toMatchObject({
      isOpen: true,
      opensAt: '2027-06-07T08:00:00.000Z',
      closesAt: '2027-06-07T16:00:00.000Z',
    });
    expect(findOffices).not.toHaveBeenCalled();
    expect(loadRequests).not.toHaveBeenCalled();
  });

  it('в админке у менеджера — привязанный аккаунт сотрудника', async () => {
    const salon = {
      ...dbRecord,
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      office: { id: 'o1', name: 'Книповича' },
      managers: [
        manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова')),
        manager('m2', 'Пётр', null, 1),
      ],
    };

    const result = await createOfficeService(salon).getAdminSalon('s1');

    expect(result.managers[0]?.employee).toEqual({
      id: 'u1',
      firstName: 'Мария',
      lastName: 'Иванова',
      officeName: 'Книповича',
      workDayTrackingEnabled: true,
    });
    expect(result.managers[1]?.employee).toBeNull();
  });

  it('ручной режим: статус на сегодня — по строкам режима; «по записи» не разобрать', async () => {
    const parseable = await createOfficeService({
      ...dbRecord,
      workingHoursWeekdays: 'пн-пт: 11-19',
    }).getAdminSalon('s1');
    expect(parseable.today).toMatchObject({
      isOpen: true,
      opensAt: '2027-06-07T08:00:00.000Z',
      closesAt: '2027-06-07T16:00:00.000Z',
    });
    expect(parseable.nextOpenAt).toBe('2027-06-08T08:00:00.000Z');
    expect(parseable.schedule).toBeNull();

    const byAppointment = await createOfficeService({
      ...dbRecord,
      workingHoursWeekdays: 'по записи',
    }).getAdminSalon('s1');
    expect(byAppointment.today).toBeNull();
    expect(byAppointment.nextOpenAt).toBeNull();
  });

  it('создание: офис и сотрудники проверяются, привязки сохраняются; способ по умолчанию — по офису', async () => {
    const create = jest.fn().mockResolvedValue(dbRecord);
    const service = createService({
      contactSalon: { create },
      office: { findUnique: jest.fn().mockResolvedValue({ id: 'o1' }) },
      user: {
        findMany: jest.fn().mockResolvedValue([
          { id: 'u1', firstName: 'Мария' },
          { id: 'u2', firstName: null },
        ]),
      },
    });
    const base = { name: 'Салон', address: 'ул. Ленина, 1', phone: null };

    await service.createSalon({
      ...base,
      officeId: 'o1',
      managers: [{ name: '', userId: 'u1' }, { name: 'Пётр', userId: 'u2' }, { name: '   ' }],
    });

    expect(create.mock.calls[0][0].data).toEqual(
      expect.objectContaining({
        workingHoursMode: 'OFFICE',
        officeId: 'o1',
        managers: {
          create: [
            {
              name: '',
              userId: 'u1',
              phone: null,
              email: null,
              responsibilities: null,
              photoUrl: null,
              sortOrder: 0,
            },
            {
              name: 'Пётр',
              userId: 'u2',
              phone: null,
              email: null,
              responsibilities: null,
              photoUrl: null,
              sortOrder: 1,
            },
          ],
        },
      }),
    );

    const unknownOffice = createService({
      contactSalon: { create },
      office: { findUnique: jest.fn().mockResolvedValue(null) },
    });
    await expect(unknownOffice.createSalon({ ...base, officeId: 'missing' })).rejects.toThrow(
      'Офис не найден',
    );
    await expect(
      service.createSalon({ ...base, managers: [{ name: 'Кто-то', userId: 'missing' }] }),
    ).rejects.toThrow('Сотрудник не найден');
    // У сотрудника нет имени — нужно запасное имя для сайта
    await expect(
      service.createSalon({ ...base, managers: [{ name: '', userId: 'u2' }] }),
    ).rejects.toThrow('У сотрудника не заполнено имя');
    expect(create).toHaveBeenCalledTimes(1);
  });

  it('обновление меняет офис, способ и работу в праздники, только когда поля переданы', async () => {
    const update = jest.fn().mockResolvedValue(dbRecord);
    const service = createService({
      contactSalon: { findUnique: jest.fn().mockResolvedValue(dbRecord), update },
      office: { findUnique: jest.fn().mockResolvedValue({ id: 'o1' }) },
    });

    await service.updateSalon('s1', {
      officeId: 'o1',
      workingHoursMode: 'MANUAL',
      workOnHolidays: true,
    });
    await service.updateSalon('s1', { name: 'Новое название' });

    expect(update.mock.calls[0][0].data).toMatchObject({
      officeId: 'o1',
      workingHoursMode: 'MANUAL',
      workOnHolidays: true,
    });
    expect(update.mock.calls[1][0].data).not.toHaveProperty('officeId');
    expect(update.mock.calls[1][0].data).not.toHaveProperty('workingHoursMode');
    expect(update.mock.calls[1][0].data).not.toHaveProperty('workOnHolidays');
  });

  describe('праздники и особые периоды', () => {
    /** Среда внутри праздника «Новый год» (вторник–среда) */
    const holidayWednesday = new Date('2027-06-09T08:00:00Z');
    const newYear = {
      id: 'h1',
      title: 'Новый год',
      dateFrom: new Date('2027-06-08T00:00:00.000Z'),
      dateTo: new Date('2027-06-09T00:00:00.000Z'),
    };
    const officeSalon = (extra: object = {}) => ({
      ...dbRecord,
      workingHoursMode: 'OFFICE',
      officeId: 'o1',
      office: { id: 'o1', name: 'Книповича' },
      managers: [manager('m1', 'Иванова', employeeUser('u1', 'Мария', 'Иванова'))],
      ...extra,
    });
    const withHoliday = (salon: object) =>
      createOfficeService(salon, {
        workDayHoliday: { findMany: jest.fn().mockResolvedValue([newYear]) },
      });

    it('праздник показан заранее; пока он не начался, салон работает, а после него открывается в рабочий день', async () => {
      const [result] = (await withHoliday(officeSalon()).getPublic()).salons;

      expect(result.holidays).toEqual([
        { title: 'Новый год', dateFrom: '2027-06-08', dateTo: '2027-06-09' },
      ]);
      expect(result.today).toMatchObject({ isOpen: true, opensAt: '2027-06-07T06:00:00.000Z' });
      // Вторник и среда — праздник, откроется в четверг
      expect(result.nextOpenAt).toBe('2027-06-10T06:00:00.000Z');
    });

    it('в праздник салон закрыт, следующим открытием — первый день после праздника', async () => {
      jest.setSystemTime(holidayWednesday);

      const [result] = (await withHoliday(officeSalon()).getPublic()).salons;

      expect(result.today).toMatchObject({
        isOpen: false,
        closedKind: 'holiday',
        holidayTitle: 'Новый год',
        opensAt: null,
      });
      expect(result.nextOpenAt).toBe('2027-06-10T06:00:00.000Z');
    });

    it('салон, который работает в праздники: праздник его не закрывает и не показан', async () => {
      jest.setSystemTime(holidayWednesday);

      const [result] = (await withHoliday(officeSalon({ workOnHolidays: true })).getPublic())
        .salons;

      expect(result.holidays).toEqual([]);
      expect(result.today).toMatchObject({
        isOpen: true,
        opensAt: '2027-06-09T06:00:00.000Z',
        closesAt: '2027-06-09T15:00:00.000Z',
      });
    });

    it('особый период поверх графика офиса: работа в праздник своими часами', async () => {
      jest.setSystemTime(holidayWednesday);
      const salon = officeSalon({
        temporaryWorkingHours: [
          {
            title: 'Работаем 9 июня',
            dateFrom: '2027-06-09',
            dateTo: '2027-06-09',
            weekdays: 'пн-пт: 10-15',
            saturday: null,
            sunday: null,
          },
        ],
      });

      const [result] = (await withHoliday(salon).getPublic()).salons;

      expect(result.today).toMatchObject({
        isOpen: true,
        opensAt: '2027-06-09T07:00:00.000Z',
        closesAt: '2027-06-09T12:00:00.000Z',
      });
      expect(result.temporaryWorkingHours).toEqual([
        {
          title: 'Работаем 9 июня',
          dateFrom: '2027-06-09',
          dateTo: '2027-06-09',
          weekdays: 'пн-пт: 10-15',
          saturday: null,
          sunday: null,
          active: true,
        },
      ]);
      // Праздник показан и дальше: в остальные его дни салон закрыт
      expect(result.nextOpenAt).toBe('2027-06-10T06:00:00.000Z');
    });

    it('ручной режим: праздник закрывает салон; особый период может открыть его в праздник', async () => {
      jest.setSystemTime(holidayWednesday);
      const manual = {
        ...dbRecord,
        workingHoursWeekdays: 'пн-пт: 11-19',
        workingHoursSaturday: 'сб: 12-16',
        workingHoursSunday: 'вс: выходной',
      };

      const closed = await withHoliday(manual).getAdminSalon('s1');
      expect(closed.today).toMatchObject({ isOpen: false, closedKind: 'holiday' });
      expect(closed.holidays).toEqual([
        { title: 'Новый год', dateFrom: '2027-06-08', dateTo: '2027-06-09' },
      ]);

      const works = await withHoliday({
        ...manual,
        temporaryWorkingHours: [
          {
            title: 'Работаем 9 января',
            dateFrom: '2027-06-09',
            dateTo: '2027-06-09',
            weekdays: 'пн-пт: 10-15',
          },
        ],
      }).getAdminSalon('s1');
      expect(works.today).toMatchObject({
        isOpen: true,
        opensAt: '2027-06-09T07:00:00.000Z',
        closesAt: '2027-06-09T12:00:00.000Z',
      });
    });

    it('публично показываются действующие и начинающиеся в ближайшие 10 дней особые периоды; в админке — все', async () => {
      const periods = [
        {
          title: 'Прошедший',
          dateFrom: '2027-05-01',
          dateTo: '2027-05-05',
          weekdays: 'пн-пт: 10-15',
        },
        {
          title: 'Действующий',
          dateFrom: '2027-06-01',
          dateTo: '2027-06-10',
          weekdays: 'пн-пт: 10-15',
        },
        // Начинается через 8 дней — успеет попасть в примечание к графику
        { title: 'Скоро', dateFrom: '2027-06-15', dateTo: '2027-06-17', weekdays: 'пн-пт: 10-15' },
        // Начинается через 11 дней — на сайте пока не показывается
        { title: 'Позже', dateFrom: '2027-06-18', dateTo: '2027-06-20', weekdays: 'пн-пт: 10-15' },
        { title: 'Далеко', dateFrom: '2027-08-10', dateTo: '2027-08-12', weekdays: 'пн-пт: 10-15' },
      ];
      const salon = {
        ...dbRecord,
        workingHoursWeekdays: 'пн-пт: 11-19',
        temporaryWorkingHours: periods,
      };

      const [publicSalon] = (await createOfficeService(salon).getPublic()).salons;
      const adminSalon = await createOfficeService(salon).getAdminSalon('s1');

      expect(publicSalon.temporaryWorkingHours.map((t) => [t.title, t.active])).toEqual([
        ['Действующий', true],
        ['Скоро', false],
      ]);
      // Действующий период задаёт и сегодняшние часы
      expect(publicSalon.today).toMatchObject({ opensAt: '2027-06-07T07:00:00.000Z' });
      expect(adminSalon.temporaryWorkingHours.map((t) => t.title)).toEqual([
        'Прошедший',
        'Действующий',
        'Скоро',
        'Позже',
        'Далеко',
      ]);
    });

    it('список праздников для админки — от сегодняшнего дня вперёд', async () => {
      const findMany = jest.fn().mockResolvedValue([newYear]);
      const service = createService({ workDayHoliday: { findMany } });

      expect(await service.listHolidays()).toEqual([
        { id: 'h1', title: 'Новый год', dateFrom: '2027-06-08', dateTo: '2027-06-09' },
      ]);
      expect(findMany).toHaveBeenCalledWith({
        where: { dateTo: { gte: new Date('2027-06-07T00:00:00.000Z') } },
        orderBy: [{ dateFrom: 'asc' }, { dateTo: 'asc' }],
      });
    });
  });

  it('справочники для привязки: офисы с графиком и сотрудники', async () => {
    const service = createService({
      office: {
        findMany: jest.fn().mockResolvedValue([{ ...office, address: 'ул. Книповича, 25' }]),
      },
      user: {
        findMany: jest.fn().mockResolvedValue([
          {
            id: 'u1',
            firstName: 'Мария',
            lastName: 'Иванова',
            workDayTrackingEnabled: true,
            office: { name: 'Книповича' },
          },
          {
            id: 'u2',
            firstName: null,
            lastName: null,
            workDayTrackingEnabled: false,
            office: null,
          },
        ]),
      },
      workDaySettings: { findUnique: jest.fn().mockResolvedValue(null) },
      workDayHoliday: { findMany: jest.fn().mockResolvedValue([]) },
    });

    expect(await service.listOfficeOptions()).toEqual([
      {
        id: 'o1',
        name: 'Книповича',
        address: 'ул. Книповича, 25',
        weeklyLines: ['пн-пт: 9-18', 'сб-вс: выходной'],
      },
    ]);
    expect(await service.listEmployeeOptions()).toEqual([
      {
        id: 'u1',
        firstName: 'Мария',
        lastName: 'Иванова',
        name: 'Мария Иванова',
        officeName: 'Книповича',
        workDayTrackingEnabled: true,
      },
      {
        id: 'u2',
        firstName: null,
        lastName: null,
        name: '',
        officeName: null,
        workDayTrackingEnabled: false,
      },
    ]);
  });
});
