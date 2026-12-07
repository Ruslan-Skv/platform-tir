import type { TemplateFont } from './photo-template.types';

/** Уже подключённые к странице файлы шрифтов: FontFace достаточно добавить один раз. */
const loadedFontKeys = new Set<string>();

/** Имя семейства для CSS-записи шрифта: в кавычках и без символов, способных закрыть строку. */
export function cssFontFamily(family: string): string {
  return `"${family.replace(/["\\]/g, '').trim()}"`;
}

/**
 * Подключает файлы шрифтов к документу через FontFace — загруженные пользователем и из встроенной библиотеки.
 * Возвращает файлы, которые прочитать не удалось, — canvas рисует их запасным шрифтом.
 */
export async function loadTemplateFonts(fonts: readonly TemplateFont[]): Promise<TemplateFont[]> {
  if (typeof document === 'undefined' || typeof FontFace === 'undefined') return [];

  const failed: TemplateFont[] = [];
  for (const font of fonts) {
    const key = `${font.url}|${font.family}|${font.weight}|${font.style}`;
    if (loadedFontKeys.has(key)) continue;
    try {
      const response = await fetch(font.url);
      if (!response.ok) throw new Error(`HTTP ${response.status}`);
      const face = new FontFace(font.family, await response.arrayBuffer(), {
        weight: String(font.weight),
        style: font.style,
        // у файлов из встроенной библиотеки каждый файл — свой алфавит (кириллица, латиница)
        unicodeRange: font.unicodeRange,
      });
      await face.load();
      document.fonts.add(face);
      loadedFontKeys.add(key);
    } catch {
      failed.push(font);
    }
  }
  return failed;
}

/**
 * Готовит семейство, чтобы показать его название в списке выбора: подключает файлы
 * обычного начертания (а если его нет — те, что есть) и дожидается готовности.
 */
export async function loadFontPreview(
  family: string,
  files: readonly TemplateFont[]
): Promise<void> {
  const own = files.filter((font) => font.family === family);
  const normal = own.filter((font) => font.style === 'normal');
  const wanted = normal.length > 0 ? normal : own;
  await loadTemplateFonts(wanted);
  // у семейств без файлов (шрифты сайта) браузер сам возьмёт подключённые на странице
  await ensureTextFontReady(family, wanted[0]?.weight ?? 400, false);
}

/** Образец со знаками обоих алфавитов: по нему браузер подгружает нужные файлы семейства. */
const FONT_LOAD_SAMPLE = 'АбвгдежзиклмнопрстуфхцчшщъыьэюяЁё ABCabc 0123 .,';

/** Дожидается, чтобы шрифт текстового слоя был готов к отрисовке на canvas. */
export async function ensureTextFontReady(
  family: string,
  weight: number,
  italic: boolean
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await document.fonts.load(
      `${italic ? 'italic' : 'normal'} ${weight} 100px ${cssFontFamily(family)}`,
      FONT_LOAD_SAMPLE
    );
  } catch {
    // шрифт недоступен — canvas нарисует запасным
  }
}
