import { ContactWorkingHoursMode } from '@prisma/client';

import type { SalonDay, ScheduleChange } from './contacts-schedule';

/** Форма ответа API контактов: как данные салонов и страницы выглядят для фронта. */

export interface ContactsPageData {
  pageTitle: string;
  introText: string | null;
  isPublished: boolean;
}

/** Привязанный аккаунт сотрудника — только в админке */
export interface ContactSalonEmployeeData {
  id: string;
  firstName: string | null;
  lastName: string | null;
  /** null — сотрудник не привязан к офису в «Рабочих днях» */
  officeName: string | null;
}

export interface ContactSalonManagerData {
  id: string;
  /** Имя, введённое вручную: показывается, если менеджер не привязан к сотруднику или у того не заполнено имя */
  name: string;
  /** Имя на сайте: имя сотрудника из аккаунта (без фамилии), иначе — name */
  displayName: string;
  phone: string | null;
  email: string | null;
  /** Чем занимается менеджер: задачи и вопросы, с которыми к нему обращаться */
  responsibilities: string | null;
  /** Фото менеджера */
  photoUrl: string | null;
  sortOrder: number;
  employee?: ContactSalonEmployeeData | null;
}

/** Режим работы тремя строками — как в подвале сайта */
export interface WorkingHoursData {
  weekdays: string | null;
  saturday: string | null;
  sunday: string | null;
}

export interface TemporaryWorkingHoursData extends WorkingHoursData {
  /** Повод: «Отпуск», «Праздничные дни» */
  title: string | null;
  /** Первый день периода (ГГГГ-ММ-ДД, включительно); null — без ограничения */
  dateFrom: string | null;
  /** Последний день периода (ГГГГ-ММ-ДД, включительно); null — бессрочно */
  dateTo: string | null;
  /** Действует сегодня */
  active: boolean;
}

/** Праздничный день (период) из «Рабочих дней» */
export interface ContactHolidayData {
  title: string | null;
  /** «ГГГГ-ММ-ДД», включительно */
  dateFrom: string;
  dateTo: string;
}

/** Режим салона по данным «Рабочих дней» — только когда workingHoursMode = OFFICE */
export interface SalonScheduleData {
  /** Недельный график салона («пн-пт: 9-18», «сб-вс: выходной») */
  weeklyLines: string[];
  /** Менеджеры, у которых сегодня действует индивидуальный график, — с их строками графика */
  employees: Array<{ managerId: string; lines: string[] }>;
  /** Отклонения менеджеров от графика на сегодня и ближайшие дни: выходные, поздние выходы и т.п. */
  changes: ScheduleChange[];
}

export interface ContactSalonData {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  /** Фото салона в порядке показа; первое — основное */
  images: string[];
  workingHoursMode: ContactWorkingHoursMode;
  /** Офис «Рабочих дней», по графику которого работает салон (для OFFICE) */
  office: { id: string; name: string } | null;
  /** Салон работает в праздничные дни: праздники его не закрывают */
  workOnHolidays: boolean;
  /**
   * Режим, заданный вручную (MANUAL). В админке — как заполнено (null — на сайте берётся общий
   * режим из подвала); в публичной выдаче — строки для показа: пустые заменены общим режимом.
   */
  workingHours: WorkingHoursData;
  /**
   * Особые периоды поверх обычного режима (работа в праздник, ремонт, отпуск салона).
   * В админке — все, с признаком active; в публичной выдаче — действующие сегодня
   * или начинающиеся в ближайшие пять недель.
   */
  temporaryWorkingHours: TemporaryWorkingHoursData[];
  /**
   * Сегодня: работает ли салон, с какого и по какое время — для статуса «откроется через …».
   * null — не определить (строка ручного режима вроде «по записи»).
   */
  today: SalonDay | null;
  /** Ближайшее открытие после сегодняшнего дня (ISO); null — в ближайшие две недели не открывается */
  nextOpenAt: string | null;
  /** Праздники в ближайшие пять недель, когда салон закрыт (пусто, если салон работает в праздники) */
  holidays: ContactHolidayData[];
  schedule: SalonScheduleData | null;
  sortOrder: number;
  isPublished: boolean;
  managers: ContactSalonManagerData[];
}

export interface PublicContactsData {
  page: ContactsPageData | null;
  salons: ContactSalonData[];
}

/** Офис для привязки салона — с недельным графиком */
export interface ContactOfficeOption {
  id: string;
  name: string;
  address: string | null;
  weeklyLines: string[];
}

/** Сотрудник для привязки менеджера */
export interface ContactEmployeeOption {
  id: string;
  firstName: string | null;
  lastName: string | null;
  /** Имя и фамилия — как в админке */
  name: string;
  officeName: string | null;
}

/** Праздник для списка в админке контактов */
export interface ContactHolidayItem extends ContactHolidayData {
  id: string;
}
