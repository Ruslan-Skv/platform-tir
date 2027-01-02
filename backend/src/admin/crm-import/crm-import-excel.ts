import * as XLSX from 'xlsx';

/**
 * Чтение таблицы из .xlsx/.xls/.csv/.ods для импорта в CRM: первый лист, первая непустая
 * строка — заголовки, дальше — данные. Даты Excel приходят объектами Date (cellDates),
 * «датоподобные» числа тоже приводятся к дате.
 */

export type ExcelCell = string | number | boolean | Date | null;

export type ExcelTable = {
  sheetName: string;
  headers: string[];
  rows: ExcelCell[][];
};

export function readExcelTable(buffer: Buffer): ExcelTable {
  let workbook: XLSX.WorkBook;
  try {
    workbook = XLSX.read(buffer, { type: 'buffer', cellDates: true });
  } catch {
    throw new Error('Не удалось прочитать файл: ожидается .xlsx, .xls, .csv или .ods');
  }
  const sheetName = workbook.SheetNames[0];
  if (!sheetName) throw new Error('В файле нет листов');
  const sheet = workbook.Sheets[sheetName];
  if (!sheet) throw new Error('В файле нет листов');

  const matrix = XLSX.utils.sheet_to_json<ExcelCell[]>(sheet, {
    header: 1,
    raw: true,
    defval: null,
    blankrows: false,
  });
  if (matrix.length === 0) throw new Error('Лист пуст');

  const [headerRow, ...body] = matrix;
  const headers = (headerRow ?? []).map((cell, index) => cellToHeader(cell, index));
  return { sheetName, headers, rows: body };
}

/** Заголовок: текст без лишних пробелов; пустой заголовок — «Колонка N». */
function cellToHeader(cell: ExcelCell, index: number): string {
  if (cell == null) return `Колонка ${index + 1}`;
  if (cell instanceof Date) return XLSX.SSF.format('yyyy-mm-dd', cell);
  return String(cell).replace(/\s+/g, ' ').trim() || `Колонка ${index + 1}`;
}
