/**
 * Генерирует нейтральные иконки сайта и карточку для соцсетей по умолчанию:
 *   public/favicon.ico (16/32/48), public/favicon.svg, public/icons/{icon-192,icon-512,apple-touch-icon}.png,
 *   public/images/og-default.jpg (1200×630).
 * Марка — светлая рамка на графитовой плитке: без бренда, чтобы новый экземпляр не выглядел чужим.
 * Компания загружает свои значки в профиле («Настройки → Компания и бренд»).
 *
 * Запуск: node scripts/generate-default-icons.js (нужен sharp из node_modules — ставится вместе с next).
 */
const path = require('path');
const sharp = require('sharp');

const publicDir = path.join(__dirname, '..', 'public');
const TILE = '#334155';

/** Марка: рамка и квадрат внутри. corner — радиус плитки (0 для apple: скругления накладывает iOS). */
function markSvg({ corner = 14 } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <rect width="64" height="64" rx="${corner}" fill="${TILE}"/>
  <rect x="14" y="14" width="36" height="36" rx="7" fill="none" stroke="#ffffff" stroke-width="4.5"/>
  <rect x="30" y="30" width="16" height="16" rx="3.5" fill="#ffffff"/>
</svg>`;
}

const mark = markSvg().replace(/^<svg[^>]*>|<\/svg>$/g, '');
const ogSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="1200" height="630" viewBox="0 0 1200 630">
  <rect width="1200" height="630" fill="#f8fafc"/>
  <g transform="translate(100 235) scale(2.5)">${mark}</g>
  <rect x="320" y="245" width="560" height="44" rx="12" fill="#cbd5e1"/>
  <rect x="320" y="317" width="420" height="30" rx="10" fill="#e2e8f0"/>
  <rect x="320" y="372" width="300" height="30" rx="10" fill="#e2e8f0"/>
</svg>`;

/** Векторная марка → PNG заданного размера: рендерим крупнее и уменьшаем, чтобы линии были ровными. */
async function renderPng(svg, size) {
  const big = await sharp(Buffer.from(svg), { density: 384 }).png().toBuffer();
  return sharp(big).resize(size, size, { fit: 'fill', kernel: 'lanczos3' }).png().toBuffer();
}

/** ICO с PNG-кадрами: формат читают Windows, все браузеры и робот Яндекса. */
function buildIco(frames) {
  const headerSize = 6 + frames.length * 16;
  const directory = Buffer.alloc(headerSize);
  directory.writeUInt16LE(0, 0);
  directory.writeUInt16LE(1, 2);
  directory.writeUInt16LE(frames.length, 4);
  let offset = headerSize;
  frames.forEach((frame, index) => {
    const entry = 6 + index * 16;
    directory.writeUInt8(frame.size, entry);
    directory.writeUInt8(frame.size, entry + 1);
    directory.writeUInt16LE(1, entry + 4);
    directory.writeUInt16LE(32, entry + 6);
    directory.writeUInt32LE(frame.data.length, entry + 8);
    directory.writeUInt32LE(offset, entry + 12);
    offset += frame.data.length;
  });
  return Buffer.concat([directory, ...frames.map((frame) => frame.data)]);
}

async function main() {
  const svg = markSvg();
  const write = (file, data) => require('fs').writeFileSync(path.join(publicDir, file), data);

  write('favicon.svg', `${svg}\n`);
  const frames = [];
  for (const size of [16, 32, 48]) frames.push({ size, data: await renderPng(svg, size) });
  write('favicon.ico', buildIco(frames));
  write('icons/icon-192.png', await renderPng(svg, 192));
  write('icons/icon-512.png', await renderPng(svg, 512));
  write('icons/apple-touch-icon.png', await renderPng(markSvg({ corner: 0 }), 180));

  await sharp(Buffer.from(ogSvg))
    .jpeg({ quality: 88, chromaSubsampling: '4:4:4' })
    .toFile(path.join(publicDir, 'images', 'og-default.jpg'));
  console.log('Готово: favicon.ico, favicon.svg, icons/*.png, images/og-default.jpg');
}

main().catch((error) => {
  console.error(error);
  process.exit(1);
});
