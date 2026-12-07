import { type FramedPhotoJob, renderFramePreview } from '@/features/photo-template/lib/frame-photo';

/** Значение для input[type=datetime-local] в локальном часовом поясе */
export function toDatetimeLocalValue(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) {
    return toDatetimeLocalValue(new Date().toISOString());
  }
  const y = d.getFullYear();
  const m = String(d.getMonth() + 1).padStart(2, '0');
  const day = String(d.getDate()).padStart(2, '0');
  const h = String(d.getHours()).padStart(2, '0');
  const min = String(d.getMinutes()).padStart(2, '0');
  return `${y}-${m}-${day}T${h}:${min}`;
}

export function fromDatetimeLocalToIso(local: string): string {
  const d = new Date(local);
  if (Number.isNaN(d.getTime())) {
    throw new Error('Некорректная дата и время на сайте');
  }
  return d.toISOString();
}

/** Высота превью кадра в сетке формы: хватает для миниатюр, весит десятки килобайт. */
export const GRID_PREVIEW_HEIGHT = 640;

/** Миниатюра кадра в сетке формы — локальная, пока новый кадр не привязан к фото в базе. */
export function makeFramePreviewUrl(job: FramedPhotoJob): string {
  return renderFramePreview(job, { maxHeight: GRID_PREVIEW_HEIGHT }).toDataURL('image/jpeg', 0.82);
}
