/**
 * Тестовые данные блока «Контакты»: три салона с адресами, телефонами и менеджерами, у салонов —
 * график по офисам «Рабочих дней» и примечания к нему (праздник, отпуск, ранний уход). Образец —
 * боевой сайт: «Салон Гермес» с менеджером Юлией, работающей по своему графику.
 *
 * Идемпотентный: всё, что уже есть (по имени, почте, дате), не трогает — правки, сделанные
 * в админке, не перезаписывает. Существующие офисы и аккаунты не меняет: тестовым менеджерам
 * создаются свои аккаунты (пометка «Тест (контакты)»), учёт рабочего дня у них выключен —
 * в уведомления о невыходе они не попадают.
 *
 * Usage (локально):
 *   cd backend && node prisma/seed-contacts.cjs
 *
 * Docker:
 *   docker compose exec backend node prisma/seed-contacts.cjs
 *
 * Env: DATABASE_URL — сначала из backend/.env (локально база на localhost), затем из общего ../.env
 */
const path = require('path');
const { randomBytes } = require('crypto');

require('dotenv').config({ path: path.resolve(process.cwd(), '.env') });
require('dotenv').config({ path: path.resolve(process.cwd(), '../.env') });

const bcrypt = require('bcrypt');
const { PrismaClient } = require('@prisma/client');

const prisma = new PrismaClient();

const DAY_MS = 24 * 60 * 60 * 1000;
const MARK = 'Тестовые данные блока «Контакты»';

/** «ГГГГ-ММ-ДД» в часовом поясе компании через offset дней от сегодня. */
function isoDate(offset = 0) {
  return new Intl.DateTimeFormat('en-CA', {
    timeZone: 'Europe/Moscow',
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
  }).format(new Date(Date.now() + offset * DAY_MS));
}

/** UTC-полночь даты «ГГГГ-ММ-ДД» — как даты @db.Date в базе. */
const dbDate = (iso) => new Date(`${iso}T00:00:00.000Z`);

const day = (enabled, startTime, endTime) => ({
  enabled,
  startTime,
  endTime,
  gracePeriodMinutes: 10,
});

/** Недельный график офиса: пн-пт 11-19, сб 12-16, вс — выходной (ключи «1»–«7», пн–вс). */
const OFFICE_WEEKLY = {
  1: day(true, '11:00', '19:00'),
  2: day(true, '11:00', '19:00'),
  3: day(true, '11:00', '19:00'),
  4: day(true, '11:00', '19:00'),
  5: day(true, '11:00', '19:00'),
  6: day(true, '12:00', '16:00'),
  7: day(false, '12:00', '16:00'),
};

/** График Юлии: понедельник и воскресенье — выходные, вт-пт 10:15-17:30, сб 12-16. */
const JULIA_WEEKLY = {
  1: day(false, '11:00', '19:00'),
  2: day(true, '10:15', '17:30'),
  3: day(true, '10:15', '17:30'),
  4: day(true, '10:15', '17:30'),
  5: day(true, '10:15', '17:30'),
  6: day(true, '12:00', '16:00'),
  7: day(false, '12:00', '16:00'),
};

const RESPONSIBILITIES = 'Ремонт квартир, окна, натяжные потолки, двери, жалюзи';

/** Тестовый менеджер: свой аккаунт сотрудника, чтобы салон считал график по нему. */
const employee = (firstName, login, officeName, weeklySchedule = null) => ({
  email: `contacts-test.${login}@example.local`,
  firstName,
  officeName,
  weeklySchedule,
});

/** Смещение до ближайшего рабочего дня офиса (пн-пт), начиная с `from` (0 — сегодня). */
function nextWorkdayOffset(from = 1) {
  let offset = from;
  while ([0, 6].includes(dbDate(isoDate(offset)).getUTCDay())) offset += 1;
  return offset;
}

/** Ближайший понедельник (не раньше, чем через неделю, если сегодня понедельник) — с него отпуск Ольги. */
function nextMondayOffset() {
  return (8 - dbDate(isoDate()).getUTCDay()) % 7 || 7;
}

/** Праздник «Новый год!» — 31 декабря – 10 января ближайшего Нового года. */
function newYearRange() {
  const year = Number(isoDate().slice(0, 4));
  const from = isoDate() <= `${year}-01-10` ? `${year - 1}-12-31` : `${year}-12-31`;
  return { dateFrom: from, dateTo: `${Number(from.slice(0, 4)) + 1}-01-10` };
}

const SALONS = [
  {
    name: 'Салон Гермес',
    address: 'г. Мурманск ул. Баумана д. 3',
    phone: '8 (8152) 60-12-20',
    office: 'Гермес',
    managers: [
      {
        employee: employee('Юлия', 'julia', 'Гермес', JULIA_WEEKLY),
        responsibilities: RESPONSIBILITIES,
        phone: null,
        email: null,
        // Сегодня выходной — на сайте салон закрыт и откроется завтра в 10:15
        dayOffs: [0],
      },
    ],
  },
  {
    name: 'Салон Весна',
    address: 'г. Мурманск пр. Героев-Североморцев д. 49',
    phone: '8 (8152) 60-12-80',
    office: 'Весна',
    managers: [
      {
        employee: employee('Ольга', 'olga', 'Весна'),
        responsibilities: RESPONSIBILITIES,
        phone: '+7 (911) 300-10-20',
        email: 'olga@example.ru',
        dayOffs: [0],
        // Отпуск с ближайшего понедельника по среду — примечание «… салон закрыт — отпуск»
        vacation: [nextMondayOffset(), nextMondayOffset() + 2],
      },
    ],
  },
  {
    name: 'Салон на Кипиловича',
    address: 'г. Мурманск ул. Книповича д. 25',
    phone: '8 (8152) 60-12-90',
    office: 'Книповича',
    managers: [
      {
        employee: employee('Татьяна', 'tatiana', 'Книповича'),
        responsibilities: RESPONSIBILITIES,
        phone: '+7 (911) 300-10-30',
        email: null,
        // Ближайший рабочий день уходит в 15:00 — примечание «… салон работает с … до 15:00»
        earlyLeave: { offset: nextWorkdayOffset(), endTime: '15:00' },
      },
    ],
  },
];

