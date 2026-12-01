import * as XLSX from 'xlsx';

import { parseAlfaStatement } from './alfa-statement-parser';
import { parseSberStatement } from './sber-statement-parser';

/** Собирает xlsx из строк-массивов — как выгрузка банка. */
function workbook(rows: unknown[][]): Buffer {
  const sheetName = '40802810341000004571';
  const book: XLSX.WorkBook = {
    SheetNames: [sheetName],
    Sheets: { [sheetName]: XLSX.utils.aoa_to_sheet(rows) },
  };
  return XLSX.write(book, { type: 'buffer', bookType: 'xlsx' }) as Buffer;
}

/** Строка листа по номерам колонок (пустые колонки — пустые ячейки). */
function row(cells: Record<number, string | undefined>): unknown[] {
  const length = Math.max(...Object.keys(cells).map(Number)) + 1;
  return Array.from({ length }, (_, index) => cells[index] ?? null);
}

const SETTLEMENT_ACCOUNT = '30233810841000117000\n7707083893\nСЕВЕРО-ЗАПАДНЫЙ БАНК ПАО СБЕРБАНК';
const ORG_PAYER =
  '40702810832160000807\n5190013999\nОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ "АГРОСТРОЙХОЛДИНГ"';
const PERSON_PAYER = '40817810CCCCCCCCCCCCC\n123456789012\nПЕТРОВ ПЕТР ПЕТРОВИЧ';
const ORG_NAME = 'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ "АГРОСТРОЙХОЛДИНГ"';

/** Операция выписки Сбербизнеса: колонки «Дата проводки», «Счет», «Сумма по кредиту», «№ документа», «Назначение платежа». */
function sberOperation(params: {
  date: string;
  account: string;
  credit?: string;
  debit?: string;
  doc: string;
  purpose: string;
}): unknown[] {
  return row({
    1: params.date,
    4: params.account,
    ...(params.debit ? { 9: params.debit } : {}),
    ...(params.credit ? { 13: params.credit } : {}),
    14: params.doc,
    20: params.purpose,
  });
}

const SBER_HEADER = row({
  1: 'Дата проводки',
  4: 'Счет',
  9: 'Сумма по дебету',
  13: 'Сумма по кредиту',
  14: '№ документа',
  20: 'Назначение платежа',
});

describe('parseSberStatement — способ зачисления', () => {
  /** Выписка Сбербизнеса: шапка файла, строка заголовков и кредитовые операции. */
  function sberStatement(operations: unknown[][]): ReturnType<typeof parseSberStatement> {
    return parseSberStatement(
      workbook([
        ['ВЫПИСКА ОПЕРАЦИЙ ПО ЛИЦЕВОМУ СЧЕТУ'],
        [],
        SBER_HEADER,
        ...operations,
        row({ 1: 'б/с' }),
        row({ 1: 'Входящий остаток', 13: '100,000.00' }),
      ]),
    );
  }

  it('определяет способ по плательщику: эквайринг и СБП — терминал, перевод организации — по счёту', () => {
    const parsed = sberStatement([
      sberOperation({
        date: '09.11.2026',
        account:
          '30233810642000600001\n7707083893\nОтделение N 6991 ПАО Сбербанк//ПЕТРОВ ПЕТР ПЕТРОВИЧ//',
        credit: '50,180.01',
        doc: '159362',
        purpose:
          '//ПРИЛОЖЕНИЕ//Оплата заказов;по принятым платежам с 09/11/2026 по 09/11/2026;на общую сумму 50331.00,в т.ч.усл.банка 150.99,в кол-ве 1,согл.эл.реестру',
      }),
      sberOperation({
        date: '12.11.2026',
        account: SETTLEMENT_ACCOUNT,
        credit: '63,295.05',
        doc: '844667',
        purpose:
          'Зачисление средств по операциям эквайринга. Мерчант №411000003152. Комиссия 1 704.95 (в т.ч. НДС 307.45) и комиссия 0.00 (НДС не обл). Возврат покупки 0.00/0.00',
      }),
      // Назначение плательщик написал произвольно: по одним ключевым словам способ не узнать.
      sberOperation({
        date: '12.11.2026',
        account: ORG_PAYER,
        credit: '31,608.00',
        doc: '165',
        purpose: 'ОПЛАТА ПО СЧ.18,19 ОТ 11.11.2026Г. ЗА МОНТАЖНЫЕ РАБОТЫ. НДС НЕ ОБЛАГАЕТСЯ',
      }),
      sberOperation({
        date: '15.11.2026',
        account: PERSON_PAYER,
        credit: '5,000.00',
        doc: '171',
        purpose: 'Перевод денежных средств',
      }),
      // Дебетовые операции в импорт не попадают.
      sberOperation({
        date: '16.11.2026',
        account: '40802810341000004571\n511005087470\nИП СКВОРЦОВ СЕРГЕЙ ПЕТРОВИЧ',
        debit: '9,843.87',
        doc: '218',
        purpose: 'Налог на доходы физических лиц.',
      }),
    ]);

    expect(parsed.account).toBe('40802810341000004571');
    expect(
      parsed.entries.map((e) => [e.entryDate, e.entryType, e.amount, e.counterparty, e.fee]),
    ).toEqual([
      ['2026-11-09', 'TERMINAL_QR', 50180.01, 'ПЕТРОВ ПЕТР ПЕТРОВИЧ', 150.99],
      [
        '2026-11-12',
        'TERMINAL_QR',
        63295.05,
        'Сбербанк · эквайринг (мерчант №411000003152)',
        1704.95,
      ],
      ['2026-11-12', 'INVOICE_PAYMENT', 31608, ORG_NAME, 0],
      ['2026-11-15', 'INVOICE_PAYMENT', 5000, 'ПЕТРОВ ПЕТР ПЕТРОВИЧ', 0],
    ]);
  });

  it('зачисления от самого банка остаются терминалом и QR', () => {
    const parsed = sberStatement([
      sberOperation({
        date: '01.11.2026',
        account: SETTLEMENT_ACCOUNT,
        credit: '10.00',
        doc: '1',
        purpose: 'Проценты на остаток по счёту',
      }),
    ]);

    expect(parsed.entries[0].entryType).toBe('TERMINAL_QR');
  });

  it('перевод на личную карту определяется по назначению платежа', () => {
    const parsed = sberStatement([
      sberOperation({
        date: '02.11.2026',
        account: PERSON_PAYER,
        credit: '1,000.00',
        doc: '2',
        purpose: 'Перевод на личный счёт',
      }),
    ]);

    expect(parsed.entries[0].entryType).toBe('LC_TRANSFER');
  });
});

