import { createTemplateId } from '@/features/photo-template/lib/photo-template-config';

import type {
  BlurStroke,
  CropFormatId,
  LogoOverlay,
  PhotoEdit,
  PhotoRotation,
  PhotoTone,
  RelativeRect,
  TextOverlay,
} from './photo-edit.types';

export const STRAIGHTEN_LIMIT = 15;

/** Насыщенность, при которой снимок становится чёрно-белым */
export const MONO_SATURATION = -100;

export const DEFAULT_TONE: PhotoTone = {
  auto: false,
  exposure: 0,
  contrast: 0,
  saturation: 0,
  warmth: 0,
  shadows: 0,
  highlights: 0,
};

export const FULL_RECT: RelativeRect = { x: 0, y: 0, width: 1, height: 1 };

/** Снимок без правок */
export const DEFAULT_PHOTO_EDIT: PhotoEdit = {
  rotation: 0,
  flipX: false,
  flipY: false,
  straighten: 0,
  crop: null,
  tone: DEFAULT_TONE,
  sharpen: 0,
  vignette: 0,
  overlays: [],
  blurs: [],
};

/** Межстрочный интервал надписи — доли размера шрифта */
export const TEXT_LINE_HEIGHT = 1.3;

/** Запас от края кадра при выравнивании надписи — доля стороны */
export const OVERLAY_MARGIN = 0.03;

/** Шрифт новой надписи — из встроенной библиотеки */
export const DEFAULT_TEXT_FAMILY = 'Montserrat';

/** Толщина кисти по умолчанию и диапазон — доли ширины снимка */
export const DEFAULT_BLUR_SIZE = 0.06;
export const BLUR_MIN_SIZE = 0.01;
export const BLUR_MAX_SIZE = 0.25;

export interface CropFormat {
  id: CropFormatId;
  label: string;
  /** Подсказка для списка форматов */
  hint: string;
  /** Фиксированные пропорции (ширина / высота); у свободного, исходного и формата шаблона — null */
  aspect: number | null;
}

export const CROP_FORMATS: readonly CropFormat[] = [
  {
    id: 'free',
    label: 'Свободный',
    hint: 'Кадр любой формы — стороны меняются независимо',
    aspect: null,
  },
  { id: 'original', label: 'Исходный', hint: 'Пропорции самого снимка', aspect: null },
  {
    id: 'template',
    label: 'Формат шаблона',
    hint: 'Пропорции места под фото в выбранной рамке',
    aspect: null,
  },
  { id: 'square', label: '1:1', hint: 'Квадратный кадр', aspect: 1 },
  { id: '4:3', label: '4:3', hint: 'Кадр 4:3 — как у большинства фотоаппаратов', aspect: 4 / 3 },
  { id: '3:2', label: '3:2', hint: 'Кадр 3:2 — классическая фотография', aspect: 3 / 2 },
  { id: '16:9', label: '16:9', hint: 'Широкий кадр 16:9 — для экранов', aspect: 16 / 9 },
  { id: '9:16', label: '9:16', hint: 'Вертикальный кадр 9:16 — для сторис', aspect: 9 / 16 },
];

export function cropFormat(id: CropFormatId): CropFormat {
  return CROP_FORMATS.find((format) => format.id === id) ?? CROP_FORMATS[0];
}

/** Новая надпись — внизу по центру кадра */
export function createTextOverlay(): TextOverlay {
  return {
    id: createTemplateId('text'),
    type: 'text',
    text: 'Ваша надпись',
    fontFamily: DEFAULT_TEXT_FAMILY,
    fontWeight: 600,
    italic: false,
    size: 0.045,
    color: '#ffffff',
    opacity: 0.95,
    shadow: 0.6,
    x: 0.5,
    y: 0.88,
  };
}

/** Новый логотип — в правом верхнем углу, с пропорциями загруженной картинки */
export function createLogoOverlay(src: string, aspect: number): LogoOverlay {
  return {
    id: createTemplateId('logo'),
    type: 'logo',
    src,
    aspect: aspect > 0 ? aspect : 1,
    x: 0.79,
    y: 0.06,
    width: 0.18,
    opacity: 1,
  };
}

export function createBlurStroke(point: { x: number; y: number }, size: number): BlurStroke {
  return { id: createTemplateId('blur'), points: [point], size };
}

export function nextRotation(rotation: PhotoRotation, direction: 1 | -1): PhotoRotation {
  const steps: readonly PhotoRotation[] = [0, 90, 180, 270];
  const index = steps.indexOf(rotation);
  return steps[(index + direction + steps.length) % steps.length];
}
