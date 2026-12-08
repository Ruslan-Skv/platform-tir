#!/usr/bin/env node
/**
 * Встроенный набор иконок для шаблонов фото: скачивает контурные иконки Tabler Icons (MIT),
 * превращает их в данные дорожек и генерирует src/features/photo-template/assets/icon-data.ts.
 *
 * Запуск из frontend/: node scripts/photo-template-assets/fetch-icons.mjs
 */
import { writeFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const ASSETS = path.join(ROOT, 'src', 'features', 'photo-template', 'assets');
const MANIFEST = path.join(ASSETS, 'icon-data.ts');
const LICENSE_FILE = path.join(ASSETS, 'TABLER-ICONS-LICENSE.txt');
const VERSION = '3.31.0';
const BASE_URL = `https://cdn.jsdelivr.net/npm/@tabler/icons@${VERSION}`;

/** id — имя иконки в наборе Tabler; name — подпись для поиска в диалоге. */
const ICONS = [
  // Связь
  ['phone', 'Телефон', 'Связь'],
  ['device-mobile', 'Мобильный телефон', 'Связь'],
  ['mail', 'Письмо', 'Связь'],
  ['message-circle', 'Сообщение', 'Связь'],
  // сайт — это шар с меридианами; globe у Tabler — глобус на подставке
  ['world', 'Сайт', 'Связь'],
  ['world-www', 'Сайт (www)', 'Связь'],
  ['globe', 'Глобус на подставке', 'Связь'],
  ['external-link', 'Ссылка', 'Связь'],
  ['map-pin', 'Адрес', 'Связь'],
  ['clock', 'Время', 'Связь'],
  ['send', 'Стрелка-отправка', 'Связь'],
  ['brand-telegram', 'Telegram', 'Связь'],
  ['brand-whatsapp', 'WhatsApp', 'Связь'],
  ['brand-vk', 'ВКонтакте', 'Связь'],
  ['brand-instagram', 'Instagram', 'Связь'],
  ['brand-youtube', 'YouTube', 'Связь'],
  ['brand-facebook', 'Facebook', 'Связь'],
  // Дом и ремонт
  ['home', 'Дом', 'Дом и ремонт'],
  ['home-2', 'Дом (вариант)', 'Дом и ремонт'],
  ['building', 'Здание', 'Дом и ремонт'],
  ['building-community', 'Жилой комплекс', 'Дом и ремонт'],
  ['sofa', 'Диван', 'Дом и ремонт'],
  ['armchair', 'Кресло', 'Дом и ремонт'],
  ['bed', 'Кровать', 'Дом и ремонт'],
  ['bath', 'Ванна', 'Дом и ремонт'],
  ['window', 'Окно', 'Дом и ремонт'],
  ['door', 'Дверь', 'Дом и ремонт'],
  ['wallpaper', 'Обои', 'Дом и ремонт'],
  ['stairs-up', 'Лестница', 'Дом и ремонт'],
  ['bulb', 'Лампочка', 'Дом и ремонт'],
  ['lamp', 'Светильник', 'Дом и ремонт'],
  ['ruler', 'Линейка', 'Дом и ремонт'],
  ['ruler-measure', 'Рулетка', 'Дом и ремонт'],
  ['pencil', 'Карандаш', 'Дом и ремонт'],
  ['brush', 'Кисть', 'Дом и ремонт'],
  ['paint', 'Краска', 'Дом и ремонт'],
  ['bucket', 'Ведро', 'Дом и ремонт'],
  ['color-swatch', 'Палитра', 'Дом и ремонт'],
  ['hammer', 'Молоток', 'Дом и ремонт'],
  ['tool', 'Инструмент', 'Дом и ремонт'],
  ['tools', 'Инструменты', 'Дом и ремонт'],
  // Знаки
  ['star', 'Звезда', 'Знаки'],
  ['stars', 'Звёзды', 'Знаки'],
  ['heart', 'Сердце', 'Знаки'],
  ['check', 'Галочка', 'Знаки'],
  ['circle-check', 'Галочка в круге', 'Знаки'],
  ['rosette-discount-check', 'Значок качества', 'Знаки'],
  ['award', 'Награда', 'Знаки'],
  ['badge', 'Значок', 'Знаки'],
  ['certificate', 'Сертификат', 'Знаки'],
  ['shield-check', 'Защита', 'Знаки'],
  ['thumb-up', 'Палец вверх', 'Знаки'],
  ['diamond', 'Бриллиант', 'Знаки'],
  ['crown', 'Корона', 'Знаки'],
  ['flag', 'Флаг', 'Знаки'],
  ['sparkles', 'Блеск', 'Знаки'],
  ['sun', 'Солнце', 'Знаки'],
  ['moon', 'Луна', 'Знаки'],
  ['leaf', 'Лист', 'Знаки'],
  ['feather', 'Перо', 'Знаки'],
  ['flame', 'Огонь', 'Знаки'],
  ['droplet', 'Капля', 'Знаки'],
  ['snowflake', 'Снежинка', 'Знаки'],
  ['thermometer', 'Термометр', 'Знаки'],
  ['mood-smile', 'Смайлик', 'Знаки'],
  ['user', 'Человек', 'Знаки'],
  ['users', 'Люди', 'Знаки'],
  ['calendar', 'Календарь', 'Знаки'],
  ['cash', 'Деньги', 'Знаки'],
  ['coin', 'Монета', 'Знаки'],
  ['wallet', 'Кошелёк', 'Знаки'],
  ['discount', 'Скидка', 'Знаки'],
  ['percentage', 'Проценты', 'Знаки'],
  ['gift', 'Подарок', 'Знаки'],
  ['tag', 'Ярлык', 'Знаки'],
  ['truck', 'Грузовик', 'Знаки'],
  ['package', 'Коробка', 'Знаки'],
  ['box', 'Ящик', 'Знаки'],
  ['refresh', 'Обновление', 'Знаки'],
  ['arrow-right', 'Стрелка вправо', 'Знаки'],
  ['arrow-up-right', 'Стрелка по диагонали', 'Знаки'],
  ['chevron-right', 'Шеврон', 'Знаки'],
  ['plus', 'Плюс', 'Знаки'],
  ['minus', 'Минус', 'Знаки'],
  ['x', 'Крестик', 'Знаки'],
  ['quote', 'Кавычки', 'Знаки'],
  // Фигуры
  ['circle', 'Круг', 'Фигуры'],
  ['circle-dotted', 'Пунктирный круг', 'Фигуры'],
  ['square', 'Квадрат', 'Фигуры'],
  ['square-rounded', 'Скруглённый квадрат', 'Фигуры'],
  ['rectangle', 'Прямоугольник', 'Фигуры'],
  ['triangle', 'Треугольник', 'Фигуры'],
  ['pentagon', 'Пятиугольник', 'Фигуры'],
  ['hexagon', 'Шестиугольник', 'Фигуры'],
  ['wave-sine', 'Волна', 'Фигуры'],
  ['line', 'Линия', 'Фигуры'],
  ['point', 'Точка', 'Фигуры'],
];

/** Готовые данные дорожки не могут нести ничего, кроме команд и чисел — иначе это не дорожка. */
const PATH_DATA_RE = /^[MmLlHhVvCcSsQqTtAaZz0-9eE.,\s-]+$/;

function attributes(source) {
  const attrs = {};
  const re = /([a-zA-Z-]+)="([^"]*)"/g;
  let match;
  while ((match = re.exec(source))) attrs[match[1]] = match[2];
  return attrs;
}

