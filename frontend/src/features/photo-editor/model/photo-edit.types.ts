/** Инструмент редактора: у каждого своя панель справа и свои рамки над снимком */
export type PhotoEditorTool = 'crop' | 'tone' | 'overlays' | 'blur';

/** Что показывает рабочее поле: обработанный снимок или он же в рамке шаблона */
export type PhotoPreviewMode = 'photo' | 'framed';

/** Поворот на прямой угол; небольшой наклон для выравнивания горизонта — отдельно (straighten). */
export type PhotoRotation = 0 | 90 | 180 | 270;

/** Прямоугольник в долях от сторон изображения: каждая координата 0…1 */
export interface RelativeRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Формат кадра: свободный, как у снимка, как у рамки или с фиксированными пропорциями */
export type CropFormatId =
  | 'free'
  | 'original'
  | 'template'
  | 'square'
  | '4:3'
  | '3:2'
  | '16:9'
  | '9:16';

export interface PhotoTone {
  /**
   * Уровни по самому снимку: чёрная и белая точки берутся из его гистограммы.
   * Поэтому «Авто» можно переносить на серию — каждый снимок получит свои уровни.
   */
  auto: boolean;
  /** −100…100: светлее или темнее */
  exposure: number;
  /** −100…100 */
  contrast: number;
  /** −100…100; −100 — чёрно-белое */
  saturation: number;
  /** −100…100: теплее или холоднее */
  warmth: number;
  /** 0…25: насколько глубже тени (чёрная точка, %); при auto не действует */
  shadows: number;
  /** 0…25: насколько ярче света (белая точка опускается, %); при auto не действует */
  highlights: number;
}

interface OverlayBase {
  id: string;
  /** Левый верхний угол — доли ширины и высоты готового кадра */
  x: number;
  y: number;
  /** Прозрачность: 0…1 */
  opacity: number;
}

export interface TextOverlay extends OverlayBase {
  type: 'text';
  /** Текст; перевод строки — новая строка надписи */
  text: string;
  fontFamily: string;
  fontWeight: number;
  italic: boolean;
  /** Размер шрифта — доля ширины кадра (0.04 = 4% ширины) */
  size: number;
  color: string;
  /** Сила тени: 0…1 */
  shadow: number;
}

export interface LogoOverlay extends OverlayBase {
  type: 'logo';
  /** Картинка логотипа — data: URL: правки не зависят от файлов на диске */
  src: string;
  /** Ширина картинки, делённая на высоту */
  aspect: number;
  /** Ширина на кадре — доля ширины кадра */
  width: number;
}

export type OverlayItem = TextOverlay | LogoOverlay;

/** Мазок кисти размытия: линия по выпрямленному снимку (до кадрирования) */
export interface BlurStroke {
  id: string;
  /** Точки линии — доли ширины и высоты выпрямленного снимка */
  points: readonly { x: number; y: number }[];
  /** Толщина кисти — доля ширины снимка */
  size: number;
}

/**
 * Правки снимка — описание, а не пиксели: кадр пересобирается из исходника
 * при любом изменении и в полном разрешении при экспорте.
 */
export interface PhotoEdit {
  rotation: PhotoRotation;
  flipX: boolean;
  flipY: boolean;
  /** Выравнивание горизонта, градусов: −15…15 */
  straighten: number;
  /** Кадр — доли выпрямленного снимка; null — весь снимок без пустых углов */
  crop: RelativeRect | null;
  tone: PhotoTone;
  /** Резкость: 0…100 */
  sharpen: number;
  /** Виньетка: 0…100 */
  vignette: number;
  /** Надписи и логотипы поверх готового кадра */
  overlays: readonly OverlayItem[];
  /** Размытые кистью участки — по снимку до кадрирования */
  blurs: readonly BlurStroke[];
}
