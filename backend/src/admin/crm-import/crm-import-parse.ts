import * as XLSX from 'xlsx';
import { ContractDocumentPackageKind, ContractDocumentPackageStatus } from '@prisma/client';

import {
  CRM_IMPORT_COLUMNS,
  CUSTOMER_SOURCE_OPTIONS,
  CUSTOMER_STATUS_OPTIONS,
  DEAL_STAGE_OPTIONS,
  MEASUREMENT_STATUS_OPTIONS,
  PACKAGE_KIND_OPTIONS,
  PACKAGE_STATUS_OPTIONS,
  type CrmImportColumnDef,
  type CrmImportKind,
  type EnumOption,
} from './crm-import.columns';
import type { ExcelCell } from './crm-import-excel';

/**
 * Чистый разбор файла импорта: сопоставление колонок, значения ячеек, проверки строки.
 * Ничего не знает о базе — связывание с существующими записями делает сервис.
 */

export type ImportIssue = { severity: 'error' | 'warning'; text: string };

export type ColumnMapping = {
  /** Для каждой колонки файла: ключ поля или null (колонка не используется). */
  keys: Array<string | null>;
  /** Колонки файла, которые не удалось сопоставить. */
  unmapped: string[];
  /** Обязательные поля, для которых в файле нет колонки. */
  missingRequired: string[];
};

export type ParsedCustomerRow = {
  name: string;
  entityType: 'PERSON' | 'COMPANY' | 'ENTREPRENEUR';
  firstName: string;
  lastName: string | null;
  patronymic: string | null;
  phones: string[];
  email: string | null;
  company: string | null;
  address: string | null;
  objectAddress: string | null;
  source: string | null;
  status: string | null;
  stage: string | null;
  dealValue: number | null;
  manager: string | null;
  inn: string | null;
  ogrn: string | null;
  notes: string | null;
};

export type ParsedMeasurementRow = {
  customerName: string;
  phone: string | null;
  receptionDate: string | null;
  executionDate: string | null;
  address: string | null;
  direction: string | null;
  manager: string | null;
  surveyor: string | null;
  status: string | null;
  preferredTime: string | null;
  comments: string | null;
};

export type ParsedContractRow = {
  number: string | null;
  date: string | null;
  kind: ContractDocumentPackageKind | null;
  customerName: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  amount: number | null;
  status: ContractDocumentPackageStatus | null;
  manager: string | null;
  comments: string | null;
};

export type ParsedRow =
  | { kind: 'customers'; record: ParsedCustomerRow }
  | { kind: 'measurements'; record: ParsedMeasurementRow }
  | { kind: 'contracts'; record: ParsedContractRow };

export const ORGANIZATION_NAME_PATTERN = /^(ип|ооо|оао|зао|пао|ао)(?=\s|$)/i;

/** Буквы-двойники: в русских таблицах «Е-mail» набирают с кириллической Е. */
const LOOKALIKE_LETTERS: Record<string, string> = {
  а: 'a',
  е: 'e',
  о: 'o',
  р: 'p',
  с: 'c',
  у: 'y',
  х: 'x',
  к: 'k',
};

