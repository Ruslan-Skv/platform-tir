/**
 * Приведение названий контрагентов к одному виду — для сопоставления записи
 * банка с заказчиком оплаты ДП. Одна и та же организация записана
 * по-разному: в выписке — «ОБЩЕСТВО С ОГРАНИЧЕННОЙ ОТВЕТСТВЕННОСТЬЮ
 * "АГРОСТРОЙХОЛДИНГ"», в ДП — «ООО "Агростройхолдинг"» или просто
 * «Агростройхолдинг». Физлица: «ПИРОГОВ НИКОЛАЙ АЛЕКСАНДРОВИЧ» и «Пирогов Н. А.».
 */

export type NormalizedPartyName = {
  /** Форма организации («ООО», «ИП», …); null — физлицо или название без формы. */
  form: string | null;
  /** Название без формы и знаков: «АГРОСТРОЙХОЛДИНГ». */
  core: string;
};

/** Латинские двойники кириллицы: в банковских выгрузках буквы встречаются вперемешку («ОOО»). */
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

/** Раскрытые формы организаций → сокращения (текст к этому моменту в верхнем регистре). */
const ORG_FORM_EXPANSIONS: [RegExp, string][] = [
  [/(?<![А-Я])ОБЩЕСТВО(?:\s+С)?\s+ОГРАНИЧЕННОЙ\s+ОТВЕТСТВЕННОСТ(?:ЬЮ|И)(?![А-Я])/g, ' ООО '],
  [/(?<![А-Я])ПУБЛИЧНОЕ\s+АКЦИОНЕРНОЕ\s+ОБЩЕСТВО(?![А-Я])/g, ' ПАО '],
  [/(?<![А-Я])НЕПУБЛИЧНОЕ\s+АКЦИОНЕРНОЕ\s+ОБЩЕСТВО(?![А-Я])/g, ' НАО '],
  [/(?<![А-Я])ЗАКРЫТОЕ\s+АКЦИОНЕРНОЕ\s+ОБЩЕСТВО(?![А-Я])/g, ' ЗАО '],
  [/(?<![А-Я])ОТКРЫТОЕ\s+АКЦИОНЕРНОЕ\s+ОБЩЕСТВО(?![А-Я])/g, ' ОАО '],
  [/(?<![А-Я])АКЦИОНЕРНОЕ\s+ОБЩЕСТВО(?![А-Я])/g, ' АО '],
  [/(?<![А-Я])ИНДИВИДУАЛЬНЫЙ\s+ПРЕДПРИНИМАТЕЛЬ(?![А-Я])/g, ' ИП '],
];

const ORG_FORMS = new Set([
  'ООО',
  'ОАО',
  'ЗАО',
  'ПАО',
  'НАО',
  'АО',
  'ИП',
  'НКО',
  'ТОО',
  'ГУП',
  'МУП',
  'ФОНД',
]);

/** Служебные слова, которые банки подставляют в название плательщика. */
const NOISE_TOKENS = new Set(['ЮНЕЙМД']);

/** Верхний регистр, ё → е, латинские двойники → кириллица, только буквы и цифры. */
function canonicalText(raw: string): string {
  return raw
    .replace(/ё/gi, 'е')
    .toUpperCase()
    .replace(/[ABCEHKMOPTXY]/g, (ch) => LATIN_LOOKALIKES[ch] ?? ch)
    .replace(/[^А-Я0-9]+/g, ' ')
    .trim();
}

export function normalizePartyName(raw: string | null | undefined): NormalizedPartyName {
  let text = canonicalText(raw ?? '');
  for (const [pattern, replacement] of ORG_FORM_EXPANSIONS) {
    text = text.replace(pattern, replacement);
  }
  const tokens = text.split(' ').filter(Boolean);
  const form = tokens.find((token) => ORG_FORMS.has(token)) ?? null;
  const core = tokens
    .filter((token) => !ORG_FORMS.has(token) && !NOISE_TOKENS.has(token))
    .join(' ');
  return { form, core };
}

/** Это организация (а не физлицо) — по форме в названии. */
export function isOrganizationName(raw: string | null | undefined): boolean {
  return normalizePartyName(raw).form !== null;
}

/** Имя и отчество совпадают полностью либо по инициалу («Н» = «НИКОЛАЙ»). */
function nameTokensCompatible(a: string, b: string): boolean {
  if (a.length === 1 || b.length === 1) return a[0] === b[0];
  return a === b;
}

/** Совпадают ли фамилия, имя и отчество двух физических лиц. */
function personsMatch(a: string, b: string): boolean {
  const left = a.split(' ');
  const right = b.split(' ');
  if (left.length !== right.length || left.length < 2) return a === b;
  if (left[0] !== right[0]) return false;
  return left.slice(1).every((token, i) => nameTokensCompatible(token, right[i + 1]));
}

/**
 * Один и тот же контрагент в записи банка и в оплате ДП. Организации сравниваются
 * по названию без формы, физлица и ИП — по фамилии с именем и отчеством (или инициалами).
 */
export function sameParty(a: NormalizedPartyName, b: NormalizedPartyName): boolean {
  if (!a.core || !b.core) return false;
  if (a.form === 'ИП' || b.form === 'ИП') {
    const personOrSoleTrader = (form: string | null) => form === 'ИП' || form === null;
    return personOrSoleTrader(a.form) && personOrSoleTrader(b.form) && personsMatch(a.core, b.core);
  }
  if (a.form || b.form) return a.core === b.core;
  return personsMatch(a.core, b.core);
}
