import type {
  CanvasBackground,
  PhotoLayer,
  TemplateDocument,
  TemplateLayer,
} from '../document/types';
import { type PictureBackdrop, collectPictureBackdrops } from './picture-pixels';

/** Одна операция отрисовки кадра; исполнитель применяет их к canvas по порядку. */
export type SceneOp =
  | { op: 'background'; background: CanvasBackground }
  /** Вырезать место под фото прозрачным — так из шаблона получается PNG-макет */
  | { op: 'erasePhoto'; layer: PhotoLayer }
  | { op: 'layer'; layer: TemplateLayer; backdrops: PictureBackdrop[] };

export interface SceneOptions {
  /** Вместо снимка вырезать место под фото прозрачным */
  erasePhoto?: boolean;
}

/**
 * Собирает кадр шаблона в список операций: фон, затем слои снизу вверх.
 * Невидимые слои и слои с нулевой прозрачностью пропускаются; место под фото рисуется всегда.
 */
export function buildScene(document: TemplateDocument, options: SceneOptions = {}): SceneOp[] {
  const ops: SceneOp[] = [{ op: 'background', background: document.canvas.background }];
  document.layers.forEach((layer, index) => {
    if (layer.type === 'photo') {
      ops.push(
        options.erasePhoto ? { op: 'erasePhoto', layer } : { op: 'layer', layer, backdrops: [] }
      );
      return;
    }
    if (!layer.visible || layer.opacity <= 0) return;
    ops.push({
      op: 'layer',
      layer,
      backdrops: layer.type === 'picture' ? collectPictureBackdrops(document.layers, index) : [],
    });
  });
  return ops;
}
