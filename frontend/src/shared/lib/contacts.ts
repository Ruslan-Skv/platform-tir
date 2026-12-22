import { publicUploadUrl } from '@/shared/lib/public-upload-url';
import type {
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

export interface ContactSalonManagerInfo {
  id: string;
  name: string;
  phone: string | null;
  email: string | null;
  /** Чем занимается менеджер: задачи и вопросы, с которыми к нему обращаться */
  responsibilities: string | null;
  /** Фото менеджера */
  photoUrl: string | null;
  sortOrder: number;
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
  /**
   * Стандартный режим работы салона. В админке — как заполнено (null — на сайте берётся общий
   * режим из подвала); в публичной выдаче — уже с подстановкой общего режима.
   */
  workingHours?: WorkingHours | null;
  /**
   * Временные режимы на периоды (отпуск, праздники): в админке — все, в публичной выдаче —
   * только действующие сегодня.
   */
  temporaryWorkingHours?: TemporaryWorkingHours[];
}

export interface PublicContactsData {
  page: ContactsPageInfo | null;
  salons: ContactSalonInfo[];
}

export type ContactSalonManagerInput = {
  name: string;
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
  /** Стандартный режим работы салона; null — строка берётся из общего режима в подвале */
  workingHours?: WorkingHoursInput;
  /** Временные режимы; пустой массив — удалить все */
  temporaryWorkingHours?: TemporaryWorkingHoursInput[];
};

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
