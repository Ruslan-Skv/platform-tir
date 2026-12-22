import type { Customer } from '@prisma/client';

import { digitsOnly } from '../customer-duplicates.util';
import {
  normalizeObjectAddresses,
  parseObjectAddressesFromExtendedProfile,
} from '../crm-object-addresses.util';

/** Данные карточки, которые участвуют в объединении. */
export type CustomerMergeSource = Pick<Customer, 'email' | 'phone' | 'phones' | 'extendedProfile'>;

/** Что добавляется в основную карточку из дубля (для ответа API и записи в истории). */
export type CustomerMergeAdded = {
  phones: string[];
  objectAddresses: string[];
  /** E-mail взят из дубля (у основной его не было); у дубля он очищается — колонка уникальна. */
  email: boolean;
};

export type CustomerMergePlan = {
  /** Изменившиеся поля основной карточки (пусто — карточку менять не нужно). */
  data: {
    email?: string;
    phone?: string | null;
    phones?: string[];
    extendedProfile?: Record<string, unknown>;
  };
  added: CustomerMergeAdded;
};

function collectPhones(customer: CustomerMergeSource): string[] {
  const list = (
    customer.phones?.length ? customer.phones : customer.phone ? [customer.phone] : []
  ).map((p) => (p ?? '').trim());
  const unique: string[] = [];
  for (const p of list) {
    if (p && !unique.includes(p)) unique.push(p);
  }
  return unique;
}

/**
 * План объединения дубля в основную карточку: телефоны и адреса объектов дубля добавляются
 * к основной (её порядок и значения сохраняются), e-mail берётся из дубля, только если у
 * основной его нет. Остальные поля основной карточки не меняются.
 */
export function planCustomerMerge(
  target: CustomerMergeSource,
  source: CustomerMergeSource,
): CustomerMergePlan {
  const targetPhones = collectPhones(target);
  const sourcePhones = collectPhones(source);
  const knownDigits = new Set(targetPhones.map(digitsOnly));
  const addedPhones = sourcePhones.filter((p) => !knownDigits.has(digitsOnly(p)));

  const targetAddresses = parseObjectAddressesFromExtendedProfile(
    target.extendedProfile as Record<string, unknown> | null,
  );
  const sourceAddresses = parseObjectAddressesFromExtendedProfile(
    source.extendedProfile as Record<string, unknown> | null,
  );
  const mergedAddresses = normalizeObjectAddresses([...targetAddresses, ...sourceAddresses]);
  const addedAddresses = mergedAddresses.filter((a) => !targetAddresses.includes(a));

  const targetEmail = (target.email ?? '').trim();
  const sourceEmail = (source.email ?? '').trim();
  const emailFromSource = !targetEmail && Boolean(sourceEmail);

  const data: CustomerMergePlan['data'] = {};
  const added: CustomerMergeAdded = {
    phones: addedPhones,
    objectAddresses: addedAddresses,
    email: emailFromSource,
  };

  if (addedPhones.length > 0) {
    const phones = [...targetPhones, ...addedPhones];
    data.phones = phones;
    data.phone = phones[0] ?? null;
  }
  if (emailFromSource) {
    data.email = sourceEmail;
  }
  if (addedAddresses.length > 0) {
    const ext = (target.extendedProfile ?? {}) as Record<string, unknown>;
    data.extendedProfile = { ...ext, objectAddresses: mergedAddresses };
  }

  return { data, added };
}
