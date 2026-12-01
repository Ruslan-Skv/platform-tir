import { normalizePartyName, sameParty } from './counterparty-name.util';

const party = (raw: string | null) => normalizePartyName(raw);

/** Один и тот же контрагент в записи банка и в оплате ДП. */
const sameCounterparty = (bank: string | null, customer: string | null) =>
  sameParty(party(bank), party(customer));

describe('normalizePartyName', () => {
  it('раскрывает длинные формы организаций в сокращения и убирает форму из названия', () => {
    expect(party('ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ "АГРОСТРОЙХОЛДИНГ"')).toEqual({
      form: 'ООО',
      core: 'АГРОСТРОЙХОЛДИНГ',
    });
    expect(party('ООО «Агростройхолдинг»')).toEqual({ form: 'ООО', core: 'АГРОСТРОЙХОЛДИНГ' });
    expect(party('Общество ограниченной ответственности "Ромашка"')).toEqual({
      form: 'ООО',
      core: 'РОМАШКА',
    });
    expect(party('Публичное акционерное общество «Сбербанк»')).toEqual({
      form: 'ПАО',
      core: 'СБЕРБАНК',
    });
    expect(party('ИНДИВИДУАЛЬНЫЙ ПРЕДПРИНИМАТЕЛЬ СКВОРЦОВ СЕРГЕЙ ПЕТРОВИЧ')).toEqual({
      form: 'ИП',
      core: 'СКВОРЦОВ СЕРГЕЙ ПЕТРОВИЧ',
    });
  });

  it('приводит регистр, ё, кавычки и латинских двойников к одному виду', () => {
    expect(party('ооо "Агростройхолдинг"')).toEqual(party('ОOО АГРОСТРОЙХОЛДИНГ'));
    expect(party('ООО «Сёнко-Групп»')).toEqual({ form: 'ООО', core: 'СЕНКО ГРУПП' });
  });

  it('физлицо остаётся без формы', () => {
    expect(party('Петров Пётр Петрович')).toEqual({ form: null, core: 'ПЕТРОВ ПЕТР ПЕТРОВИЧ' });
    expect(party(null)).toEqual({ form: null, core: '' });
  });
});

describe('sameParty', () => {
  it('организация совпадает, когда совпадает название без формы', () => {
    expect(
      sameCounterparty(
        'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ "АГРОСТРОЙХОЛДИНГ"',
        'ООО "Агростройхолдинг"',
      ),
    ).toBe(true);
    // В ДП форму иногда не пишут вовсе.
    expect(
      sameCounterparty(
        'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ "АГРОСТРОЙХОЛДИНГ"',
        'Агростройхолдинг',
      ),
    ).toBe(true);
  });

  it('разные организации не совпадают — даже с одинаковой формой или частью названия', () => {
    expect(
      sameCounterparty(
        'ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ "СТРОЙХОЛДИНГ"',
        'ООО "Агростройхолдинг"',
      ),
    ).toBe(false);
    expect(sameCounterparty('ООО "АГРОСТРОЙ"', 'ООО "АГРОСТРОЙХОЛДИНГ"')).toBe(false);
    // Организация против физлица с той же фамилией в названии.
    expect(sameCounterparty('ООО "ПЕТРОВ"', 'Петров Пётр Петрович')).toBe(false);
  });

  it('физлицо совпадает по фамилии и имени с отчеством — полностью или по инициалам', () => {
    expect(sameCounterparty('ПЕТРОВ ПЕТР ПЕТРОВИЧ', 'Петров Пётр Петрович')).toBe(true);
    expect(sameCounterparty('ПЕТРОВ ПЕТР ПЕТРОВИЧ', 'Петров П. П.')).toBe(true);
    expect(sameCounterparty('Петров П.П.', 'ИП Петров Пётр Петрович')).toBe(true);
  });

  it('физлицо не совпадает при другой фамилии, другом количестве слов или пустом названии', () => {
    expect(sameCounterparty('ПЕТРОВ ПЕТР ПЕТРОВИЧ', 'Иванов Пётр Петрович')).toBe(false);
    // Другое окончание фамилии — скорее всего другой человек (или опечатка).
    expect(sameCounterparty('ПЕТРОВ ПЕТР ПЕТРОВИЧ', 'Петрова П. П.')).toBe(false);
    expect(sameCounterparty('ПЕТРОВ ПЕТР ПЕТРОВИЧ', 'Петров Пётр')).toBe(false);
    expect(sameCounterparty('ПЕТРОВ ПЕТР ПЕТРОВИЧ', 'Петров П. И.')).toBe(false);
    expect(sameCounterparty(null, 'Петров Пётр Петрович')).toBe(false);
    expect(
      sameCounterparty('Сбербанк · эквайринг (мерчант №411000003152)', 'Петров Пётр Петрович'),
    ).toBe(false);
  });
});
