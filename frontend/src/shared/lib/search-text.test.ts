import { normalizeSearchText } from './search-text';

/** Кириллические двойники — через коды: в тексте теста их не отличить от латинских. */
const CYR = { р: '\u0440', Р: '\u0420', о: '\u043e', с: '\u0441', е: '\u0435' } as const;

describe('normalizeSearchText', () => {
  it('латинские двойники и кириллица — одна буква, регистр не важен', () => {
    expect(normalizeSearchText(`7751${CYR.р}-8`)).toBe(`7751${CYR.Р}-8`);
    expect(normalizeSearchText('7751p-8')).toBe(`7751${CYR.Р}-8`);
    expect(normalizeSearchText('7751P-8')).toBe(`7751${CYR.Р}-8`);
    expect(normalizeSearchText(`${CYR.о}${CYR.с}`)).toBe(normalizeSearchText('oc'));
  });

  it('схлопывает пробелы и обрабатывает пустые значения', () => {
    expect(normalizeSearchText('  Мурманск,\t Ленина\n 5-12 ')).toBe('МУРМАНСК, ЛЕНИНА 5-12');
    expect(normalizeSearchText('')).toBe('');
    expect(normalizeSearchText('   ')).toBe('');
    expect(normalizeSearchText(null)).toBe('');
    expect(normalizeSearchText(undefined)).toBe('');
  });

  it('кириллицу без двойников и знаки оставляет как есть (кроме регистра)', () => {
    expect(normalizeSearchText('Д/с №2')).toBe(`Д/С №2`);
    expect(normalizeSearchText('д')).toBe('Д');
  });
});