describe('parseAlfaStatement — способ зачисления', () => {
  function alfaStatement(operations: unknown[][]): ReturnType<typeof parseAlfaStatement> {
    return parseAlfaStatement(
      workbook([
        ['Выписка по счёту', '40802 810 2 000000000000'],
        ['За период', 'c 01.10.2026 по 17.10.2026'],
        [
          'Дата',
          'Номер документа',
          'Дебет',
          'Кредит',
          'Контрагент',
          '',
          '',
          '',
          '',
          '',
          'Назначение платежа',
        ],
        ...operations,
      ]),
    );
  }

  /** Операция выписки Альфа-Банка: колонки «Дата», «Номер документа», «Кредит», «Контрагент», «Назначение платежа». */
  function alfaOperation(params: {
    date: string;
    doc: string;
    credit: string;
    counterparty: string;
    purpose: string;
  }): unknown[] {
    return row({
      0: params.date,
      1: params.doc,
      3: params.credit,
      4: params.counterparty,
      10: params.purpose,
    });
  }

  it('эквайринг приходит от самого банка, оплата от организации — по счёту', () => {
    const parsed = alfaStatement([
      alfaOperation({
        date: '12.11.2026',
        doc: '6612',
        credit: '59 211,14',
        counterparty: 'АО "АЛЬФА-БАНК"',
        purpose:
          'Возм 511005087470 06.10.2025 ПСК ПОБЕДА 94153698 Р. 17102026 К.1 518,86 в т.ч. НДС 197.03',
      }),
      alfaOperation({
        date: '12.11.2026',
        doc: '165',
        credit: '31 608,00',
        counterparty: ORG_NAME,
        purpose: 'Оплата за монтажные работы. НДС не облагается',
      }),
      alfaOperation({
        date: '13.11.2026',
        doc: '172',
        credit: '5 000,00',
        counterparty: 'Петров Пётр Петрович',
        purpose: 'Перевод денежных средств',
      }),
      alfaOperation({
        date: '14.11.2026',
        doc: '173',
        credit: '7 000,00',
        counterparty: 'Петров Пётр Петрович',
        purpose: 'Оплата по счёту № 5',
      }),
      alfaOperation({
        date: '15.11.2026',
        doc: '174',
        credit: '3 000,00',
        counterparty: 'АО "АЛЬФА-БАНК"',
        purpose: 'Зачисление по счёту СБП',
      }),
    ]);

    expect(parsed.entries.map((e) => [e.entryDate, e.entryType, e.amount, e.counterparty])).toEqual(
      [
        ['2026-11-12', 'TERMINAL_QR', 59211.14, 'Альфа-Банк · эквайринг (терминал 94153698)'],
        ['2026-11-12', 'INVOICE_PAYMENT', 31608, ORG_NAME],
        // Перевод физлица без признаков счёта — как и прежде, терминал/QR.
        ['2026-11-13', 'TERMINAL_QR', 5000, 'Петров Пётр Петрович'],
        ['2026-11-14', 'INVOICE_PAYMENT', 7000, 'Петров Пётр Петрович'],
        ['2026-11-15', 'TERMINAL_QR', 3000, 'АО "АЛЬФА-БАНК"'],
      ],
    );
  });
});
