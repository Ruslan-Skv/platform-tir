import type { TemplateFont } from './photo-template.types';

/** Уже подключённые к странице файлы шрифтов: FontFace достаточно добавить один раз. */
const loadedFontKeys = new Set<string>();

/** Имя семейства для CSS-записи шрифта: в кавычках и без символов, способных закрыть строку. */
export function cssFontFamily(family: string): string {
  return `"${family.replace(/["\\]/g, '').trim()}"`;
}

/**
 * Подключает загруженные файлы шрифтов к документу через FontFace.
 * Возвращает файлы, которые прочитать не удалось, — canvas рисует их запасным шрифтом.
 */
export async function loadTemplateFonts(fonts: TemplateFont[]): Promise<TemplateFont[]> {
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

/** Дожидается, чтобы шрифт текстовой зоны был готов к отрисовке на canvas. */
export async function ensureTextFontReady(
  family: string,
  weight: number,
  italic: boolean
): Promise<void> {
  if (typeof document === 'undefined' || !('fonts' in document)) return;
  try {
    await document.fonts.load(
      `${italic ? 'italic' : 'normal'} ${weight} 100px ${cssFontFamily(family)}`
    );
  } catch {
    // шрифт недоступен — canvas нарисует запасным
  }
}
