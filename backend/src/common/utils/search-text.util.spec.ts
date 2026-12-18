import { normalizeSearchText, searchTextIncludes } from './search-text.util';

describe('normalizeSearchText', () => {
  it('приводит латинских двойников к кириллице в обоих регистрах', () => {
    expect(normalizeSearchText('7751p-8')).toBe('7751Р-8');
    expect(normalizeSearchText('7751P-8')).toBe('7751Р-8');
    expect(normalizeSearchText('7751р-8')).toBe('7751Р-8');
    expect(normalizeSearchText('7751Р-8')).toBe('7751Р-8');
    expect(normalizeSearchText('ceo')).toBe('СЕО');
    expect(normalizeSearchText(' НЕО ')).toBe('НЕО');
  });

  it('схлопывает пробелы и обрабатывает пустые значения', () => {
    expect(normalizeSearchText('  Мурманск,\t Ленина\n 5-12 ')).toBe('МУРМАНСК, ЛЕНИНА 5-12');
    expect(normalizeSearchText('')).toBe('');
    expect(normalizeSearchText('   ')).toBe('');
    expect(normalizeSearchText(null)).toBe('');
    expect(normalizeSearchText(undefined)).toBe('');
  });
});

describe('searchTextIncludes', () => {
  // Живой номер договора из пакета документов — с кириллической «р».
  const contractNumber = '7751р-8';

  it('находит номер договора независимо от того, в какой раскладке его набрали', () => {
    expect(searchTextIncludes(contractNumber, '7751р-8')).toBe(true);
    expect(searchTextIncludes(contractNumber, '7751p-8')).toBe(true);
    expect(searchTextIncludes(contractNumber, '7751P-8')).toBe(true);
    expect(searchTextIncludes('7751p-8', '7751р-8')).toBe(true);
    expect(searchTextIncludes(contractNumber, ' 7751P-8 ')).toBe(true);
  });

  it('находит по части номера, ФИО и адресу без учёта регистра', () => {
    expect(searchTextIncludes(contractNumber, '7751')).toBe(true);
    expect(searchTextIncludes('Иванова Ирина Олеговна', 'иванова')).toBe(true);
    expect(searchTextIncludes('Иванова Ирина Олеговна', 'ирина  олеговна')).toBe(true);
    expect(searchTextIncludes('Мурманск, Ленина 5-12', 'ленина 5')).toBe(true);
  });

  it('не находит то, чего нет в строке', () => {
    expect(searchTextIncludes(contractNumber, '7752')).toBe(false);
    expect(searchTextIncludes(contractNumber, '7751с-8')).toBe(false);
    expect(searchTextIncludes('Иванова Ирина Олеговна', 'Петрова')).toBe(false);
    expect(searchTextIncludes(null, '7751')).toBe(false);
    expect(searchTextIncludes('', '7751')).toBe(false);
  });

  it('пустой запрос ничего не отсекает', () => {
    expect(searchTextIncludes(contractNumber, '')).toBe(true);
    expect(searchTextIncludes(null, '  ')).toBe(true);
    expect(searchTextIncludes(contractNumber, null)).toBe(true);
  });
});
