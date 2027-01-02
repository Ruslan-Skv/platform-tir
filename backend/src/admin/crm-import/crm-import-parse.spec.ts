import * as XLSX from 'xlsx';

import {
  cellToText,
  detectEntityType,
  extractPhones,
  formatPhone,
  mapColumns,
  normalizeHeader,
  parseDateCell,
  parseMoneyCell,
  parseRow,
  phoneDigits,
  resolveEnumOption,
  splitPersonName,
} from './crm-import-parse';

describe('crm-import: сопоставление колонок', () => {
  it('канонические заголовки и синонимы, без регистра и «ё»', () => {
    const mapping = mapColumns(
      ['ФИО', 'Телефоны', 'Е-mail', 'Компания', 'Адрес объекта'],
      'customers',
    );
    expect(mapping.keys).toEqual(['name', 'phones', 'email', 'company', 'objectAddress']);
    expect(mapping.unmapped).toEqual([]);
    expect(mapping.missingRequired).toEqual([]);
  });

  it('неизвестные колонки не используются, обязательные — в missingRequired', () => {
    const mapping = mapColumns(['Телефон', 'Что-то своё'], 'measurements');
    expect(mapping.keys).toEqual(['phone', null]);
    expect(mapping.unmapped).toEqual(['Что-то своё']);
    expect(mapping.missingRequired).toEqual(['Клиент', 'Дата заявки']);
  });

  it('два кандидата на одну колонку: точная подпись приоритетнее синонима', () => {
    const mapping = mapColumns(['Телефоны', 'Телефон'], 'customers');
    // «Телефон» — подпись колонки phones; «Телефоны» — её же синоним, колонка уже занята.
    expect(mapping.keys).toEqual([null, 'phones']);
    expect(mapping.unmapped).toEqual(['Телефоны']);
  });

  it('нормализация заголовка', () => {
    // Кириллическая «Е» в «Е-mail» — та же буква, что латинская E (буквы-двойники сворачиваются).
    expect(normalizeHeader('  Е-mail: ')).toBe('e-mail');
    expect(normalizeHeader('Е-mail')).toBe(normalizeHeader('E-mail'));
    expect(normalizeHeader('Адрес  объекта')).toBe(normalizeHeader('адрес объекта'));
  });
});

describe('crm-import: значения ячеек', () => {
  it('телефоны: 8 и +7 — один номер, несколько в ячейке, мусор отбрасывается', () => {
    expect(phoneDigits('8 (900) 123-45-67')).toBe('79001234567');
    expect(formatPhone('79001234567', '89001234567')).toBe('+7 900 123-45-67');
    expect(extractPhones('+7 (900) 123-45-67, 89007654321')).toEqual([
      { digits: '79001234567', formatted: '+7 900 123-45-67' },
      { digits: '79007654321', formatted: '+7 900 765-43-21' },
    ]);
    expect(extractPhones('по договорённости')).toEqual([]);
    expect(extractPhones(79001234567)).toEqual([
      { digits: '79001234567', formatted: '+7 900 123-45-67' },
    ]);
  });

  it('даты: Date, серийный номер Excel, дд.мм.гггг, ISO; мусор — null', () => {
    expect(parseDateCell(new Date(2026, 0, 15))).toBe('2026-01-15');
    expect(parseDateCell(46037)).toBe('2026-01-15');
    expect(parseDateCell('15.01.2026')).toBe('2026-01-15');
    expect(parseDateCell('2026-01-15T10:00:00.000Z')).toBe('2026-01-15');
    expect(parseDateCell('15/01/2026')).toBe('2026-01-15');
    expect(parseDateCell('15.13.2026')).toBeNull();
    expect(parseDateCell('скоро')).toBeNull();
    expect(parseDateCell('')).toBeNull();
    expect(cellToText(new Date(2026, 0, 15))).toBe('15.01.2026');
  });

  it('суммы: пробелы, запятая, «руб.»', () => {
    expect(parseMoneyCell('1 000,50')).toBe(1000.5);
    expect(parseMoneyCell('350000 руб.')).toBe(350000);
    expect(parseMoneyCell(12500)).toBe(12500);
    expect(parseMoneyCell('договорная')).toBeNull();
  });

  it('ФИО и вид заказчика', () => {
    expect(splitPersonName('Иванов Иван Иванович')).toEqual({
      lastName: 'Иванов',
      firstName: 'Иван',
      patronymic: 'Иванович',
    });
    expect(splitPersonName('Иван')).toEqual({ lastName: '', firstName: 'Иван', patronymic: null });
    expect(detectEntityType('Иванов Иван', null)).toBe('PERSON');
    expect(detectEntityType('ООО «Ромашка»', null)).toBe('COMPANY');
    expect(detectEntityType('Иванов Иван', 'ИП Иванов')).toBe('ENTREPRENEUR');
  });

  it('значения справочника по подписи, синониму и коду', () => {
    expect(resolveEnumOption([{ value: 'REPAIR', label: 'Ремонт' }], 'ремонт')).toBe('REPAIR');
    expect(
      resolveEnumOption([{ value: 'WEBSITE', label: 'Сайт', aliases: ['интернет'] }], 'Интернет'),
    ).toBe('WEBSITE');
    expect(resolveEnumOption([{ value: 'WON', label: 'Выиграна' }], 'won')).toBe('WON');
    expect(resolveEnumOption([{ value: 'WON', label: 'Выиграна' }], 'успех')).toBeNull();
  });
});

