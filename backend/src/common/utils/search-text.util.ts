/**
 * Поиск по подстроке без учёта регистра и раскладки: латинские двойники
 * кириллицы («p» ↔ «р», «c» ↔ «с», …) считаются одной буквой. Номер
 * «7751р-8» в договоре находится и при вводе «7751p-8», и наоборот.
 */

/** Латинские двойники кириллицы (в верхнем регистре). */
const LATIN_LOOKALIKES: Record<string, string> = {
  A: 'А',
  B: 'В',
  C: 'С',
  E: 'Е',
  H: 'Н',
  K: 'К',
  M: 'М',
  O: 'О',
  P: 'Р',
  T: 'Т',
  X: 'Х',
  Y: 'У',
};

/** Верхний регистр, латинские двойники → кириллица, пробелы схлопнуты. */
export function normalizeSearchText(value: string | null | undefined): string {
  if (!value) return '';
  return value
    .toUpperCase()
    .replace(/[ABCEHKMOPTXY]/g, (ch) => LATIN_LOOKALIKES[ch] ?? ch)
    .replace(/\s+/g, ' ')
    .trim();
}

/** Содержит ли `haystack` подстроку `needle` без учёта регистра и раскладки. */
export function searchTextIncludes(
  haystack: string | null | undefined,
  needle: string | null | undefined,
): boolean {
  const normalizedNeedle = normalizeSearchText(needle);
  if (!normalizedNeedle) return true;
  return normalizeSearchText(haystack).includes(normalizedNeedle);
}
