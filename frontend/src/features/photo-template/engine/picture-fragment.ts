import type { PictureLayer, TemplateLayer } from '../document/types';
import type { PixelRect } from '../lib/canvas-draw';
import type { TemplateRect } from '../lib/photo-template.types';
import {
  type PixelSize,
  type ZoneCoverMaterial,
  pickZoneCoverMaterial,
} from '../lib/pixel-material';
import { paintPicturePixels } from './paint';
import { type PictureBackdrop, toPicturePixels } from './picture-pixels';

/** Вся картинка слоя больше этого не разворачивается: дальше браузер может не выделить память. */
const MAX_BASE_PIXELS = 4096 * 4096;
/** Прозрачность ниже этой доли — шум экспорта, а не часть элемента: не оставляем дымки. */
const NOISE_ALPHA = 3;

export interface PictureFragment {
  /** Пиксели фрагмента — в разрешении исходной картинки слоя */
  canvas: HTMLCanvasElement;
  /** Место фрагмента на холсте: картинка встаёт в него пиксель в пиксель */
  rect: TemplateRect;
}

/** Пикселей исходной картинки на пиксель макета: без увеличения, и вся картинка — не больше лимита. */
export function pictureFragmentScale(layer: TemplateRect, image: PixelSize): number {
  const native = Math.max(image.width / layer.width, image.height / layer.height);
  const pixels = layer.width * layer.height * native * native;
  return pixels > MAX_BASE_PIXELS ? native * Math.sqrt(MAX_BASE_PIXELS / pixels) : native;
}

/** Размер всей картинки слоя в пикселях при данном масштабе. */
function baseSizeOf(layer: TemplateRect, scale: number): PixelSize {
  return {
    width: Math.max(1, Math.round(layer.width * scale)),
    height: Math.max(1, Math.round(layer.height * scale)),
  };
}

/** Фрагмент выделения в пикселях картинки слоя и его место на холсте. null — выделение мимо картинки. */
export function pictureFragmentRect(
  selection: TemplateRect,
  layer: TemplateRect,
  scale: number
): { pixels: PixelRect; rect: TemplateRect } | null {
  const pixels = toPicturePixels(selection, layer, scale, baseSizeOf(layer, scale));
  if (!pixels) return null;
  return {
    pixels,
    rect: {
      x: layer.x + pixels.x / scale,
      y: layer.y + pixels.y / scale,
      width: pixels.width / scale,
      height: pixels.height / scale,
    },
  };
}

/** Держит выделение внутри картинки слоя: сдвигает, а слишком большое — ужимает до её краёв. */
export function constrainFragmentRect(rect: TemplateRect, picture: TemplateRect): TemplateRect {
  const width = Math.min(rect.width, picture.width);
  const height = Math.min(rect.height, picture.height);
  return {
    width,
    height,
    x: Math.min(Math.max(rect.x, picture.x), picture.x + picture.width - width),
    y: Math.min(Math.max(rect.y, picture.y), picture.y + picture.height - height),
  };
}

/**
 * Куда встают слои вырезанного фрагмента: над картинкой и над всеми слоями, которые чистят её
 * своими подложками, — до следующей картинки или места под фото. Так их подложки, как и новая,
 * продолжают закрашивать именно эту картинку.
 */
export function fragmentInsertIndex(layers: readonly TemplateLayer[], pictureId: string): number {
  const picture = layers.findIndex((layer) => layer.id === pictureId);
  if (picture < 0) return layers.length;
  const next = layers.findIndex(
    (layer, index) => index > picture && (layer.type === 'picture' || layer.type === 'photo')
  );
  return next < 0 ? layers.length : next;
}

/**
 * Убирает фон фрагмента in place и возвращает его материал. Фон — материал, которого
 * в выделении больше всего. Каждый пиксель раскладывается на долю элемента и остаток фона:
 * доля становится прозрачностью, поэтому сглаженные края остаются гладкими, а поверх прежнего
 * фона фрагмент выглядит как до вырезания.
 *
 * Долю задаёт прозрачность пикселя: непрозрачный элемент на полупрозрачном фоне закрывает
 * пиксель ровно настолько, насколько фон «не дотянул» его до полной непрозрачности.
 * У непрозрачного фона прозрачность ничего не говорит — доля ищется по цвету.
 */
export function removeFragmentBackground(
  data: Uint8ClampedArray,
  size: PixelSize
): ZoneCoverMaterial {
  const background = pickZoneCoverMaterial(data, size, {
    x: 0,
    y: 0,
    width: size.width,
    height: size.height,
  });
  // фон и так прозрачный — за элементом ничего нет
  if (background.a === 0) return background;

  const backgroundPm = [background.r, background.g, background.b].map(
    (channel) => (channel * background.a) / 255
  );

  for (let i = 0; i < data.length; i += 4) {
    const alpha = data[i + 3];
    if (alpha === 0) continue;
    const pixelPm = [data[i], data[i + 1], data[i + 2]].map((channel) => (channel * alpha) / 255);

    // доля элемента в пикселе
    let share = background.a < 255 ? (alpha - background.a) / (255 - background.a) : 0;
    for (let channel = 0; channel < 3; channel += 1) {
      const excess = pixelPm[channel] - backgroundPm[channel];
      // цвета элемента не хватает на пиксель, если он темнее фона…
      if (backgroundPm[channel] > 0) share = Math.max(share, -excess / backgroundPm[channel]);
      // …или светлее: остаток цвета не влезает в долю меньше этой
      if (backgroundPm[channel] < 255) {
        share = Math.max(share, excess / (255 - backgroundPm[channel]));
      }
    }

    const opacity = Math.round(share * 255);
    if (opacity <= NOISE_ALPHA) {
      data[i + 3] = 0;
      continue;
    }
    for (let channel = 0; channel < 3; channel += 1) {
      data[i + channel] = (pixelPm[channel] - (1 - share) * backgroundPm[channel]) / share;
    }
    data[i + 3] = opacity;
  }
  return background;
}

/**
 * Вырезает из картинки слоя то, что видно в выделении на холсте, — с подложками слоёв выше
 * и заменами цветов. Картинка берётся в разрешении исходного файла.
 */
export function extractPictureFragment(
  layer: PictureLayer,
  image: HTMLImageElement,
  backdrops: readonly PictureBackdrop[],
  selection: TemplateRect,
  options: { removeBackground: boolean }
): PictureFragment | null {
  const scale = pictureFragmentScale(layer, {
    width: image.naturalWidth || image.width,
    height: image.naturalHeight || image.height,
  });
  const fragment = pictureFragmentRect(selection, layer, scale);
  if (!fragment) return null;

  const base = document.createElement('canvas');
  const baseSize = baseSizeOf(layer, scale);
  const { x, y, width, height } = fragment.pixels;
  base.width = baseSize.width;
  base.height = baseSize.height;
  const g = base.getContext('2d', { willReadFrequently: true });
  if (!g) throw new Error('Canvas 2D недоступен в этом браузере');
  paintPicturePixels(g, layer, image, baseSize, backdrops);

  const imageData = g.getImageData(x, y, width, height);
  if (options.removeBackground) {
    removeFragmentBackground(imageData.data, { width, height });
  }

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const fragmentContext = canvas.getContext('2d');
  if (!fragmentContext) throw new Error('Canvas 2D недоступен в этом браузере');
  fragmentContext.putImageData(imageData, 0, 0);

  return { canvas, rect: fragment.rect };
}
