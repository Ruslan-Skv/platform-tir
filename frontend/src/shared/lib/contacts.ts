import { publicUploadUrl } from '@/shared/lib/public-upload-url';
import { formatWorkingHours } from '@/shared/lib/working-hours';
import type {
  SalonDay,
  SalonHoliday,
  SalonSchedule,
  SalonWorkingHoursMode,
  TemporaryWorkingHours,
  TemporaryWorkingHoursInput,
  WorkingHours,
  WorkingHoursInput,
} from '@/shared/lib/working-hours';

export interface ContactsPageInfo {
  pageTitle: string;
  introText: string | null;
  isPublished: boolean;
}

/** Аккаунт сотрудника, к которому привязан менеджер (для графика) — только в админке. */
export interface ContactSalonEmployee {
  id: string;
  firstName: string | null;
  lastName: string | null;
  /** null — сотрудник не привязан к офису в «Рабочих днях» */
  officeName: string | null;
  /**
   * Включён учёт времени в «Рабочих днях»: график такого сотрудника задаёт график салона
   * на сайте; сотрудник без учёта на него не влияет, если есть хоть один с учётом
   */
  workDayTrackingEnabled: boolean;
}

/** Рабочий день менеджера на сегодня — для кружка у имени на сайте. */
export interface ContactManagerWorkDay {
  /** Сотрудник открыл рабочий день, и по графику он ещё не закончился */
  isOpen: boolean;
  /** Конец рабочего дня по графику (ISO); после этого кружок гаснет, даже если день не закрыт в системе */
  endsAt: string | null;
}

export interface ContactSalonManagerInfo {
  id: string;
  /** Имя, введённое вручную: показывается, если менеджер не привязан к сотруднику или у того не заполнено имя */
  name: string;
  /** Имя на сайте: имя сотрудника из аккаунта (без фамилии), иначе — name */
  displayName?: string;
  phone: string | null;
  email: string | null;
  /** Чем занимается менеджер: задачи и вопросы, с которыми к нему обращаться */
  responsibilities: string | null;
  /** Фото менеджера */
  photoUrl: string | null;
  sortOrder: number;
  employee?: ContactSalonEmployee | null;
  /**
   * Рабочий день привязанного сотрудника с включённым учётом времени — кружок у имени на сайте;
   * нет или null — кружка не будет
   */
  workDay?: ContactManagerWorkDay | null;
}

export interface ContactSalonInfo {
  id: string;
  name: string;
  address: string;
  phone: string | null;
  /** Фото салона в порядке показа; первое — основное */
  images: string[];
  sortOrder: number;
  isPublished: boolean;
  managers: ContactSalonManagerInfo[];
  /** Откуда берётся режим: по графику офиса и менеджеров («Рабочие дни») или вручную */
  workingHoursMode?: SalonWorkingHoursMode;
  /** Офис «Рабочих дней», по графику которого работает салон (для OFFICE) */
  office?: { id: string; name: string } | null;
  /** Салон работает в праздничные дни: праздники его не закрывают */
  workOnHolidays?: boolean;
  /**
   * Режим, заданный вручную. В админке — как заполнено (null — на сайте берётся общий режим
   * из подвала); в публичной выдаче — уже с подстановкой общего режима.
   */
  workingHours?: WorkingHours | null;
  /**
   * Особые периоды поверх обычного режима (работа в праздник, ремонт, отпуск салона).
   * В админке — все, с признаком active; в публичной выдаче — действующие сегодня
   * или начинающиеся в ближайшие 10 дней.
   */
  temporaryWorkingHours?: TemporaryWorkingHours[];
  /** Сегодня: работает ли салон, с какого и по какое время; null — не определить */
  today?: SalonDay | null;
  /** Ближайшее открытие после сегодняшнего дня (ISO) */
  nextOpenAt?: string | null;
  /** Праздники в ближайшие 10 дней, когда салон закрыт */
  holidays?: SalonHoliday[];
  /** Режим по данным «Рабочих дней» — только для OFFICE */
  schedule?: SalonSchedule | null;
}

export interface PublicContactsData {
  page: ContactsPageInfo | null;
  salons: ContactSalonInfo[];
}

/**
 * Рабочие дни менеджеров на сейчас — лёгкий ответ для опроса, пока открыта страница
 * (кружки у имён). По id менеджеров с учётом времени.
 */
