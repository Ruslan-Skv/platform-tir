import {
  normalizeAnyDocument,
  templateCanvasSize,
} from '@/features/photo-template/document/dispatch';
import type { PhotoTemplateConfigRecord } from '@/shared/api/admin-photo';

export function uniqueName(base: string, taken: readonly string[]): string {
  if (!taken.includes(base)) return base;
  let index = 2;
  while (taken.includes(`${base} (${index})`)) index += 1;
  return `${base} (${index})`;
}

const KNOWN_ASPECTS: ReadonlyArray<readonly [number, string]> = [
  [3 / 4, '3:4'],
  [4 / 3, '4:3'],
  [1, '1:1'],
  [9 / 16, '9:16'],
  [16 / 9, '16:9'],
  [4 / 5, '4:5'],
  [5 / 4, '5:4'],
  [2 / 3, '2:3'],
  [3 / 2, '3:2'],
];

/** Пропорция сторон холста: «3:4», «1:1», «A4» — по знаменитым форматам, иначе десятичная. */
export function aspectLabel(width: number, height: number): string {
  if (!(width > 0 && height > 0)) return '—';
  if (width === 2480 && height === 3508) return 'A4';
  const ratio = width / height;
  const known = KNOWN_ASPECTS.find(([value]) => Math.abs(ratio - value) < 0.005);
  if (known) return known[1];
  return `${ratio.toFixed(2).replace(/\.?0+$/, '')}:1`;
}

export function canvasSizeLabel(width: number, height: number): string {
  return `${width} × ${height} · ${aspectLabel(width, height)}`;
}

/** Размер холста сохранённого шаблона; null — документ повреждён или неизвестного формата. */
export function templateSizeOf(
  document: PhotoTemplateConfigRecord
): { width: number; height: number } | null {
  const parsed = normalizeAnyDocument(document);
  return parsed ? templateCanvasSize(parsed) : null;
}

/** Документ как JSON, который принимает бэкенд: структура ведётся на фронте. */
export function toConfigRecord(document: object): PhotoTemplateConfigRecord {
  return { ...document };
}

export function editorPath(templateId: string): string {
  return `/admin/content/photo-template/${encodeURIComponent(templateId)}`;
}
