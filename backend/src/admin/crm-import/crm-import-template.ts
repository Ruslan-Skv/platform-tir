import * as XLSX from 'xlsx';

import {
  CRM_IMPORT_COLUMNS,
  CRM_IMPORT_EXAMPLE_ROWS,
  CRM_IMPORT_KIND_LABELS,
  CUSTOMER_SOURCE_OPTIONS,
  CUSTOMER_STATUS_OPTIONS,
  DEAL_STAGE_OPTIONS,
  MEASUREMENT_STATUS_OPTIONS,
  PACKAGE_KIND_OPTIONS,
  PACKAGE_STATUS_OPTIONS,
  type CrmImportKind,
} from './crm-import.columns';
import { enumOptionsHint } from './crm-import-parse';

type ImportDirectories = {
  managers: Array<{ name: string; email: string }>;
  directions: Array<{ name: string }>;
};

/** Шаблон xlsx: колонки, пример строки и лист «Справочники» с допустимыми значениями. */
export function buildCrmImportTemplate(
  kind: CrmImportKind,
  meta: { directories: ImportDirectories },
): Buffer {
  const columns = CRM_IMPORT_COLUMNS[kind];
  const example = CRM_IMPORT_EXAMPLE_ROWS[kind];
  const sheet = XLSX.utils.aoa_to_sheet([
    columns.map((column) => column.label),
    columns.map((column) => example[column.key] ?? ''),
  ]);
  sheet['!cols'] = columns.map((column) => ({ wch: Math.max(column.label.length + 4, 16) }));

  const dictionary: Array<[string, string]> = [];
  if (kind === 'customers') {
    dictionary.push(['Источник', enumOptionsHint(CUSTOMER_SOURCE_OPTIONS)]);
    dictionary.push(['Статус', enumOptionsHint(CUSTOMER_STATUS_OPTIONS)]);
    dictionary.push(['Этап сделки', enumOptionsHint(DEAL_STAGE_OPTIONS)]);
  }
  if (kind === 'measurements') {
    dictionary.push(['Направление', meta.directories.directions.map((d) => d.name).join(' / ')]);
    dictionary.push(['Статус', enumOptionsHint(MEASUREMENT_STATUS_OPTIONS)]);
  }
  if (kind === 'contracts') {
    dictionary.push(['Направление', enumOptionsHint(PACKAGE_KIND_OPTIONS)]);
    dictionary.push(['Статус', enumOptionsHint(PACKAGE_STATUS_OPTIONS)]);
  }
  dictionary.push([
    'Менеджер / Замерщик',
    meta.directories.managers.map((m) => m.name || m.email).join(' / '),
  ]);
  const dictionaries = XLSX.utils.aoa_to_sheet([
    ['Поле', 'Допустимые значения (можно кодом, напр. REPAIR)'],
    ...dictionary,
  ]);
  dictionaries['!cols'] = [{ wch: 24 }, { wch: 120 }];

  const workbook = XLSX.utils.book_new();
  XLSX.utils.book_append_sheet(workbook, sheet, CRM_IMPORT_KIND_LABELS[kind]);
  XLSX.utils.book_append_sheet(workbook, dictionaries, 'Справочники');
  return XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}
