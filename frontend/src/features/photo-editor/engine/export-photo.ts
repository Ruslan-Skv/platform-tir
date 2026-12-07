import type { Size } from './geometry';

export type ExportFormat = 'jpeg' | 'png' | 'webp';

export interface ExportFormatInfo {
  id: ExportFormat;
  label: string;
  /** Подсказка при наведении */
  hint: string;
  mime: string;
  extension: string;
  /** У формата есть настройка качества */
  hasQuality: boolean;
}

export const EXPORT_FORMATS: readonly ExportFormatInfo[] = [
  {
    id: 'jpeg',
    label: 'JPEG',
    hint: 'Небольшой файл — для фотографий и галереи сайта',
    mime: 'image/jpeg',
    extension: 'jpg',
    hasQuality: true,
  },
  {
    id: 'png',
    label: 'PNG',
    hint: 'Без потерь, но файл в несколько раз больше JPEG',
    mime: 'image/png',
    extension: 'png',
    hasQuality: false,
  },
  {
    id: 'webp',
    label: 'WebP',
    hint: 'Меньше JPEG при том же качестве — для сайта',
    mime: 'image/webp',
    extension: 'webp',
    hasQuality: true,
  },
];

export function exportFormatInfo(id: ExportFormat): ExportFormatInfo {
  return EXPORT_FORMATS.find((format) => format.id === id) ?? EXPORT_FORMATS[0];
}

export interface ExportSizeOption {
  /** Длинная сторона в px; null — исходный размер */
  value: number | null;
  label: string;
  hint: string;
}

export const EXPORT_SIZES: readonly ExportSizeOption[] = [
  { value: null, label: 'Исходный', hint: 'Без уменьшения' },
  { value: 2560, label: '2560 px', hint: 'Для печати и больших экранов' },
  { value: 1920, label: '1920 px', hint: 'Full HD' },
  { value: 1280, label: '1280 px', hint: 'Для карточек сайта' },
  { value: 800, label: '800 px', hint: 'Для превью и рассылок' },
];

export interface ExportOptions {
  format: ExportFormat;
  /** 0.5…1 — для форматов с потерями */
  quality: number;
  /** Длинная сторона в px; null — исходный размер */
  maxSide: number | null;
  /** Добавляется к имени файла */
  suffix: string;
}

export const DEFAULT_EXPORT: ExportOptions = {
  format: 'jpeg',
  quality: 0.9,
  maxSide: null,
  suffix: '',
};

/** Размер после уменьшения по длинной стороне; меньший снимок не увеличивается. */
export function exportSize(size: Size, maxSide: number | null): Size {
  const longest = Math.max(size.width, size.height);
  const scale = maxSide && longest > maxSide ? maxSide / longest : 1;
  return {
    width: Math.max(1, Math.round(size.width * scale)),
    height: Math.max(1, Math.round(size.height * scale)),
  };
}

const FORBIDDEN = /[<>:"/\\|?*\u0000-\u001f]/g;

/** Часть имени файла без символов, запрещённых в Windows, и без точек и пробелов в конце */
function cleanNamePart(value: string): string {
  return value
    .replace(FORBIDDEN, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .replace(/[. ]+$/, '')
    .slice(0, 80)
    .trim();
}

/** Имя снимка без папки и расширения — основа имени скачиваемого файла */
export function fileBaseName(fileName: string): string {
  const base = fileName.replace(/^.*\\/, '').replace(/\.[^./\\]*$/, '');
  return cleanNamePart(base) || 'photo';
}

/** Имя файла для скачивания: имя снимка, суффикс и расширение формата */
export function exportFileName(baseName: string, format: ExportFormat, suffix = ''): string {
  const base = cleanNamePart(baseName) || 'photo';
  const extra = cleanNamePart(suffix);
  return `${base}${extra ? `-${extra}` : ''}.${exportFormatInfo(format).extension}`;
}

/**
 * Разбирает повторяющиеся имена в серии: второй файл получает « (2)», третий — « (3)».
 * Номер не занимает имя другого снимка серии, даже того, что встретится позже.
 */
export function uniqueFileNames(names: readonly string[]): string[] {
  const used = new Set<string>();
  const reserved = new Set(names.map((name) => name.toLowerCase()));
  return names.map((name) => {
    const key = name.toLowerCase();
    if (!used.has(key)) {
      used.add(key);
      return name;
    }
    const dot = name.lastIndexOf('.');
    const stem = dot > 0 ? name.slice(0, dot) : name;
    const extension = dot > 0 ? name.slice(dot) : '';
    let index = 2;
    let candidate = `${stem} (${index})${extension}`;
    while (used.has(candidate.toLowerCase()) || reserved.has(candidate.toLowerCase())) {
      index += 1;
      candidate = `${stem} (${index})${extension}`;
    }
    used.add(candidate.toLowerCase());
    return candidate;
  });
}
