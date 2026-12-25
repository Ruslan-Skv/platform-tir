/**
 * Тестовые данные блока «Контакты»: три салона с адресами, телефонами и менеджерами, у салонов —
 * график по офисам «Рабочих дней» и примечания к нему (праздник, отпуск, ранний уход). Образец —
 * боевой сайт: «Салон Гермес» с менеджером Юлией, работающей по своему графику.
 *
 * График салона на сайте считается по менеджерам с включённым учётом времени («Учёт времени»
 * в «Рабочих днях»), а если таких в салоне нет — по всем. Тестовые салоны показывают все случаи:
 *   • «Салон Гермес» — Юлия без учёта времени, но в салоне одна: на сайте её график;
 *   • «Салон Весна» — Ольга без учёта времени, одна в салоне: график офиса и отпуск в примечании;
 *   • «Салон на Кипиловича» — Марина с учётом времени и Татьяна без учёта, у обеих свой график:
 *     на сайте график только Мариной. У Марины открыт сегодняшний рабочий день — кружок у её
 *     имени на сайте залит («Я уже на работе»); у Татьяны кружка нет.
 *
 * Идемпотентный: доводит тестовые данные до описанных здесь, ничего не удаляя и не перезаписывая
 * правок, сделанных в админке. Существующие офисы не меняет; тестовым менеджерам создаются свои
 * аккаунты (фамилия «Тест (контакты)»), недостающие менеджеры, графики и заявки добавляются.
 * Учёт времени включён только у Марины — без открытого рабочего дня она попадёт в уведомления
 * о невыходе, как настоящий сотрудник.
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
/** Фамилия тестовых аккаунтов — по ней отличаем свои от настоящих сотрудников. */
const TEST_LAST_NAME = 'Тест (контакты)';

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

/** График Марины: пн-пт 12-19, сб 12-16. */
const MARINA_WEEKLY = {
  1: day(true, '12:00', '19:00'),
  2: day(true, '12:00', '19:00'),
  3: day(true, '12:00', '19:00'),
  4: day(true, '12:00', '19:00'),
  5: day(true, '12:00', '19:00'),
  6: day(true, '12:00', '16:00'),
  7: day(false, '12:00', '16:00'),
};

/** График Татьяны: пн-пт 10:20-17:20 — учёт времени выключен, график салона он не задаёт. */
const TATIANA_WEEKLY = {
  1: day(true, '10:20', '17:20'),
  2: day(true, '10:20', '17:20'),
  3: day(true, '10:20', '17:20'),
  4: day(true, '10:20', '17:20'),
  5: day(true, '10:20', '17:20'),
  6: day(false, '12:00', '16:00'),
  7: day(false, '12:00', '16:00'),
};

const RESPONSIBILITIES = 'Ремонт квартир, окна, натяжные потолки, двери, жалюзи';

/**
 * Тестовый менеджер: свой аккаунт сотрудника, чтобы салон считал график по нему.
 * tracked — включён ли у аккаунта учёт времени: график салона на сайте считается
 * только по менеджерам с учётом.
 */
const employee = (firstName, login, officeName, weeklySchedule = null, tracked = true) => ({
  email: `contacts-test.${login}@example.local`,
  firstName,
  officeName,
  weeklySchedule,
  tracked,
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
        // Учёт времени выключен, но она в салоне одна — салон всё равно считается по её графику
        employee: employee('Юлия', 'julia', 'Гермес', JULIA_WEEKLY, false),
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
        // Учёт времени выключен, но она в салоне одна — салон всё равно считается по ней
        employee: employee('Ольга', 'olga', 'Весна', null, false),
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
        // Учёт времени выключен, а график в карточке есть — как у сотрудника, который по нему
        // не работает: на сайте график салона считается только по Марине
        employee: employee('Татьяна', 'tatiana', 'Книповича', TATIANA_WEEKLY, false),
        responsibilities: RESPONSIBILITIES,
        phone: '+7 (911) 300-10-30',
        email: null,
      },
      {
        employee: employee('Марина', 'marina', 'Книповича', MARINA_WEEKLY),
        responsibilities: RESPONSIBILITIES,
        phone: '+7 (911) 300-10-40',
        email: null,
        // Ближайший рабочий день уходит в 15:00 — примечание «… салон работает до 15:00»
        earlyLeave: { offset: nextWorkdayOffset(), endTime: '15:00' },
        // Сегодня рабочий день открыт — кружок у имени на сайте залит зелёным
        openWorkDay: true,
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
      lastName: TEST_LAST_NAME,
      role: 'MANAGER',
      isActive: true,
      workDayTrackingEnabled: source.tracked,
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

/**
 * Открытый рабочий день за сегодня — один раз за день. День, открытый вчера, «Рабочие дни»
 * закрывают сами; кружок у имени на сайте залит, пока открыт сегодняшний.
 */
async function ensureOpenWorkDay(userId, officeId) {
  const today = dbDate(isoDate());
  const existing = await prisma.workDay.findUnique({
    where: { userId_workDate: { userId, workDate: today } },
  });
  if (existing) return;
  await prisma.workDay.create({
    data: {
      userId,
      officeId,
      workDate: today,
      status: 'OPEN',
      startedAt: new Date(),
      startedFromIp: '127.0.0.1',
      startedFromUserAgent: MARK,
    },
  });
}

/** Менеджер салона — строка в блоке «Контакты». */
function managerData(manager, index, userId) {
  return {
    name: manager.employee.firstName,
    userId,
    phone: manager.phone,
    email: manager.email,
    responsibilities: manager.responsibilities,
    sortOrder: index,
  };
}

async function seedSalon(salon) {
  const office = await findOrCreateOffice(salon.office);
  const select = { select: { id: true, managers: { select: { userId: true } } } };
  let record = await prisma.contactSalon.findFirst({ where: { name: salon.name }, ...select });
  const created = !record;
  if (!record) {
    record = await prisma.contactSalon.create({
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
            salon.managers.map(async (manager, index) =>
              managerData(
                manager,
                index,
                (await findOrCreateEmployee(manager.employee, office)).id,
              ),
            ),
          ),
        },
      },
      ...select,
    });
  } else {
    // Салон уже есть: добавляем только менеджеров, появившихся в сиде позже
    const bound = new Set(record.managers.map((row) => row.userId));
    for (const [index, manager] of salon.managers.entries()) {
      const user = await findOrCreateEmployee(manager.employee, office);
      if (bound.has(user.id)) continue;
      await prisma.contactSalonManager.create({
        data: { salonId: record.id, ...managerData(manager, index, user.id) },
      });
    }
  }

  for (const manager of salon.managers) {
    const user = await findOrCreateEmployee(manager.employee, office);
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
    if (manager.openWorkDay) {
      await ensureOpenWorkDay(user.id, office.id);
    }
  }
  return created;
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
    const created = await seedSalon(salon);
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
