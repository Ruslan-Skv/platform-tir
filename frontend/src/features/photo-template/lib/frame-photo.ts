import type { PhotoFraming } from '@/shared/api/photo';

import type { ReadyPhotoTemplate } from './load-template';
import { canvasToUploadJpeg, renderTemplateFrame, templateCanvasSize } from './render';

export interface FramedPhotoJob {
  template: ReadyPhotoTemplate;
  /** Снимок; naturalWidth/Height браузер уже привёл к нужной ориентации по EXIF */
  photo: HTMLImageElement;
  framing: PhotoFraming;
}

/** Высота превью по умолчанию: четверть макета (1008 px для 3024×4032) — хватает и списку, и диалогу. */
export const FRAME_PREVIEW_MAX_HEIGHT = 1008;

export function framePreviewScale(
  template: ReadyPhotoTemplate,
  maxHeight = FRAME_PREVIEW_MAX_HEIGHT
): number {
  return Math.min(1, maxHeight / template.config.image.height);
}

export interface RenderFramePreviewOptions {
  maxHeight?: number;
  /** Готовый canvas — чтобы не создавать новый на каждое движение мыши */
  target?: HTMLCanvasElement;
}

/** Уменьшенная копия кадра для списка и диалога подгонки. */
export function renderFramePreview(
  job: FramedPhotoJob,
  options: RenderFramePreviewOptions = {}
): HTMLCanvasElement {
  return renderTemplateFrame(job.template, framePreviewScale(job.template, options.maxHeight), {
    photo: job.photo,
    framing: job.framing,
    target: options.target,
  });
}

/** Кадр в разрешении макета — то, что уйдёт на сервер. */
export function renderFrameFull(job: FramedPhotoJob): HTMLCanvasElement {
  return renderTemplateFrame(job.template, 1, { photo: job.photo, framing: job.framing });
}

/** Итоговый JPEG; при необходимости дожимается под лимит загрузки. */
export function renderFrameUploadJpeg(job: FramedPhotoJob): Promise<Blob> {
  return canvasToUploadJpeg(renderFrameFull(job));
}

export function frameOutputSize(job: FramedPhotoJob): { width: number; height: number } {
  return templateCanvasSize(job.template.config, 1);
}
