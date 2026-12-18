/**
 * Поиск по подстроке без учёта регистра и раскладки: латинские двойники
 * кириллицы («p» ↔ «р», «c» ↔ «с», …) считаются одной буквой. Номер
 * «7751р-8» в договоре находится и при вводе «7751p-8», и наоборот.
 * Зеркало backend `common/utils/search-text.util.ts`.
 */

/** Пары «латинская буква — кириллический двойник» (в верхнем регистре). */
const LOOKALIKE_PAIRS: ReadonlyArray<readonly [latin: string, cyrillic: string]> = [
  ['A', 'А'],
  ['B', 'В'],
  ['C', 'С'],
  ['E', 'Е'],
  ['H', 'Н'],
  ['K', 'К'],
  ['M', 'М'],
  ['O', 'О'],
  ['P', 'Р'],
  ['T', 'Т'],
  ['X', 'Х'],
  ['Y', 'У'],
];

const CYRILLIC_FOR_LATIN = new Map(LOOKALIKE_PAIRS);

/** Верхний регистр, латинские двойники → кириллица, пробелы схлопнуты. */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .toUpperCase()
    .replace(/[ABCEHKMOPTXY]/g, (ch) => CYRILLIC_FOR_LATIN.get(ch) ?? ch)
    .replace(/\s+/g, ' ')
    .trim();
}