export function normalizeHeader(raw: string): string {
  return raw
    .toLowerCase()
    .replace(/ё/g, 'е')
    .replace(/[аеорсухк]/g, (letter) => LOOKALIKE_LETTERS[letter] ?? letter)
    .replace(/[«»"]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[:;]+$/, '')
    .trim();
}

export function mapColumns(headers: string[], kind: CrmImportKind): ColumnMapping {
  const columns = CRM_IMPORT_COLUMNS[kind];
  const keys: Array<string | null> = headers.map(() => null);
  const taken = new Set<string>();
  const unmapped: string[] = [];

  // Сначала точные подписи колонок, затем синонимы: «Телефон» не должен достаться колонке «Телефоны».
  const byLabel = new Map<string, CrmImportColumnDef>();
  for (const column of columns) byLabel.set(normalizeHeader(column.label), column);
  headers.forEach((header, index) => {
    const column = byLabel.get(normalizeHeader(header));
    if (column && !taken.has(column.key)) {
      keys[index] = column.key;
      taken.add(column.key);
    }
  });
  headers.forEach((header, index) => {
    if (keys[index] != null || !header.trim()) return;
    const column = columns.find(
      (candidate) =>
        !taken.has(candidate.key) &&
        candidate.aliases.some((alias) => normalizeHeader(alias) === normalizeHeader(header)),
    );
    if (column) {
      keys[index] = column.key;
      taken.add(column.key);
    } else {
      unmapped.push(header);
    }
  });

  const missingRequired = columns
    .filter((column) => column.required && !taken.has(column.key))
    .map((column) => column.label);
  return { keys, unmapped, missingRequired };
}

/** Текст ячейки: даты — «дд.мм.гггг», числа — как есть, пусто — null. */
export function cellToText(cell: ExcelCell | undefined): string | null {
  if (cell == null) return null;
  if (cell instanceof Date) return formatIsoDate(dateToIso(cell));
  if (typeof cell === 'boolean') return cell ? 'да' : 'нет';
  if (typeof cell === 'number') {
    return Number.isInteger(cell) ? String(cell) : String(cell).replace(',', '.');
  }
  const text = String(cell).replace(/\s+/g, ' ').trim();
  return text || null;
}

export function dateToIso(date: Date): string | null {
  if (Number.isNaN(date.getTime())) return null;
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

export function formatIsoDate(iso: string | null): string | null {
  if (!iso) return null;
  const [y, m, d] = iso.split('-');
  return y && m && d ? `${d}.${m}.${y}` : iso;
}

const DATE_PATTERNS: Array<[RegExp, (m: RegExpMatchArray) => string | null]> = [
  [/^(\d{4})-(\d{1,2})-(\d{1,2})/, (m) => buildIso(m[1]!, m[2]!, m[3]!)],
  [/^(\d{1,2})\.(\d{1,2})\.(\d{4})$/, (m) => buildIso(m[3]!, m[2]!, m[1]!)],
  [/^(\d{1,2})[/-](\d{1,2})[/-](\d{4})$/, (m) => buildIso(m[3]!, m[2]!, m[1]!)],
  [/^(\d{1,2})\.(\d{1,2})\.(\d{2})$/, (m) => buildIso(`20${m[3]}`, m[2]!, m[1]!)],
];

function buildIso(year: string, month: string, day: string): string | null {
  const y = Number(year);
  const m = Number(month);
  const d = Number(day);
  if (m < 1 || m > 12 || d < 1 || d > 31) return null;
  const date = new Date(Date.UTC(y, m - 1, d));
  return Number.isNaN(date.getTime()) || date.getUTCMonth() !== m - 1
    ? null
    : date.toISOString().slice(0, 10);
}

/** Дата из ячейки → «ГГГГ-ММ-ДД»; не распознана → null. */
export function parseDateCell(cell: ExcelCell | undefined): string | null {
  if (cell == null) return null;
  if (cell instanceof Date) return dateToIso(cell);
  if (typeof cell === 'number' && Number.isFinite(cell) && cell > 0 && cell < 2958466) {
    const parts = XLSX.SSF.parse_date_code(cell);
    return parts ? buildIso(String(parts.y), String(parts.m), String(parts.d)) : null;
  }
  const text = cellToText(cell);
  if (!text) return null;
  for (const [pattern, build] of DATE_PATTERNS) {
    const match = pattern.exec(text);
    if (match) return build(match);
  }
  return null;
}

/** Сумма из ячейки: «1 000,50», «350000 руб.» → число; не распознана → null. */
export function parseMoneyCell(cell: ExcelCell | undefined): number | null {
  if (cell == null) return null;
  if (typeof cell === 'number') return Number.isFinite(cell) ? cell : null;
  const text = cellToText(cell);
  if (!text) return null;
  const normalized = text
    .replace(/\s+/g, '')
    .replace(/руб\.?/gi, '')
    .replace(/₽/g, '')
    .replace(',', '.');
  if (!normalized) return null;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : null;
}

/** Цифры номера: 8 900… и +7 900… — один номер. */
export function phoneDigits(value: string | null | undefined): string {
  const digits = (value ?? '').replace(/\D/g, '');
  return digits.length === 11 && digits.startsWith('8') ? `7${digits.slice(1)}` : digits;
}

/** Формат для хранения: +7 900 123-45-67 (11 цифр с 7), иначе — как есть. */
export function formatPhone(digits: string, original: string): string {
  if (digits.length === 11 && digits.startsWith('7')) {
    const d = digits.slice(1);
    return `+7 ${d.slice(0, 3)} ${d.slice(3, 6)}-${d.slice(6, 8)}-${d.slice(8)}`;
  }
  return original.trim();
}

const PHONE_IN_TEXT = /\+?\d[\d\s().-]{8,}\d/g;

/** Все телефоны из текста ячейки (10+ цифр), в порядке появления, без повторов. */
export function extractPhones(
  cell: ExcelCell | undefined,
): Array<{ digits: string; formatted: string }> {
  const text = cellToText(cell);
  if (!text) return [];
  const seen = new Set<string>();
  const result: Array<{ digits: string; formatted: string }> = [];
  for (const candidate of text.match(PHONE_IN_TEXT) ?? []) {
    const digits = phoneDigits(candidate);
    if (digits.length < 10 || seen.has(digits)) continue;
    seen.add(digits);
    result.push({ digits, formatted: formatPhone(digits, candidate) });
  }
  return result;
}

export function splitPersonName(fullName: string): {
  lastName: string;
  firstName: string;
  patronymic: string | null;
} {
  const parts = fullName.trim().split(/\s+/).filter(Boolean);
  if (parts.length === 0) return { lastName: '', firstName: '', patronymic: null };
  if (parts.length === 1) return { lastName: '', firstName: parts[0]!, patronymic: null };
  if (parts.length === 2) return { lastName: parts[0]!, firstName: parts[1]!, patronymic: null };
  return { lastName: parts[0]!, firstName: parts[1]!, patronymic: parts.slice(2).join(' ') };
}

/** Вид заказчика: заполнена колонка «Компания» — организация (ИП → ИП), иначе по названию. */
export function detectEntityType(
  name: string,
  company: string | null,
): 'PERSON' | 'COMPANY' | 'ENTREPRENEUR' {
  const text = (company ?? '').trim() || name.trim();
  if (!company && !ORGANIZATION_NAME_PATTERN.test(text)) return 'PERSON';
  return /^ип(?=\s|$)/i.test(text) ? 'ENTREPRENEUR' : 'COMPANY';
}

/** Значение справочника по подписи/синониму/коду; не найдено — null. */
export function resolveEnumOption<Value extends string>(
  options: Array<EnumOption<Value>>,
  raw: string | null,
): Value | null {
  if (!raw) return null;
  const wanted = normalizeHeader(raw);
  return (
    options.find(
      (option) =>
        normalizeHeader(option.label) === wanted ||
        option.value.toLowerCase() === wanted ||
        (option.aliases ?? []).some((alias) => normalizeHeader(alias) === wanted),
    )?.value ?? null
  );
}

export function enumOptionsHint(options: Array<EnumOption<string>>): string {
  return options.map((option) => option.label).join(' / ');
}

const EMAIL_PATTERN = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

export type ParsedLine = { record: ParsedRow | null; issues: ImportIssue[] };

export function parseRow(
  kind: CrmImportKind,
  cells: ExcelCell[],
  mapping: ColumnMapping,
): ParsedLine {
  const issues: ImportIssue[] = [];
  const indexByKey = new Map<string, number>();
  mapping.keys.forEach((key, index) => {
    if (key != null && !indexByKey.has(key)) indexByKey.set(key, index);
  });
  const cell = (key: string): ExcelCell | undefined => {
    const index = indexByKey.get(key);
    return index == null ? undefined : cells[index];
  };
  const text = (key: string): string | null => cellToText(cell(key));
  const date = (key: string): string | null => parseDateCell(cell(key));
  const money = (key: string): number | null => parseMoneyCell(cell(key));

  if (!cells.some((value) => value != null && String(value).trim() !== '')) {
    return { record: null, issues: [] };
  }

  if (kind === 'customers') {
    const name = text('name');
    if (!name) issues.push({ severity: 'error', text: 'Не заполнено название (ФИО)' });
    const phones = extractPhones(cell('phones'));
    const rawPhoneText = text('phones');
    if (rawPhoneText && phones.length === 0) {
      issues.push({ severity: 'error', text: `Телефон не распознан: «${rawPhoneText}»` });
    }
    const emailRaw = text('email');
    if (emailRaw && !EMAIL_PATTERN.test(emailRaw)) {
      issues.push({ severity: 'error', text: `Некорректный e-mail: «${emailRaw}»` });
    }
    const email = emailRaw && EMAIL_PATTERN.test(emailRaw) ? emailRaw.toLowerCase() : null;
    if (phones.length === 0 && !email && !rawPhoneText) {
      issues.push({
        severity: 'warning',
        text: 'Нет ни телефона, ни e-mail — карточку не с чем связать с заявками',
      });
    }
    const company = text('company');
    const sourceRaw = text('source');
    const source = resolveEnumOption(CUSTOMER_SOURCE_OPTIONS, sourceRaw);
    if (sourceRaw && !source) {
      issues.push({
        severity: 'warning',
        text: `Источник «${sourceRaw}» не распознан, допустимо: ${enumOptionsHint(CUSTOMER_SOURCE_OPTIONS)}`,
      });
    }
    const statusRaw = text('status');
    const status = resolveEnumOption(CUSTOMER_STATUS_OPTIONS, statusRaw);
    if (statusRaw && !status) {
      issues.push({
        severity: 'error',
        text: `Статус «${statusRaw}» не распознан, допустимо: ${enumOptionsHint(CUSTOMER_STATUS_OPTIONS)}`,
      });
    }
    const stageRaw = text('stage');
    const stage = resolveEnumOption(DEAL_STAGE_OPTIONS, stageRaw);
    if (stageRaw && !stage) {
      issues.push({
        severity: 'error',
        text: `Этап «${stageRaw}» не распознан, допустимо: ${enumOptionsHint(DEAL_STAGE_OPTIONS)}`,
      });
    }
    const dealValue = money('dealValue');
    if (dealValue != null && dealValue < 0) {
      issues.push({ severity: 'error', text: 'Сумма сделки не может быть отрицательной' });
    }
    const nameParts = company
      ? { lastName: '', firstName: company, patronymic: null }
      : splitPersonName(name ?? '');
    const record: ParsedCustomerRow = {
      name: name ?? '',
      entityType: detectEntityType(name ?? '', company),
      firstName: company ? company : nameParts.firstName,
      lastName: company ? null : nameParts.lastName || null,
      patronymic: nameParts.patronymic,
      phones: phones.map((p) => p.formatted),
      email,
      company,
      address: text('address'),
      objectAddress: text('objectAddress'),
      source,
      status,
      stage,
      dealValue: dealValue != null && dealValue >= 0 ? dealValue : null,
      manager: text('manager'),
      inn: text('inn'),
      ogrn: text('ogrn'),
      notes: text('notes'),
    };
    return { record: { kind, record }, issues };
  }

  if (kind === 'measurements') {
    const customerName = text('customerName');
    if (!customerName) issues.push({ severity: 'error', text: 'Не заполнен клиент' });
    const phones = extractPhones(cell('phone'));
    const rawPhoneText = text('phone');
    if (!rawPhoneText) issues.push({ severity: 'error', text: 'Не заполнен телефон' });
    else if (phones.length === 0)
      issues.push({ severity: 'error', text: `Телефон не распознан: «${rawPhoneText}»` });
    else if (phones.length > 1) {
      issues.push({
        severity: 'warning',
        text: `В ячейке несколько телефонов, взят первый: ${phones[0]!.formatted}`,
      });
    }
    const receptionDate = date('receptionDate');
    if (!receptionDate)
      issues.push({ severity: 'error', text: 'Не заполнена или не распознана дата заявки' });
    const executionDate = date('executionDate');
    if (cell('executionDate') != null && !executionDate) {
      issues.push({ severity: 'warning', text: 'Дата замера не распознана, оставлена пустой' });
    }
    const statusRaw = text('status');
    const status = resolveEnumOption(MEASUREMENT_STATUS_OPTIONS, statusRaw);
    if (statusRaw && !status) {
      issues.push({
        severity: 'error',
        text: `Статус «${statusRaw}» не распознан, допустимо: ${enumOptionsHint(MEASUREMENT_STATUS_OPTIONS)}`,
      });
    }
    const record: ParsedMeasurementRow = {
      customerName: customerName ?? '',
      phone: phones[0]?.formatted ?? null,
      receptionDate,
      executionDate,
      address: text('address'),
      direction: text('direction'),
      manager: text('manager'),
      surveyor: text('surveyor'),
      status,
      preferredTime: text('preferredTime'),
      comments: text('comments'),
    };
    return { record: { kind, record }, issues };
  }

  const customerName = text('customerName');
  if (!customerName) issues.push({ severity: 'error', text: 'Не заполнен заказчик' });
  const kindRaw = text('kind');
  const packageKind = resolveEnumOption(PACKAGE_KIND_OPTIONS, kindRaw);
  if (!packageKind) {
    issues.push({
      severity: 'error',
      text: kindRaw
        ? `Направление «${kindRaw}» не распознано, допустимо: ${enumOptionsHint(PACKAGE_KIND_OPTIONS)}`
        : 'Не заполнено направление',
    });
  }
  const amount = money('amount');
  if (amount == null)
    issues.push({ severity: 'error', text: 'Не заполнена или не распознана сумма' });
  else if (amount < 0)
    issues.push({ severity: 'error', text: 'Сумма не может быть отрицательной' });
  const contractDate = date('date');
  if (cell('date') != null && !contractDate) {
    issues.push({ severity: 'warning', text: 'Дата договора не распознана, оставлена пустой' });
  }
  const phones = extractPhones(cell('phone'));
  const rawPhoneText = text('phone');
  if (rawPhoneText && phones.length === 0) {
    issues.push({ severity: 'error', text: `Телефон не распознан: «${rawPhoneText}»` });
  }
  const emailRaw = text('email');
  if (emailRaw && !EMAIL_PATTERN.test(emailRaw)) {
    issues.push({ severity: 'error', text: `Некорректный e-mail: «${emailRaw}»` });
  }
  const email = emailRaw && EMAIL_PATTERN.test(emailRaw) ? emailRaw.toLowerCase() : null;
  if (phones.length === 0 && !email && !rawPhoneText) {
    issues.push({
      severity: 'warning',
      text: 'Нет телефона и e-mail — договор не с чем связать с карточкой клиента',
    });
  }
  const statusRaw = text('status');
  const status = resolveEnumOption(PACKAGE_STATUS_OPTIONS, statusRaw);
  if (statusRaw && !status) {
    issues.push({
      severity: 'error',
      text: `Статус «${statusRaw}» не распознан, допустимо: ${enumOptionsHint(PACKAGE_STATUS_OPTIONS)}`,
    });
  }
  const record: ParsedContractRow = {
    number: text('number'),
    date: contractDate,
    kind: packageKind,
    customerName: customerName ?? '',
    phone: phones[0]?.formatted ?? null,
    email,
    address: text('address'),
    amount: amount != null && amount >= 0 ? amount : null,
    status,
    manager: text('manager'),
    comments: text('comments'),
  };
  return { record: { kind, record }, issues };
}
