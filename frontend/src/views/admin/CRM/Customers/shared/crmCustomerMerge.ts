import type { CrmCustomerDetail, CrmCustomerMergeMoved } from '@/shared/api/admin-crm';

import { normalizeObjectAddresses, parseObjectAddresses } from './crmCustomerExtendedProfile';
import { normalizeCrmPhoneDigits } from './crmCustomerPhone';

type MergeCardFields = Pick<
  CrmCustomerDetail,
  'id' | 'createdAt' | 'phone' | 'phones' | 'extendedProfile'
>;

/** Все телефоны карточки (phones, иначе одиночный phone), без пустых. */
export function crmCustomerPhones(card: Pick<CrmCustomerDetail, 'phone' | 'phones'>): string[] {
  const list = card.phones?.length ? card.phones : card.phone ? [card.phone] : [];
  const out: string[] = [];
  for (const raw of list) {
    const t = raw?.trim();
    if (t && !out.includes(t)) out.push(t);
  }
  return out;
}

/** Главная карточка по умолчанию — созданная раньше; при равенстве дат — первая из пары. */
export function defaultMergeTargetId(
  first: Pick<CrmCustomerDetail, 'id' | 'createdAt'>,
  second: Pick<CrmCustomerDetail, 'id' | 'createdAt'>
): string {
  const a = Date.parse(first.createdAt ?? '');
  const b = Date.parse(second.createdAt ?? '');
  if (Number.isFinite(a) && Number.isFinite(b) && a !== b) return a < b ? first.id : second.id;
  return first.id;
}

/** У карточек есть общий номер (по цифрам; «8…» и «+7…» — один номер). */
export function crmCustomersSharePhone(
  first: Pick<CrmCustomerDetail, 'phone' | 'phones'>,
  second: Pick<CrmCustomerDetail, 'phone' | 'phones'>
): boolean {
  const firstDigits = new Set(
    crmCustomerPhones(first)
      .map((p) => normalizeCrmPhoneDigits(p))
      .filter((d): d is string => Boolean(d))
  );
  if (firstDigits.size === 0) return false;
  return crmCustomerPhones(second).some((p) => {
    const d = normalizeCrmPhoneDigits(p);
    return Boolean(d && firstDigits.has(d));
  });
}

/** Что будет добавлено в главную карточку из дубля (те же правила, что в бэкенде). */
export function crmMergeAddedPreview(
  target: MergeCardFields,
  source: MergeCardFields
): { phones: string[]; objectAddresses: string[] } {
  const targetDigits = new Set(
    crmCustomerPhones(target)
      .map((p) => normalizeCrmPhoneDigits(p))
      .filter((d): d is string => Boolean(d))
  );
  const phones = crmCustomerPhones(source).filter((p) => {
    const d = normalizeCrmPhoneDigits(p);
    return !(d ? targetDigits.has(d) : crmCustomerPhones(target).includes(p));
  });

  const targetAddresses = parseObjectAddresses(
    target.extendedProfile as Record<string, unknown> | null | undefined
  );
  const objectAddresses = parseObjectAddresses(
    source.extendedProfile as Record<string, unknown> | null | undefined
  ).filter((a) => !targetAddresses.includes(a));

  return { phones, objectAddresses };
}

const MOVED_LABELS: Array<[keyof CrmCustomerMergeMoved, string]> = [
  ['documentPackages', 'договоров'],
  ['measurements', 'замеров'],
  ['estimatePresets', 'расчётов'],
  ['invoices', 'счетов'],
  ['deals', 'сделок'],
  ['interactions', 'взаимодействий'],
  ['tasks', 'задач'],
];

/** «договоров: 2 · замеров: 1» — только то, что реально переносится. */
export function formatCrmMergeMoved(moved: CrmCustomerMergeMoved): string {
  const parts = MOVED_LABELS.filter(([key]) => (moved[key] ?? 0) > 0).map(
    ([key, label]) => `${label}: ${moved[key]}`
  );
  return parts.length > 0 ? parts.join(' · ') : 'нечего переносить';
}

/** Первый поисковый запрос при подборе карточки для объединения: телефон цифрами (находит
 *  все карточки с этим номером), иначе пусто. */
export function crmMergeSearchSeed(card: Pick<CrmCustomerDetail, 'phone' | 'phones'>): string {
  const phone = crmCustomerPhones(card)[0];
  const digits = phone ? phone.replace(/\D/g, '') : '';
  return digits.length >= 4 ? digits : '';
}

/** Что показано над списком карточек для объединения: кандидаты найдены по телефону
 *  заказчика (автопоиск) или по введённому вручную запросу. */
export type CrmMergeSearchStatus =
  | { state: 'byPhone'; count: number }
  | { state: 'byQuery'; query: string; count: number }
  /** Запрос короче двух символов и телефона у карточки нет — искать не по чему. */
  | { state: 'tooShort' };

/** Пояснение над списком кандидатов: по чему искали и что нашли. */
export function formatCrmMergeSearchStatus(status: CrmMergeSearchStatus): string {
  if (status.state === 'tooShort') {
    return 'Введите ФИО, телефон или адрес объекта — от двух символов.';
  }
  if (status.state === 'byPhone') {
    return status.count > 0
      ? `С тем же телефоном найдено: ${status.count}. Выберите карточку-дубль.`
      : 'С тем же телефоном других карточек нет.';
  }
  return status.count > 0
    ? `Найдено: ${status.count}. Выберите карточку-дубль.`
    : `По запросу «${status.query}» карточек не найдено.`;
}

/** Адреса объекта, которых ещё нет в карточке: их добавляем, когда «новый» заказчик
 *  оказался уже существующим (дубль по телефону). */
export function crmObjectAddressesMissingInCard(
  card: Pick<CrmCustomerDetail, 'extendedProfile'>,
  newAddresses: readonly string[]
): string[] {
  const existing = parseObjectAddresses(
    card.extendedProfile as Record<string, unknown> | null | undefined
  );
  return normalizeObjectAddresses(newAddresses).filter((a) => !existing.includes(a));
}
