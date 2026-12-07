#!/usr/bin/env node
/**
 * Встроенная библиотека шрифтов для шаблонов фото: скачивает из Google Fonts файлы начертаний
 * (лицензия OFL — свободное распространение) и лицензии, затем генерирует манифест
 * src/features/photo-template/assets/font-library.ts.
 *
 * Запуск из frontend/: node scripts/photo-template-assets/fetch-fonts.mjs
 * Повторный запуск дозагружает только недостающее.
 */
import { access, mkdir, writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT_DIR = path.join(ROOT, 'public', 'fonts', 'photo-templates');
const MANIFEST = path.join(ROOT, 'src', 'features', 'photo-template', 'assets', 'font-library.ts');
const CSS_API = 'https://fonts.googleapis.com/css2';
const LICENSE_URL = 'https://raw.githubusercontent.com/google/fonts/main/ofl';

// Браузерный User-Agent: иначе Google отдаёт TTF для старых браузеров вместо woff2 с подмножествами
const UA =
  'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
// Расширенные подмножества (cyrillic-ext, latin-ext) не нужны: лишний вес
const KEEP_SUBSETS = new Set(['cyrillic', 'latin']);

/** dir — папка семейства в репозитории google/fonts (для лицензии), совпадает с названием без пробелов. */
const FAMILIES = [
  { family: 'Montserrat', dir: 'montserrat', weights: [400, 600, 700], italics: [400] },
  { family: 'Inter', dir: 'inter', weights: [400, 600, 700], italics: [] },
  { family: 'Roboto', dir: 'roboto', weights: [400, 500, 700], italics: [400] },
  { family: 'Open Sans', dir: 'opensans', weights: [400, 600, 700], italics: [400] },
  { family: 'Raleway', dir: 'raleway', weights: [400, 600, 700], italics: [400] },
  { family: 'Rubik', dir: 'rubik', weights: [400, 600, 700], italics: [400] },
  { family: 'Manrope', dir: 'manrope', weights: [400, 600, 700], italics: [] },
  { family: 'Jost', dir: 'jost', weights: [400, 600, 700], italics: [400] },
  { family: 'Golos Text', dir: 'golostext', weights: [400, 600, 700], italics: [] },
  { family: 'PT Sans', dir: 'ptsans', weights: [400, 700], italics: [400] },
  { family: 'Exo 2', dir: 'exo2', weights: [400, 600, 700], italics: [400] },
  { family: 'Playfair Display', dir: 'playfairdisplay', weights: [400, 700], italics: [400] },
  { family: 'PT Serif', dir: 'ptserif', weights: [400, 700], italics: [400] },
  { family: 'Lora', dir: 'lora', weights: [400, 600, 700], italics: [400] },
  {
    family: 'Cormorant Garamond',
    dir: 'cormorantgaramond',
    weights: [400, 600, 700],
    italics: [400],
  },
  { family: 'Prata', dir: 'prata', weights: [400], italics: [] },
  { family: 'Bebas Neue', dir: 'bebasneue', weights: [400], italics: [] },
  { family: 'Russo One', dir: 'russoone', weights: [400], italics: [] },
  { family: 'Unbounded', dir: 'unbounded', weights: [400, 700], italics: [] },
  { family: 'Comfortaa', dir: 'comfortaa', weights: [400, 700], italics: [] },
  { family: 'Tenor Sans', dir: 'tenorsans', weights: [400], italics: [] },
  { family: 'Philosopher', dir: 'philosopher', weights: [400, 700], italics: [] },
  { family: 'Caveat', dir: 'caveat', weights: [400, 700], italics: [] },
  { family: 'Marck Script', dir: 'marckscript', weights: [400], italics: [] },
  { family: 'Lobster', dir: 'lobster', weights: [400], italics: [] },
  { family: 'Amatic SC', dir: 'amaticsc', weights: [400, 700], italics: [] },
];

const slug = (family) =>
  family
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-|-$/g, '');

async function fetchWithRetry(url, init, label, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, { ...init, signal: AbortSignal.timeout(30000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return Buffer.from(await res.arrayBuffer());
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 800 * attempt));
    }
  }
  throw new Error(`${label}: ${lastError?.message ?? lastError}`);
}

const text = (buffer) => buffer.toString('utf8');

function cssAxis({ weights, italics }) {
  // с курсивом ось задаётся парами «начертание, насыщенность», без него — только насыщенностью
  if (italics.length === 0) return `wght@${weights.join(';')}`;
  const tuples = [
    ...weights.map((weight) => [0, weight]),
    ...italics.map((weight) => [1, weight]),
  ].sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  return `ital,wght@${tuples.map((t) => t.join(',')).join(';')}`;
}