const nums = (value, count) => {
  const list = String(value)
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  return list.length === count && list.every(Number.isFinite) ? list : null;
};

/** Любой примитив SVG выражается дорожкой — так набору хватает одного способа отрисовки. */
function toPathData(tag, attrs) {
  if (tag === 'path') return typeof attrs.d === 'string' ? attrs.d : null;
  if (tag === 'line') {
    const v = nums(`${attrs.x1} ${attrs.y1} ${attrs.x2} ${attrs.y2}`, 4);
    return v ? `M${v[0]} ${v[1]}L${v[2]} ${v[3]}` : null;
  }
  if (tag === 'circle') {
    const v = nums(`${attrs.cx} ${attrs.cy} ${attrs.r}`, 3);
    return v ? circlePath(v[0], v[1], v[2], v[2]) : null;
  }
  if (tag === 'ellipse') {
    const v = nums(`${attrs.cx} ${attrs.cy} ${attrs.rx} ${attrs.ry}`, 4);
    return v ? circlePath(v[0], v[1], v[2], v[3]) : null;
  }
  if (tag === 'rect') {
    const v = nums(`${attrs.x ?? 0} ${attrs.y ?? 0} ${attrs.width} ${attrs.height}`, 4);
    if (!v) return null;
    const r = Math.min(Number(attrs.rx ?? attrs.ry ?? 0) || 0, v[2] / 2, v[3] / 2);
    const [x, y, w, h] = v;
    return `M${x + r} ${y}h${w - 2 * r}${r ? `a${r} ${r} 0 0 1 ${r} ${r}` : ''}v${h - 2 * r}${
      r ? `a${r} ${r} 0 0 1 -${r} ${r}` : ''
    }h${-(w - 2 * r)}${r ? `a${r} ${r} 0 0 1 -${r} -${r}` : ''}v${-(h - 2 * r)}${
      r ? `a${r} ${r} 0 0 1 ${r} -${r}` : ''
    }z`;
  }
  if (tag === 'polyline' || tag === 'polygon') {
    const list = String(attrs.points ?? '')
      .trim()
      .split(/[\s,]+/)
      .filter(Boolean)
      .map(Number);
    if (list.length < 4 || list.length % 2 !== 0 || !list.every(Number.isFinite)) return null;
    const points = [];
    for (let i = 0; i < list.length; i += 2) {
      points.push(`${i === 0 ? 'M' : 'L'}${list[i]} ${list[i + 1]}`);
    }
    return points.join('') + (tag === 'polygon' ? 'z' : '');
  }
  return null;
}

