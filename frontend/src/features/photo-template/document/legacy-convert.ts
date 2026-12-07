import { normalizePhotoTemplateConfig } from '../lib/photo-template-config';
import type { PhotoTemplateConfig, TemplateZone } from '../lib/photo-template.types';
import type { LayerBackdrop, TemplateDocument, TemplateLayer } from './types';

export const LEGACY_PHOTO_LAYER_ID = 'photo';
export const LEGACY_LAYOUT_LAYER_ID = 'layout';

const BASE = {
  visible: true,
  locked: false,
  rotation: 0,
  opacity: 1,
  cornerRadius: 0,
  stroke: null,
  shadow: null,
  blend: 'normal',
} as const;

/** Прежняя зона всегда закрашивала своё место на макете: своим цветом или материалом вокруг. */
function backdropOf(cover: string | null): LayerBackdrop {
  return cover ? { type: 'color', color: cover } : { type: 'match' };
}

/**
 * Переводит прежний конфиг (PNG-макет с зонами) в документ слоёв с тем же видом кадра:
 * снимок лежит под всем макетом на весь холст, макет — слой-картинка с его заменами цветов,
 * зоны — слои с подложкой, которая чистит место на макете.
 *
 * Картинки-зоны выносятся наверх: подложка чистит ближайшую картинку под слоем,
 * а в прежнем формате ею всегда был сам макет.
 */
export function convertLegacyConfig(raw: PhotoTemplateConfig): TemplateDocument {
  const config = normalizePhotoTemplateConfig(raw) ?? raw;
  const { width, height } = config.image;
  const full = { x: 0, y: 0, width, height };
  const zones = config.zones.map(convertZone);

  return {
    version: 2,
    canvas: { width, height, background: { type: 'color', color: config.backgroundColor } },
    layers: [
      {
        ...BASE,
        ...full,
        id: LEGACY_PHOTO_LAYER_ID,
        type: 'photo',
        name: 'Фото',
        fit: config.photoWindow.fit,
      },
      {
        ...BASE,
        ...full,
        id: LEGACY_LAYOUT_LAYER_ID,
        type: 'picture',
        name: 'Макет',
        src: config.image.url,
        fit: 'cover',
        colorReplacements: config.colorReplacements,
        backdrop: { type: 'none' },
      },
      // тексты и подложки — непосредственно над макетом
      ...zones.flatMap((zone) => zone.below),
      ...zones.flatMap((zone) => zone.above),
    ],
  };
}

/** Зона распадается на слои над макетом (текст или чистящая подложка) и картинку, которая встаёт выше текстов. */
function convertZone(zone: TemplateZone): { below: TemplateLayer[]; above: TemplateLayer[] } {
  const rect = { x: zone.x, y: zone.y, width: zone.width, height: zone.height };
  const backdrop = backdropOf(zone.cover);

  if (zone.type === 'image') {
    const cover: TemplateLayer = {
      ...BASE,
      ...rect,
      id: zone.id,
      type: 'shape',
      name: zone.src ? `${zone.name} (подложка)` : zone.name,
      visible: zone.enabled,
      shape: 'rect',
      fill: { type: 'none' },
      backdrop,
    };
    const picture: TemplateLayer | null = zone.src
      ? {
          ...BASE,
          ...rect,
          id: `${zone.id}-picture`,
          type: 'picture',
          name: zone.name,
          visible: zone.enabled,
          src: zone.src,
          fit: zone.fit,
          colorReplacements: [],
          backdrop: { type: 'none' },
        }
      : null;
    return { below: [cover], above: picture ? [picture] : [] };
  }

  return {
    below: [
      {
        ...BASE,
        ...rect,
        id: zone.id,
        type: 'text',
        name: zone.name,
        visible: zone.enabled,
        text: zone.text,
        fontFamily: zone.fontFamily,
        fontSize: zone.fontSize,
        fontWeight: zone.fontWeight,
        italic: zone.italic,
        underline: false,
        letterSpacing: zone.letterSpacing,
        lineHeight: zone.lineHeight,
        multiline: zone.multiline,
        autoFit: true,
        color: zone.color,
        align: zone.align,
        vAlign: zone.vAlign,
        backdrop,
      },
    ],
    above: [],
  };
}