/** Разбирает CSS Google Fonts на начертания с адресами файлов и диапазонами символов. */
function parseCss(css) {
  const faces = [];
  const blockRe = /\/\*\s*([a-z-]+)\s*\*\/\s*@font-face\s*\{([^}]*)\}/g;
  let match;
  while ((match = blockRe.exec(css))) {
    const [, subset, body] = match;
    const get = (property) => {
      const found = new RegExp(`${property}:\\s*([^;]+);`).exec(body);
      return found ? found[1].trim() : '';
    };
    const url = /url\(([^)]+)\)/.exec(get('src'))?.[1] ?? '';
    const weight = Number(get('font-weight'));
    const style = get('font-style') === 'italic' ? 'italic' : 'normal';
    const unicodeRange = get('unicode-range');
    if (!url || !Number.isFinite(weight) || !unicodeRange) continue;
    faces.push({ subset, url, weight, style, unicodeRange });
  }
  return faces;
}

async function exists(file) {
  try {
    await access(file);
    return true;
  } catch {
    return false;
  }
}

async function main() {
  const manifest = [];
  const problems = [];
  let downloaded = 0;

  for (const spec of FAMILIES) {
    const familySlug = slug(spec.family);
    const familyDir = path.join(OUT_DIR, familySlug);
    const label = spec.family;
    console.log(`• ${label}`);

    try {
      const cssBuffer = await fetchWithRetry(
        `${CSS_API}?family=${encodeURIComponent(spec.family)}:${cssAxis(spec)}&display=swap`,
        { headers: { 'User-Agent': UA } },
        `${label}: css`
      );
      if (!cssBuffer) {
        problems.push(`${label}: Google Fonts не нашёл семейство`);
        continue;
      }
      const faces = parseCss(text(cssBuffer)).filter((face) => KEEP_SUBSETS.has(face.subset));
      const faceKeys = new Set(faces.map((face) => `${face.style}|${face.weight}`));
      for (const weight of spec.weights) {
        if (!faceKeys.has(`normal|${weight}`)) problems.push(`${label}: нет начертания ${weight}`);
      }
      for (const weight of spec.italics) {
        if (!faceKeys.has(`italic|${weight}`)) problems.push(`${label}: нет курсива ${weight}`);
      }
      if (faces.length === 0) {
        problems.push(`${label}: нет файлов для кириллицы и латиницы`);
        continue;
      }

      await mkdir(familyDir, { recursive: true });
      const licenseFile = path.join(familyDir, 'OFL.txt');
      if (!(await exists(licenseFile))) {
        const license = await fetchWithRetry(
          `${LICENSE_URL}/${spec.dir}/OFL.txt`,
          {},
          `${label}: лицензия`
        );
        if (!license) {
          problems.push(`${label}: не найдена лицензия OFL — семейство пропущено`);
          continue;
        }
        await writeFile(licenseFile, license);
      }

      for (const face of faces) {
        const suffix = `${face.weight}${face.style === 'italic' ? 'i' : ''}-${face.subset}.woff2`;
        const fileName = `${familySlug}-${suffix}`;
        const filePath = path.join(familyDir, fileName);
        if (!(await exists(filePath))) {
          const font = await fetchWithRetry(face.url, {}, `${label}: ${suffix}`);
          if (!font) {
            problems.push(`${label}: не скачался ${suffix}`);
            continue;
          }
          await writeFile(filePath, font);
          downloaded += 1;
        }
        manifest.push({
          family: spec.family,
          weight: face.weight,
          style: face.style,
          unicodeRange: face.unicodeRange,
          file: `/fonts/photo-templates/${familySlug}/${fileName}`,
        });
      }
    } catch (error) {
      problems.push(error.message);
    }
  }

  const order = new Map(FAMILIES.map((spec, index) => [spec.family, index]));
  manifest.sort(
    (a, b) =>
      order.get(a.family) - order.get(b.family) ||
      a.weight - b.weight ||
      a.style.localeCompare(b.style) ||
      a.file.localeCompare(b.file)
  );

  const header = `/**
 * Встроенная библиотека шрифтов — генерируется скриптом scripts/photo-template-assets/fetch-fonts.mjs
 * из Google Fonts (лицензия OFL; текст лицензии лежит рядом с файлами). Вручную не править.
 *
 * Каждый файл — одно начертание одного алфавита (кириллица или латиница), как в CSS Google Fonts;
 * файлы лежат в public/fonts/photo-templates/.
 */
export interface PresetFontFile {
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  /** Диапазон символов файла — как unicode-range в CSS */
  unicodeRange: string;
  /** Путь от корня сайта */
  file: string;
}

export const PRESET_FONT_FILES: readonly PresetFontFile[] = ${JSON.stringify(manifest, null, 2)};
`;
  await writeFile(MANIFEST, header);

  console.log(
    `\nГотово: семейств ${new Set(manifest.map((item) => item.family)).size}, файлов ${manifest.length}, скачано ${downloaded}.`
  );
  if (problems.length > 0) {
    console.log('\nЗамечания:');
    for (const problem of problems) console.log(`  — ${problem}`);
  }
}

main().catch((error) => {
  console.error('Не удалось собрать библиотеку шрифтов:', error);
  process.exit(1);
});