describe('crm-import: разбор строк', () => {
  const customersMapping = mapColumns(
    [
      'Название',
      'Телефон',
      'Email',
      'Компания',
      'Адрес',
      'Адрес объекта',
      'Источник',
      'Статус',
      'Этап сделки',
      'Сумма сделки',
      'Менеджер',
      'ИНН',
      'Комментарий',
    ],
    'customers',
  );

  it('клиент: физлицо, всё заполнено', () => {
    const line = parseRow(
      'customers',
      [
        'Иванов Иван Иванович',
        '+7 (900) 123-45-67',
        'Ivan@Example.ru',
        null,
        'Мурманск, ул. Ленина, 1',
        'ул. Полярные Зори, 10',
        'Рекомендация',
        'Клиент',
        'Выиграна',
        '350 000',
        'Петров Пётр',
        null,
        'Примечание',
      ],
      customersMapping,
    );
    expect(line.issues).toEqual([]);
    expect(line.record).toMatchObject({
      kind: 'customers',
      record: {
        entityType: 'PERSON',
        lastName: 'Иванов',
        firstName: 'Иван',
        patronymic: 'Иванович',
        phones: ['+7 900 123-45-67'],
        email: 'ivan@example.ru',
        address: 'Мурманск, ул. Ленина, 1',
        objectAddress: 'ул. Полярные Зори, 10',
        source: 'REFERRAL',
        status: 'CUSTOMER',
        stage: 'WON',
        dealValue: 350000,
        manager: 'Петров Пётр',
        notes: 'Примечание',
      },
    });
  });

  it('клиент: компания по колонке «Компания», источник не распознан — предупреждение', () => {
    const line = parseRow(
      'customers',
      [
        'ООО «Ромашка»',
        '89001234567',
        null,
        'ООО «Ромашка»',
        null,
        null,
        'из ниоткуда',
        null,
        null,
        null,
        null,
        null,
        null,
      ],
      customersMapping,
    );
    expect(line.issues).toEqual([
      {
        severity: 'warning',
        text: 'Источник «из ниоткуда» не распознан, допустимо: Сайт / Телефон / Email / Рекомендация / Соцсети / Реклама / Выставка / Другое',
      },
    ]);
    expect(line.record).toMatchObject({
      record: {
        entityType: 'COMPANY',
        firstName: 'ООО «Ромашка»',
        company: 'ООО «Ромашка»',
        phones: ['+7 900 123-45-67'],
      },
    });
  });

  it('клиент: ошибки — нет названия, телефон и e-mail не распознаны, статус неизвестен', () => {
    const line = parseRow(
      'customers',
      ['', 'звоните', 'не почта', null, null, null, null, 'VIP', null, '-5', null, null, null],
      customersMapping,
    );
    const errors = line.issues.filter((i) => i.severity === 'error').map((i) => i.text);
    expect(errors).toEqual([
      'Не заполнено название (ФИО)',
      'Телефон не распознан: «звоните»',
      'Некорректный e-mail: «не почта»',
      'Статус «VIP» не распознан, допустимо: Лид / Перспектива / Клиент / Неактивен / Потерян',
      'Сумма сделки не может быть отрицательной',
    ]);
    expect(line.record).toMatchObject({
      record: { phones: [], email: null, status: null, dealValue: null },
    });
  });

  it('клиент: несколько телефонов в ячейке собираются все', () => {
    const line = parseRow(
      'customers',
      [
        'Иванов Иван',
        '89001234567, +79007654321',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
      ],
      customersMapping,
    );
    expect(line.issues).toEqual([]);
    expect(line.record).toMatchObject({
      record: { phones: ['+7 900 123-45-67', '+7 900 765-43-21'] },
    });
  });

  it('замер: несколько телефонов в ячейке — берётся первый с предупреждением', () => {
    const line = parseRow(
      'measurements',
      [
        'Иванов Иван',
        '89001234567, +79007654321',
        '15.01.2026',
        null,
        null,
        null,
        null,
        null,
        null,
        null,
        null,
      ],
      measurementsMapping,
    );
    expect(line.issues).toEqual([
      { severity: 'warning', text: 'В ячейке несколько телефонов, взят первый: +7 900 123-45-67' },
    ]);
    expect(line.record).toMatchObject({ record: { phone: '+7 900 123-45-67' } });
  });

  const measurementsMapping = mapColumns(
    [
      'Клиент',
      'Телефон',
      'Дата заявки',
      'Дата замера',
      'Адрес',
      'Направление',
      'Менеджер',
      'Замерщик',
      'Статус',
      'Желаемое время',
      'Комментарий',
    ],
    'measurements',
  );

  it('замер: даты и статус', () => {
    const line = parseRow(
      'measurements',
      [
        'Иванов Иван',
        '+7 900 123-45-67',
        '15.01.2026',
        new Date(2026, 0, 17),
        'ул. Полярные Зори, 10',
        'Ремонт',
        null,
        null,
        'Выполнен',
        'после 18:00',
        null,
      ],
      measurementsMapping,
    );
    expect(line.issues).toEqual([]);
    expect(line.record).toMatchObject({
      kind: 'measurements',
      record: {
        customerName: 'Иванов Иван',
        phone: '+7 900 123-45-67',
        receptionDate: '2026-01-15',
        executionDate: '2026-01-17',
        status: 'COMPLETED',
        preferredTime: 'после 18:00',
      },
    });
  });

  it('замер: обязательные поля и нераспознанная дата замера', () => {
    const line = parseRow(
      'measurements',
      ['', null, 'скоро', 'не дата', null, null, null, null, 'NEW', null, null],
      measurementsMapping,
    );
    const texts = line.issues.map((i) => `${i.severity}: ${i.text}`);
    expect(texts).toEqual([
      'error: Не заполнен клиент',
      'error: Не заполнен телефон',
      'error: Не заполнена или не распознана дата заявки',
      'warning: Дата замера не распознана, оставлена пустой',
    ]);
    expect(line.record).toMatchObject({ record: { status: 'NEW', executionDate: null } });
  });

  const contractsMapping = mapColumns(
    [
      'Номер договора',
      'Дата договора',
      'Направление',
      'Заказчик',
      'Телефон',
      'Email',
      'Адрес объекта',
      'Сумма',
      'Статус',
      'Менеджер',
      'Комментарий',
    ],
    'contracts',
  );

  it('договор: всё заполнено, коды направлений тоже принимаются', () => {
    const line = parseRow(
      'contracts',
      [
        'Р-2026/015',
        '20.01.2026',
        'WINDOWS',
        'Иванов Иван',
        '89001234567',
        null,
        'ул. Ленина, 1',
        '350000',
        'Подписан',
        null,
        null,
      ],
      contractsMapping,
    );
    expect(line.issues).toEqual([]);
    expect(line.record).toMatchObject({
      kind: 'contracts',
      record: {
        number: 'Р-2026/015',
        date: '2026-01-20',
        kind: 'WINDOWS',
        phone: '+7 900 123-45-67',
        amount: 350000,
        status: 'CONTRACT_CONCLUDED',
      },
    });
  });

  it('договор: без телефона и e-mail — предупреждение, без направления и суммы — ошибки', () => {
    const line = parseRow(
      'contracts',
      [null, null, null, 'Иванов Иван', null, null, null, null, null, null, null],
      contractsMapping,
    );
    const texts = line.issues.map((i) => `${i.severity}: ${i.text}`);
    expect(texts).toEqual([
      'error: Не заполнено направление',
      'error: Не заполнена или не распознана сумма',
      'warning: Нет телефона и e-mail — договор не с чем связать с карточкой клиента',
    ]);
    expect(line.record).toMatchObject({ record: { kind: null, amount: null, status: null } });
  });

  it('пустая строка не читается', () => {
    const line = parseRow('customers', [null, '', '  ', null], customersMapping);
    expect(line.record).toBeNull();
    expect(line.issues).toEqual([]);
  });
});

describe('crm-import: чтение файла', () => {
  it('первый лист, заголовки и данные, даты — объектами Date', async () => {
    const { readExcelTable } = await import('./crm-import-excel');
    const sheet = XLSX.utils.aoa_to_sheet([
      ['Клиент', 'Телефон', 'Дата заявки'],
      ['Иванов Иван', '+7 900 123-45-67', new Date(Date.UTC(2026, 0, 15))],
    ]);
    sheet['C2'] = { t: 'd', v: new Date(Date.UTC(2026, 0, 15)) };
    const workbook = XLSX.utils.book_new();
    XLSX.utils.book_append_sheet(workbook, sheet, 'Заявки');
    const buffer = XLSX.write(workbook, { type: 'buffer', bookType: 'xlsx' }) as Buffer;

    const table = readExcelTable(buffer);
    expect(table.sheetName).toBe('Заявки');
    expect(table.headers).toEqual(['Клиент', 'Телефон', 'Дата заявки']);
    expect(table.rows).toHaveLength(1);
    expect(table.rows[0]?.[0]).toBe('Иванов Иван');
    expect(parseDateCell(table.rows[0]?.[2])).toBe('2026-01-15');
  });
});
