import type { AdminPhotoTemplateFont } from '@/shared/api/admin-photo';

import type { TemplateFont } from '../lib/photo-template.types';
import { PRESET_FONT_FILES, type PresetFontFile } from './font-library';

/** Семейства, подключённые к сайту в globals.css: доступны и без загрузки файлов. */
export const SITE_FONT_FAMILIES: readonly string[] = ['Play', 'Oswald', 'Great Vibes'];

/** Файл встроенной библиотеки — в запись, понятную загрузчику FontFace. */
export function toPresetTemplateFont(file: PresetFontFile): TemplateFont {
  return {
    id: `preset:${file.file}`,
    family: file.family,
    weight: file.weight,
    style: file.style,
    url: file.file,
    fileName: file.file.split('/').pop() ?? file.file,
    unicodeRange: file.unicodeRange,
  };
}

/** Вся встроенная библиотека как файлы шрифтов. */
export const PRESET_TEMPLATE_FONTS: readonly TemplateFont[] =
  PRESET_FONT_FILES.map(toPresetTemplateFont);

export function toTemplateFont(font: AdminPhotoTemplateFont): TemplateFont {
  return {
    id: font.id,
    family: font.family,
    weight: font.weight,
    style: font.style,
    url: font.url,
    fileName: font.fileName,
  };
}

export interface FontMeta {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
}

const COMPOUND_WEIGHTS: ReadonlyArray<readonly [RegExp, number]> = [
  [/extra[-_.\s]?light|ultra[-_.\s]?light/i, 200],
  [/semi[-_.\s]?bold|demi[-_.\s]?bold/i, 600],
  [/extra[-_.\s]?bold|ultra[-_.\s]?bold/i, 800],
];
const COMPOUND_STYLE_RE = /(?:extra|ultra|semi|demi)[-_.\s]?(?:light|bold)/gi;
const WEIGHT_WORDS: ReadonlyArray<readonly [RegExp, number]> = [
  [/thin|hairline/i, 100],
  [/light/i, 300],
  [/regular|normal/i, 400],
  [/medium/i, 500],
  [/bold/i, 700],
  [/black|heavy/i, 900],
];
const STYLE_WORD_RE =
  /^(thin|hairline|light|regular|normal|medium|bold|black|heavy|italic|oblique|[1-9]00)$/i;

/**
 * Семейство, насыщенность и начертание — по имени файла («Montserrat-Bold», «circe-400-italic»).
 * Это догадка для формы: сотрудник проверяет её перед подключением шрифта.
 */
export function guessFontMeta(fileName: string): FontMeta {
  const base = fileName.replace(/\.[^.]+$/, '').trim();
  const style: FontMeta['style'] = /italic|oblique/i.test(base) ? 'italic' : 'normal';
  // «RobotoSlabRegular» → «Roboto Slab Regular»: иначе слово после верблюжьего регистра не отрежется
  const spaced = base.replace(/([a-z])([A-Z])/g, '$1 $2');
  // составные слова насыщенности убираем целиком, иначе в названии останется «extra»
  const plain = spaced.replace(COMPOUND_STYLE_RE, ' ');

  let weight = 400;
  const compound = COMPOUND_WEIGHTS.find(([pattern]) => pattern.test(spaced));
  const numeric = /(?:^|[^0-9])([1-9]00)(?![0-9])/.exec(plain);
  if (compound) weight = compound[1];
  else if (numeric) weight = Number(numeric[1]);
  else {
    const word = WEIGHT_WORDS.find(([pattern]) => pattern.test(plain));
    if (word) weight = word[1];
  }

  const familyWords: string[] = [];
  for (const word of plain.split(/[-_.\s]+/)) {
    if (word === '') continue;
    // название — до первого слова насыщенности или начертания
    if (STYLE_WORD_RE.test(word)) break;
    familyWords.push(word);
  }
  const family = (familyWords.length > 0 ? familyWords : [base]).join(' ').trim();
  return { family: family !== '' ? family : 'Шрифт', weight, style };
}

export interface FontWeightOption {
  weight: number;
  style: 'normal' | 'italic';
}

/** Какие начертания есть у семейства в доступных файлах — по ним строится выбор насыщенности. */
export function fontFamilyOptions(files: readonly TemplateFont[]): string[] {
  const families = new Set<string>([...SITE_FONT_FAMILIES]);
  for (const font of files) {
    if (font.family.trim() !== '') families.add(font.family);
  }
  return Array.from(families).sort((a, b) => a.localeCompare(b, 'ru'));
}

export function fontWeightOptions(
  family: string,
  files: readonly TemplateFont[]
): FontWeightOption[] {
  const options = new Map<string, FontWeightOption>();
  // у семейств с сайта браузер сам подберёт ближайшую насыщенность — даём стандартный набор
  if (SITE_FONT_FAMILIES.includes(family)) {
    for (const weight of [400, 700]) {
      options.set(`${weight}|normal`, { weight, style: 'normal' });
    }
  }
  for (const font of files) {
    if (font.family !== family) continue;
    options.set(`${font.weight}|${font.style}`, { weight: font.weight, style: font.style });
  }
  // сначала обычное начертание, потом курсив — при одной насыщенности
  return Array.from(options.values()).sort(
    (a, b) => a.weight - b.weight || (a.style === b.style ? 0 : a.style === 'normal' ? -1 : 1)
  );
}
