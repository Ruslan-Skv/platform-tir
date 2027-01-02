import { PACKAGE_DIRECTION_REGISTRY } from '../../common/config/package-direction-registry.config';
import type { CrmImportKind } from './crm-import.columns';
import type { ExcelCell } from './crm-import-excel';
import {
  normalizeHeader,
  phoneDigits,
  type ColumnMapping,
  type ImportIssue,
  type ParsedRow,
} from './crm-import-parse';

/** Справочники импорта: карточки клиентов, сотрудники, направления и поиск по ним. */
export type CustomerLite = {
  id: string;
  firstName: string;
  lastName: string | null;
  company: string | null;
  email: string | null;
  phone: string | null;
  phones: string[];
  entityType: string | null;
  managerId: string | null;
  extendedProfile: unknown;
};

/** Дополнение карточки клиента: только пустые поля и новые телефоны. */
export type CustomerUpdatePatch = Record<string, unknown> & {
  phones?: string[];
  phone?: string | null;
  email?: string | null;
};

export type UserLite = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string;
};

export type Lookups = {
  customersByPhone: Map<string, CustomerLite>;
  customersByEmail: Map<string, CustomerLite>;
  users: { byKey: Map<string, UserLite>; ambiguous: Set<string> };
  directions: Array<{ id: string; name: string; slug: string }>;
  measurementKeys: Set<string>;
  assignedNumbers: Set<string>;
};

export type ParsedFile = {
  kind: CrmImportKind;
  fileName: string;
  sheetName: string;
  headers: string[];
  mapping: ColumnMapping;
  parsed: Array<{
    number: number;
    cells: ExcelCell[];
    record: ParsedRow | null;
    issues: ImportIssue[];
  }>;
  truncated: boolean;
};

export function customerLabel(customer: CustomerLite): string {
  const ext = (customer.extendedProfile ?? {}) as Record<string, unknown>;
  const str = (key: string) => (typeof ext[key] === 'string' ? String(ext[key]).trim() : '');
  if (customer.entityType === 'COMPANY' || customer.entityType === 'ENTREPRENEUR') {
    return (
      str('organizationName') ||
      customer.company ||
      [customer.firstName, customer.lastName].filter(Boolean).join(' ')
    );
  }
  return [
    str('lastName') || customer.lastName,
    str('firstName') || customer.firstName,
    str('patronymic'),
  ]
    .filter(Boolean)
    .join(' ');
}

export function findCustomer(
  lookups: Lookups,
  phones: string[],
  email: string | null,
): CustomerLite | null {
  for (const phone of phones) {
    const digits = phoneDigits(phone);
    if (digits.length >= 10) {
      const found = lookups.customersByPhone.get(digits);
      if (found) return found;
    }
  }
  return email ? (lookups.customersByEmail.get(email.toLowerCase()) ?? null) : null;
}

export function resolveUser(lookups: Lookups, raw: string | null): UserLite | null | 'ambiguous' {
  if (!raw) return null;
  const key = normalizeHeader(raw);
  if (lookups.users.ambiguous.has(key)) return 'ambiguous';
  return lookups.users.byKey.get(key) ?? null;
}

export function resolveDirection(
  lookups: Lookups,
  raw: string | null,
): { id: string; name: string } | null {
  if (!raw) return null;
  const wanted = normalizeHeader(raw);
  const byName = lookups.directions.find((d) => normalizeHeader(d.name) === wanted);
  if (byName) return byName;
  // «Ремонт» / «Окна» и т.п. — по названию направления пакета → slug → направление справочника.
  const registryEntry = PACKAGE_DIRECTION_REGISTRY.find(
    (d) => normalizeHeader(d.name) === wanted || d.slug === wanted,
  );
  return registryEntry
    ? (lookups.directions.find((d) => d.slug === registryEntry.slug) ?? null)
    : null;
}
