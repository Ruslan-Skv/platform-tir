import {
  normalizeSearchText,
  searchLookalikeVariants,
  searchTextIncludes,
} from './search-text.util';

/** Кириллические двойники — через коды: в тексте теста их не отличить от латинских. */
const CYR = {
  р: '\u0440',
  Р: '\u0420',
  Т: '\u0422',
  С: '\u0421',
  о: '\u043e',
  с: '\u0441',
  н: '\u043d',
  а: '\u0430',
  в: '\u0432',
} as const;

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

describe('searchLookalikeVariants', () => {
  it('перебирает раскладку букв-двойников, первым — как введена', () => {
    expect(searchLookalikeVariants(`7751${CYR.р}-8`)).toEqual([`7751${CYR.р}-8`, '7751p-8']);
    expect(searchLookalikeVariants('7751p-8')).toEqual(['7751p-8', `7751${CYR.р}-8`]);
    expect(searchLookalikeVariants(` 3741${CYR.Р}-7 `)).toEqual([`3741${CYR.Р}-7`, '3741P-7']);
  });

  it('без двойников — единственный вариант, с несколькими — по букве на каждый', () => {
    expect(searchLookalikeVariants('7713д-5')).toEqual(['7713д-5']);
    expect(searchLookalikeVariants('')).toEqual(['']);
    expect(searchLookalikeVariants(` ${CYR.Т}${CYR.С}-108 `)).toEqual([
      `${CYR.Т}${CYR.С}-108`,
      `${CYR.Т}C-108`,
      `T${CYR.С}-108`,
      'TC-108',
    ]);
  });

  it('не перебирает слишком много двойников — только введённая строка', () => {
    // 4 двойника — 16 вариантов (лимит), 5 — уже без перебора.
    const four = `${CYR.о}${CYR.с}${CYR.н}${CYR.а}`;
    expect(searchLookalikeVariants(four)).toHaveLength(16);
    expect(searchLookalikeVariants(four)[0]).toBe(four);
    expect(searchLookalikeVariants(`${CYR.в}${four}`)).toEqual([`${CYR.в}${four}`]);
  });
});
