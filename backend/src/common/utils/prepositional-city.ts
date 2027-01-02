/**
 * «Мурманск» → «в Мурманске», «Москва» → «в Москве», «Санкт-Петербург» → «в Санкт-Петербурге».
 * Склоняется последнее слово по типовым окончаниям; нераспознанное окончание остаётся как есть
 * («в Сочи»). Пустой город → пустая строка. Та же логика, что во фронте (shared/lib/seo/site-texts.ts).
 */
export function prepositionalCity(city: string): string {
  const trimmed = city.trim();
  if (!trimmed) return '';

  const separatorIndex = Math.max(trimmed.lastIndexOf(' '), trimmed.lastIndexOf('-'));
  const head = separatorIndex >= 0 ? trimmed.slice(0, separatorIndex + 1) : '';
  const word = trimmed.slice(separatorIndex + 1);

  let formed: string;
  if (/ия$/u.test(word)) {
    formed = `${word.slice(0, -1)}и`;
  } else if (/(поль|ль)$/u.test(word)) {
    formed = `${word.slice(0, -1)}е`;
  } else if (/ь$/u.test(word)) {
    formed = `${word.slice(0, -1)}и`;
  } else if (/[ая]$/u.test(word)) {
    formed = `${word.slice(0, -1)}е`;
  } else if (/й$/u.test(word)) {
    formed = `${word.slice(0, -1)}е`;
  } else if (/ы$/u.test(word)) {
    formed = `${word.slice(0, -1)}ах`;
  } else if (/[бвгджзклмнпрстфхцчшщ]$/u.test(word)) {
    formed = `${word}е`;
  } else {
    formed = word;
  }

  return `в ${head}${formed}`;
}
