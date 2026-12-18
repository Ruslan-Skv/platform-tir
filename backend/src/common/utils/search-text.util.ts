/**
 * Поиск по подстроке без учёта регистра и раскладки: латинские двойники
 * кириллицы («p» ↔ «р», «c» ↔ «с», …) считаются одной буквой. Номер
 * «7751р-8» в договоре находится и при вводе «7751p-8», и наоборот.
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

/** Содержит ли `haystack` подстроку `needle` без учёта регистра и раскладки. */
export function searchTextIncludes(
  haystack: string | null | undefined,
  needle: string | null | undefined,
): boolean {
  const normalizedNeedle = normalizeSearchText(needle);
  if (!normalizedNeedle) return true;
  return normalizeSearchText(haystack).includes(normalizedNeedle);
}

/** Лимит перебора раскладок для поиска в БД; сверх него ищется только введённая строка. */
const MAX_LOOKALIKE_VARIANTS = 16;

/**
 * Варианты строки поиска, отличающиеся только алфавитом букв-двойников
 * («7751р-8» → «7751р-8» и «7751p-8»), первым — как введена. Для поиска
 * в БД (ILIKE / contains insensitive), где нормализовать колонку нельзя.
 * Двойников слишком много для перебора — только введённая строка.
 */
export function searchLookalikeVariants(search: string): string[] {
  const trimmed = search.trim();
  /** На каждую позицию — варианты буквы: один либо «кириллица / латиница». */
  const options: Array<[string] | [string, string]> = [];
  let variantCount = 1;
  for (const ch of trimmed) {
    const upper = ch.toUpperCase();
    const pair =
      upper.length === 1
        ? LOOKALIKE_PAIRS.find(([latin, cyrillic]) => latin === upper || cyrillic === upper)
        : undefined;
    if (!pair) {
      options.push([ch]);
      continue;
    }
    if (variantCount * 2 > MAX_LOOKALIKE_VARIANTS) return [trimmed];
    variantCount *= 2;
    const lowerCase = ch === ch.toLowerCase();
    const toCase = (letter: string) => (lowerCase ? letter.toLowerCase() : letter);
    // Как введена — первым: кириллица, если набрана кириллица, и наоборот.
    options.push(
      upper === pair[0] ? [toCase(pair[0]), toCase(pair[1])] : [toCase(pair[1]), toCase(pair[0])],
    );
  }
  let variants = [''];
  for (const letters of options) {
    variants = variants.flatMap((prefix) => letters.map((letter) => prefix + letter));
  }
  return variants;
}
