import {
  type AnyReadyTemplate,
  type ReadyLayeredTemplate,
  isLayeredReady,
} from '../lib/load-template';
import { type RenderFrameOptions, prepareCanvas, renderTemplateFrame } from '../lib/render';
import { paintScene } from './paint';
import { buildScene } from './scene';

export interface RenderTemplateOptions extends RenderFrameOptions {
  /** Вырезать место под фото прозрачным — так из шаблона получается PNG-макет для других программ */
  erasePhoto?: boolean;
}

/**
 * Собирает кадр шаблона любым из двух движков: прежний PNG-макет рисуется как раньше,
 * документ слоёв — движком слоёв. scale 1 — разрешение холста (итоговый файл), меньше — превью.
 */
export function renderTemplate(
  ready: AnyReadyTemplate,
  scale: number,
  options: RenderTemplateOptions = {}
): HTMLCanvasElement {
  if (!isLayeredReady(ready)) return renderTemplateFrame(ready, scale, options);
  return renderLayeredTemplate(ready, scale, options);
}

function renderLayeredTemplate(
  ready: ReadyLayeredTemplate,
  scale: number,
  options: RenderTemplateOptions
): HTMLCanvasElement {
  const { width, height } = ready.config.canvas;
  const canvas = prepareCanvas(options.target, {
    width: Math.max(1, Math.round(width * scale)),
    height: Math.max(1, Math.round(height * scale)),
  });
  const g = canvas.getContext('2d');
  if (!g) throw new Error('Canvas 2D недоступен в этом браузере');
  g.clearRect(0, 0, canvas.width, canvas.height);
  paintScene(g, buildScene(ready.config, { erasePhoto: options.erasePhoto }), {
    canvas: { width, height },
    scale,
    images: ready.images,
    baseCache: ready.baseCache,
    photo: options.photo ?? null,
    framing: options.framing ?? null,
    placeholder: options.placeholder,
  });
  return canvas;
}