function circlePath(cx, cy, rx, ry) {
  return [
    `M${cx - rx} ${cy}`,
    `a${rx} ${ry} 0 1 0 ${2 * rx} 0`,
    `a${rx} ${ry} 0 1 0 ${-2 * rx} 0`,
  ].join('');
}

/** Достаёт из svg-файла Tabler дорожки фигур в системе 24×24. */
function parseIcon(svg) {
  const viewBox = /viewBox="([^"]+)"/.exec(svg)?.[1];
  if (viewBox !== '0 0 24 24') return null;
  if (/<(g|defs|use|image|text|style|script)\b/.test(svg)) return null;
  const inner = svg.slice(svg.indexOf('>') + 1, svg.lastIndexOf('</svg>'));
  const paths = [];
  const re = /<(path|circle|rect|line|polyline|polygon|ellipse)\b([^>]*)\/?>/g;
  let match;
  while ((match = re.exec(inner))) {
    const attrs = attributes(match[2]);
    // первая дорожка у Tabler — невидимая рамка 24×24, чтобы иконка не схлопывалась
    if (attrs.stroke === 'none' && attrs.fill === 'none') continue;
    if ('transform' in attrs) return null;
    const d = toPathData(match[1], attrs);
    if (!d || !PATH_DATA_RE.test(d)) return null;
    paths.push(d.replace(/\s+/g, ' ').trim());
  }
  return paths.length > 0 ? paths : null;
}

async function fetchText(url, attempts = 3) {
  let lastError;
  for (let attempt = 1; attempt <= attempts; attempt += 1) {
    try {
      const res = await fetch(url, { signal: AbortSignal.timeout(30000) });
      if (res.status === 404) return null;
      if (!res.ok) throw new Error(`HTTP ${res.status}`);
      return await res.text();
    } catch (error) {
      lastError = error;
      if (attempt < attempts) await new Promise((resolve) => setTimeout(resolve, 600 * attempt));
    }
  }
  throw new Error(`${url}: ${lastError?.message ?? lastError}`);
}

async function main() {
  const result = [];
  const problems = [];

  const license = await fetchText(`${BASE_URL}/LICENSE`);
  if (!license || !/MIT License/i.test(license)) {
    throw new Error('Не получена лицензия Tabler Icons (MIT)');
  }
  await writeFile(LICENSE_FILE, license);

  for (const [id, name, category] of ICONS) {
    const svg = await fetchText(`${BASE_URL}/icons/outline/${id}.svg`);
    if (svg === null) {
      problems.push(`${id}: иконки нет в Tabler Icons ${VERSION}`);
      continue;
    }
    const paths = parseIcon(svg);
    if (!paths) {
      problems.push(`${id}: не удалось разобрать svg`);
      continue;
    }
    result.push({ id, name, category, paths });
  }

  const header = `/**
 * Данные встроенных иконок — генерируется скриптом scripts/photo-template-assets/fetch-icons.mjs
 * из Tabler Icons ${VERSION} (лицензия MIT, текст: TABLER-ICONS-LICENSE.txt). Вручную не править.
 */
export interface IconDef {
  id: string;
  /** Название по-русски — для поиска в диалоге */
  name: string;
  category: string;
  /** Дорожки svg-path в системе координат 24×24 */
  paths: string[];
}

export const ICON_DATA: readonly IconDef[] = ${JSON.stringify(result, null, 2)};
`;
  await writeFile(MANIFEST, header);

  console.log(`Готово: иконок ${result.length} из ${ICONS.length}.`);
  if (problems.length > 0) {
    console.log('Замечания:');
    for (const problem of problems) console.log(`  — ${problem}`);
  }
}

main().catch((error) => {
  console.error('Не удалось собрать набор иконок:', error);
  process.exit(1);
});