export interface ManagersAtWorkData {
  managers: Record<string, ContactManagerWorkDay>;
}

export type ContactSalonManagerInput = {
  /** Имя на сайте, если менеджер не привязан к сотруднику или у того не заполнено имя */
  name?: string | null;
  /** Аккаунт сотрудника: имя на сайте берётся из него (только имя), график — для режима салона */
  userId?: string | null;
  phone?: string | null;
  email?: string | null;
  responsibilities?: string | null;
  photoUrl?: string | null;
  sortOrder?: number;
};

export type ContactSalonInput = {
  name: string;
  address: string;
  phone?: string | null;
  images?: string[];
  sortOrder?: number;
  isPublished?: boolean;
  managers?: ContactSalonManagerInput[];
  workingHoursMode?: SalonWorkingHoursMode;
  /** Офис «Рабочих дней», по графику которого работает салон */
  officeId?: string | null;
  /** Салон работает в праздничные дни */
  workOnHolidays?: boolean;
  /** Режим, заданный вручную; null — строка берётся из общего режима в подвале */
  workingHours?: WorkingHoursInput;
  /** Особые периоды поверх обычного режима; пустой массив — удалить все */
  temporaryWorkingHours?: TemporaryWorkingHoursInput[];
};

/** Офис «Рабочих дней» для привязки салона — с недельным графиком. */
export interface ContactOfficeOption {
  id: string;
  name: string;
  address: string | null;
  weeklyLines: string[];
}

/** Сотрудник для привязки менеджера. */
export interface ContactEmployeeOption {
  id: string;
  firstName: string | null;
  lastName: string | null;
  /** Имя и фамилия — как в админке */
  name: string;
  officeName: string | null;
  /** Включён учёт времени в «Рабочих днях» — для подсказки, влияет ли сотрудник на график салона */
  workDayTrackingEnabled: boolean;
}

/** Праздничный день (период) — в эти дни салоны закрыты. */
export interface ContactHoliday extends SalonHoliday {
  id: string;
}

/** Откуда берётся режим салона — подпись в списке админки. */
export function formatSalonMode(
  salon: Pick<ContactSalonInfo, 'workingHoursMode' | 'office' | 'workingHours'>
): string {
  if (salon.workingHoursMode === 'OFFICE') {
    return salon.office
      ? `по графику офиса «${salon.office.name}»`
      : 'по общему режиму из подвала (офис не выбран)';
  }
  const lines = formatWorkingHours(salon.workingHours);
  return lines ? `вручную: ${lines}` : 'вручную, строки не заполнены — на сайте общий режим';
}

/** Менеджеры одной строкой для списка админки: у привязанного — сотрудник (с фамилией) и имя на сайте. */
export function formatSalonManagers(salon: Pick<ContactSalonInfo, 'managers'>): string {
  return salon.managers
    .map((manager) => {
      const siteName = manager.displayName || manager.name || 'без имени';
      if (!manager.employee) return `${siteName} (без привязки)`;
      const account = [manager.employee.lastName, manager.employee.firstName]
        .filter(Boolean)
        .join(' ');
      return `${account || 'Сотрудник'} → на сайте «${siteName}»`;
    })
    .join(', ');
}

export function getContactImageUrl(url: string | null | undefined): string | null {
  if (!url?.trim()) return null;
  const resolved = publicUploadUrl(url.trim());
  return resolved || null;
}

/** Фото в порядке показа, без пустых; нет списка (старый бэкенд) — пусто. */
export function getContactImageUrls(
  urls: readonly (string | null | undefined)[] | null | undefined
): string[] {
  return (urls ?? []).map(getContactImageUrl).filter((url): url is string => url !== null);
}

/**
 * Фото салона из публичных данных. Бэкенд старше и не знает списка фото — у него одно фото
 * в поле imageUrl; показываем его, чтобы страница не осталась без фото.
 */
export function getContactSalonImages(
  salon: Pick<ContactSalonInfo, 'images'> & { imageUrl?: string | null }
): string[] {
  if (Array.isArray(salon.images)) return getContactImageUrls(salon.images);
  return getContactImageUrls([salon.imageUrl]);
}

export function formatContactPhoneHref(phone: string): string {
  const digits = phone.replace(/\D/g, '');
  if (digits.length >= 10) {
    return `tel:+${digits.startsWith('8') ? '7' + digits.slice(1) : digits}`;
  }
  return `tel:${phone}`;
}
