import { loadImageElement, loadImageFromFile } from '@/features/photo-template/lib/images';
import { photoSourceSize } from '@/features/photo-template/lib/photo-source';

import { canvasContext, canvasToBlob, createCanvas, drawReduced } from './canvas-utils';
import { fileBaseName } from './export-photo';

/** Крупнее этого снимок уменьшается: очень большие кадры браузер обрабатывает медленно, память не резиновая */
export const PHOTO_MAX_PIXELS = 36_000_000;
/** Уменьшенная копия для работы — не длиннее этой стороны */
export const PREVIEW_MAX_SIDE = 1600;
/** Логотип приводится к этой величине: на кадре он рисуется небольшим */
export const LOGO_MAX_SIDE = 1200;

/** Что браузер открывает сам; HEIC и raw остаются за кадром */
export const ACCEPTED_PHOTO_TYPES: readonly string[] = [
  'image/jpeg',
  'image/png',
  'image/webp',
  'image/gif',
  'image/bmp',
];

/** Атрибут accept для выбора файлов */
export const PHOTO_ACCEPT = ACCEPTED_PHOTO_TYPES.join(',');

export interface PhotoInput {
  file?: File;
  /** Адрес на сервере — например, оригинал фото объекта */
  url?: string;
  name: string;
}

export interface LoadedPhoto {
  /** Имя без расширения — основа имени при скачивании */
  name: string;
  /** Исходник в полном разрешении (не больше PHOTO_MAX_PIXELS пикселей) */
  source: HTMLImageElement;
  width: number;
  height: number;
  /** Уменьшенная копия для быстрой работы; её адрес показывает и миниатюру в ленте */
  preview: HTMLImageElement;
  previewUrl: string;
  /** Временные адреса, которые отпускаются вместе с фото */
  objectUrls: string[];
}

const HEIC_PATTERN = /\.(heic|heif|heifs)(\?|$)/i;

/** Понятное объяснение, почему снимок не подошёл. */
export function photoInputError(error: unknown, input: PhotoInput): string {
  const name = input.name || 'Файл';
  const file = input.file;
  if (file && (HEIC_PATTERN.test(file.name) || HEIC_PATTERN.test(file.type))) {
    return `${name}: формат HEIC браузер не открывает — сохраните фото как JPEG и загрузите снова`;
  }
  if (file && !ACCEPTED_PHOTO_TYPES.includes(file.type)) {
    return `${name}: поддерживаются JPEG, PNG, WebP и GIF`;
  }
  if (error instanceof Error && error.message) return `${name}: ${error.message}`;
  return `${name}: не удалось прочитать файл`;
}

async function imageFromCanvas(
  canvas: HTMLCanvasElement,
  type: string,
  quality: number,
  urls: string[]
): Promise<HTMLImageElement> {
  const url = URL.createObjectURL(await canvasToBlob(canvas, type, quality));
  urls.push(url);
  return loadImageElement(url);
}

function looksLikePng(name: string): boolean {
  return /\.png(\?|$)/i.test(name);
}

/** Читает снимок для редактора — файл или адрес на сервере — и готовит уменьшенную копию. */
export async function loadEditorPhoto(input: PhotoInput): Promise<LoadedPhoto> {
  const urls: string[] = [];
  try {
    let image: HTMLImageElement;
    if (input.file) {
      if (!ACCEPTED_PHOTO_TYPES.includes(input.file.type)) {
        throw new Error('поддерживаются JPEG, PNG, WebP и GIF');
      }
      const loaded = await loadImageFromFile(input.file);
      image = loaded.image;
      urls.push(loaded.objectUrl);
    } else if (input.url) {
      image = await loadImageElement(input.url);
    } else {
      throw new Error('не задан файл или адрес снимка');
    }

    let size = photoSourceSize(image);
    if (size.width <= 0 || size.height <= 0) throw new Error('не удалось прочитать изображение');
    let source = image;
    if (size.width * size.height > PHOTO_MAX_PIXELS) {
      const scale = Math.sqrt(PHOTO_MAX_PIXELS / (size.width * size.height));
      source = await imageFromCanvas(
        drawReduced(image, Math.round(size.width * scale), Math.round(size.height * scale)),
        'image/jpeg',
        0.95,
        urls
      );
      size = photoSourceSize(source);
    }

    // прозрачный PNG остаётся прозрачным, остальное храним JPEG — он в разы меньше
    const type = looksLikePng(input.name) ? 'image/png' : 'image/jpeg';
    const previewScale = Math.min(1, PREVIEW_MAX_SIDE / Math.max(size.width, size.height));
    let preview = source;
    if (previewScale < 1) {
      preview = await imageFromCanvas(
        drawReduced(
          source,
          Math.max(1, Math.round(size.width * previewScale)),
          Math.max(1, Math.round(size.height * previewScale))
        ),
        type,
        0.92,
        urls
      );
    }
    return {
      name: fileBaseName(input.name),
      source,
      width: size.width,
      height: size.height,
      preview,
      previewUrl: preview.src,
      objectUrls: urls,
    };
  } catch (error) {
    for (const url of urls) URL.revokeObjectURL(url);
    throw error;
  }
}

/** Логотип для надписи: PNG-data URL не длиннее LOGO_MAX_SIDE и пропорции картинки. */
export async function loadLogo(file: File): Promise<{ src: string; aspect: number }> {
  const { image, objectUrl } = await loadImageFromFile(file);
  try {
    const size = photoSourceSize(image);
    if (size.width <= 0 || size.height <= 0) throw new Error('не удалось прочитать изображение');
    const scale = Math.min(1, LOGO_MAX_SIDE / Math.max(size.width, size.height));
    const canvas =
      scale < 1
        ? drawReduced(
            image,
            Math.max(1, Math.round(size.width * scale)),
            Math.max(1, Math.round(size.height * scale))
          )
        : createCanvas(size.width, size.height);
    if (scale >= 1) canvasContext(canvas).drawImage(image, 0, 0);
    return { src: canvas.toDataURL('image/png'), aspect: size.width / size.height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}
