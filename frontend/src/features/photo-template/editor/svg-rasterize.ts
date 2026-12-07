import { canvasToPngBlob } from '../engine/export-png';
import { loadImageElement } from '../lib/images';

/** Сторона PNG для своей иконки: хватает и для печати, а весит такой файл немного. */
const ICON_PNG_SIDE = 1024;

/** Размер картинки из атрибутов svg: width/height, а без них — viewBox. */
function svgSize(root: SVGSVGElement): { width: number; height: number } | null {
  const length = (value: string | null): number | null => {
    const parsed = Number.parseFloat(value ?? '');
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null;
  };
  const width = length(root.getAttribute('width'));
  const height = length(root.getAttribute('height'));
  if (width && height) return { width, height };

  const box = (root.getAttribute('viewBox') ?? '')
    .trim()
    .split(/[\s,]+/)
    .map(Number);
  if (box.length === 4 && box[2] > 0 && box[3] > 0) return { width: box[2], height: box[3] };
  return null;
}

/** Читает svg как XML-документ; null — если это не svg или файл битый. */
function parseSvg(source: string): SVGSVGElement | null {
  const doc = new DOMParser().parseFromString(source, 'image/svg+xml');
  const root = doc.documentElement;
  return root.nodeName.toLowerCase() === 'svg' ? (root as unknown as SVGSVGElement) : null;
}

function pngFileName(fileName: string): string {
  const base = fileName.replace(/\.[^.]+$/, '');
  return `${base !== '' ? base : 'icon'}.png`;
}

/**
 * Превращает свою иконку (svg) в PNG прямо в браузере: сервер svg не принимает —
 * внутри бывают скрипты. Вектор рисуется в квадрат 1024×1024, поэтому остаётся чётким.
 */
export async function rasterizeSvgToPngFile(file: File): Promise<File> {
  const root = parseSvg(await file.text());
  if (!root) throw new Error('Файл не читается как SVG');
  const size = svgSize(root);
  if (!size) {
    throw new Error('Не удалось определить размер SVG: задайте у файла width и height или viewBox');
  }

  const ratio = size.width / size.height;
  const width = ratio >= 1 ? ICON_PNG_SIDE : Math.round(ICON_PNG_SIDE * ratio);
  const height = ratio >= 1 ? Math.round(ICON_PNG_SIDE / ratio) : ICON_PNG_SIDE;
  root.setAttribute('width', String(width));
  root.setAttribute('height', String(height));

  const source = new XMLSerializer().serializeToString(root);
  const image = await loadImageElement(
    `data:image/svg+xml;charset=utf-8,${encodeURIComponent(source)}`
  );

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D недоступен в этом браузере');
  g.imageSmoothingEnabled = true;
  g.imageSmoothingQuality = 'high';
  g.drawImage(image, 0, 0, width, height);

  const blob = await canvasToPngBlob(canvas);
  return new File([blob], pngFileName(file.name), { type: 'image/png' });
}