async function findOrCreateOffice(name) {
  const existing = await prisma.office.findFirst({ where: { name } });
  if (existing) return existing;
  return prisma.office.create({
    data: {
      name,
      isActive: true,
      workDayStartTime: '11:00',
      workDayEndTime: '19:00',
      workDaysOfWeek: [1, 2, 3, 4, 5],
      workDayWeeklySchedule: OFFICE_WEEKLY,
      gracePeriodMinutes: 10,
    },
  });
}

async function findOrCreateEmployee(source, office) {
  const existing = await prisma.user.findUnique({ where: { email: source.email } });
  if (existing) return existing;
  return prisma.user.create({
    data: {
      email: source.email,
      // Пароль случайный и нигде не сохраняется: войти тестовому аккаунту некуда
      password: await bcrypt.hash(randomBytes(24).toString('base64url'), 10),
      firstName: source.firstName,
      lastName: 'Тест (контакты)',
      role: 'MANAGER',
      isActive: true,
      workDayTrackingEnabled: false,
      officeId: office.id,
    },
  });
}

async function ensureSchedulePeriod(userId, weeklySchedule) {
  if (!weeklySchedule) return;
  const existing = await prisma.workDayUserSchedulePeriod.findFirst({ where: { userId } });
  if (existing) return;
  // Бессрочный период «с начала учёта» — график действует всегда
  await prisma.workDayUserSchedulePeriod.create({
    data: { userId, dateFrom: null, dateTo: null, weeklySchedule },
  });
}

/** Согласованная заявка сотрудника на дату — один раз. */
async function ensureRequest(userId, type, requestDate, extra = {}) {
  const existing = await prisma.workDayRequest.findFirst({ where: { userId, type, requestDate } });
  if (existing) return;
  await prisma.workDayRequest.create({
    data: {
      userId,
      type,
      status: 'APPROVED',
      requestDate,
      requestDateTo: null,
      proposedEndTime: null,
      comment: MARK,
      ...extra,
    },
  });
}

async function ensureLeave(userId, type, dateFrom, dateTo) {
  const existing = await prisma.workDayLeave.findFirst({
    where: { userId, type, dateFrom, dateTo },
  });
  if (existing) return;
  await prisma.workDayLeave.create({ data: { userId, type, dateFrom, dateTo, comment: MARK } });
}

async function seedSalon(salon) {
  const existing = await prisma.contactSalon.findFirst({ where: { name: salon.name } });
  if (existing) return { salon: existing, created: false };

  const office = await findOrCreateOffice(salon.office);
  const created = await prisma.contactSalon.create({
    data: {
      name: salon.name,
      address: salon.address,
      phone: salon.phone,
      workingHoursMode: 'OFFICE',
      officeId: office.id,
      sortOrder: SALONS.indexOf(salon),
      isPublished: true,
      managers: {
        create: await Promise.all(
          salon.managers.map(async (manager, index) => ({
            name: manager.employee.firstName,
            userId: (await findOrCreateEmployee(manager.employee, office)).id,
            phone: manager.phone,
            email: manager.email,
            responsibilities: manager.responsibilities,
            sortOrder: index,
          })),
        ),
      },
    },
    include: { managers: true, office: { select: { name: true } } },
  });

  for (const manager of salon.managers) {
    const user = await prisma.user.findUnique({ where: { email: manager.employee.email } });
    await ensureSchedulePeriod(user.id, manager.employee.weeklySchedule);
    for (const offset of manager.dayOffs ?? []) {
      await ensureRequest(user.id, 'DAY_OFF', dbDate(isoDate(offset)));
    }
    if (manager.vacation) {
      await ensureLeave(
        user.id,
        'VACATION',
        dbDate(isoDate(manager.vacation[0])),
        dbDate(isoDate(manager.vacation[1])),
      );
    }
    if (manager.earlyLeave) {
      await ensureRequest(user.id, 'EARLY_LEAVE', dbDate(isoDate(manager.earlyLeave.offset)), {
        proposedEndTime: manager.earlyLeave.endTime,
      });
    }
  }
  return { salon: created, created: true };
}

async function main() {
  const holiday = newYearRange();
  const existingHoliday = await prisma.workDayHoliday.findFirst({
    where: { title: 'Новый год!', dateFrom: dbDate(holiday.dateFrom) },
  });
  if (!existingHoliday) {
    await prisma.workDayHoliday.create({
      data: {
        title: 'Новый год!',
        dateFrom: dbDate(holiday.dateFrom),
        dateTo: dbDate(holiday.dateTo),
      },
    });
  }

  for (const salon of SALONS) {
    const { created } = await seedSalon(salon);
    console.log(`${created ? '✅ создан' : '↔️ уже есть'}: ${salon.name}`);
  }

  const total = await prisma.contactSalon.count();
  console.log(
    `\nСалонов в блоке «Контакты»: ${total}. Праздник «Новый год!»: ${holiday.dateFrom} – ${holiday.dateTo}.`,
  );
}

main()
  .catch((error) => {
    console.error('❌ Ошибка наполнения контактов:', error.message);
    process.exitCode = 1;
  })
  .finally(() => prisma.$disconnect());
