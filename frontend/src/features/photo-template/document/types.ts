import type { PhotoFit } from '@/shared/api/photo';

import type {
  ColorReplacementRule,
  TemplateRect,
  TextAlign,
  TextVAlign,
} from '../lib/photo-template.types';

/** Слой в порядке наложения — снизу вверх. */
export type LayerType = 'photo' | 'text' | 'picture' | 'icon' | 'shape';

export type BlendMode =
  | 'normal'
  | 'multiply'
  | 'screen'
  | 'overlay'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'soft-light';

export interface LayerStroke {
  color: string;
  /** px макета */
  width: number;
}

export interface LayerShadow {
  color: string;
  /** Размытие и смещение в px макета */
  blur: number;
  offsetX: number;
  offsetY: number;
}

/**
 * Подложка под слоем: закрашивает его место в картинке, лежащей под ним (между ними не должно быть
 * другой картинки или места под фото). Так убирают старый текст с макета.
 * match — материал, которого больше всего в этом месте картинки.
 */
export type LayerBackdrop = { type: 'none' } | { type: 'match' } | { type: 'color'; color: string };

/** Сплошной цвет, градиент или ничего. */
export type Fill =
  | { type: 'color'; color: string }
  | { type: 'gradient'; from: string; to: string; angle: number }
  | { type: 'none' };

export type CanvasBackground =
  | { type: 'color'; color: string }
  | { type: 'gradient'; from: string; to: string; angle: number }
  | { type: 'image'; src: string; fit: 'cover' | 'contain' };

export interface LayerBase extends TemplateRect {
  id: string;
  name: string;
  visible: boolean;
  /** Заблокированный слой не выбирается на холсте — случайно не сдвинуть */
  locked: boolean;
  /** Градусы, по часовой стрелке, вокруг центра */
  rotation: number;
  /** 0..1 */
  opacity: number;
  /** Радиус скругления углов, px макета */
  cornerRadius: number;
  stroke: LayerStroke | null;
  shadow: LayerShadow | null;
  blend: BlendMode;
}

/** Место, куда вставляется снимок. В шаблоне ровно один такой слой. */
export interface PhotoLayer extends LayerBase {
  type: 'photo';
  /** Как снимок встаёт в место по умолчанию */
  fit: PhotoFit;
}

export interface TextLayer extends LayerBase {
  type: 'text';
  text: string;
  fontFamily: string;
  /** px макета */
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  underline: boolean;
  /** Межбуквенный интервал, px макета */
  letterSpacing: number;
  /** Множитель к размеру шрифта */
  lineHeight: number;
  multiline: boolean;
  /** Уменьшать шрифт, пока текст не влезет в слой */
  autoFit: boolean;
  color: string;
  align: TextAlign;
  vAlign: TextVAlign;
  backdrop: LayerBackdrop;
}

/** Загруженная картинка: подложка-макет, логотип, узор. */
export interface PictureLayer extends LayerBase {
  type: 'picture';
  src: string;
  fit: 'contain' | 'cover';
  /** Замена цветов внутри этой картинки (перекрасить логотип или линии макета) */
  colorReplacements: ColorReplacementRule[];
  backdrop: LayerBackdrop;
}

/** Иконка из встроенного набора: красится цветом слоя. */
export interface IconLayer extends LayerBase {
  type: 'icon';
  iconId: string;
  color: string;
  /** true — залить контур, false — только линии */
  filled: boolean;
  /** Толщина линий относительно штатной: 1 — как в наборе */
  strokeScale: number;
  backdrop: LayerBackdrop;
}

export type ShapeKind = 'rect' | 'ellipse' | 'line';

export interface ShapeLayer extends LayerBase {
  type: 'shape';
  shape: ShapeKind;
  fill: Fill;
  /** Нужна полупрозрачным плашкам: закрывает то, что под ними, чтобы не просвечивал старый текст */
  backdrop: LayerBackdrop;
}

export type TemplateLayer = PhotoLayer | TextLayer | PictureLayer | IconLayer | ShapeLayer;

export type LayerOfType<T extends LayerType> = Extract<TemplateLayer, { type: T }>;

/** Документ шаблона в формате слоёв (version 2). Структуру ведёт фронтенд, бэкенд хранит как JSON. */
export interface TemplateDocument {
  version: 2;
  canvas: {
    width: number;
    height: number;
    background: CanvasBackground;
  };
  layers: TemplateLayer[];
}
