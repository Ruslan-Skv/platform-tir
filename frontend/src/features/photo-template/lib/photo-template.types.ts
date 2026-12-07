import type { PhotoFit } from '@/shared/api/photo';

/** Прямоугольник в пикселях макета. */
export interface TemplateRect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export type TextAlign = 'left' | 'center' | 'right';
export type TextVAlign = 'top' | 'middle' | 'bottom';
export type TemplateAssetFit = 'contain' | 'cover';

export interface ColorReplacementRule {
  id: string;
  name: string;
  /** Какой цвет в макете заменяем */
  from: string;
  /** На какой */
  to: string;
  /** Допуск 0..100: насколько пиксель может отличаться от исходного цвета, чтобы попасть под замену */
  tolerance: number;
  enabled: boolean;
}

/**
 * Прозрачное окно макета — область, где снимок виден целиком.
 * Снимок лежит под всем макетом: что за пределами окна, закрыто рамкой,
 * а через полупрозрачные участки рамки (матовая шапка, подвал) снимок просвечивает.
 */
export interface PhotoWindowSettings extends TemplateRect {
  fit: PhotoFit;
}

/** Файл шрифта: загружен пользователем в библиотеку или входит во встроенный набор шаблонов. */
export interface TemplateFont {
  id: string;
  family: string;
  weight: number;
  style: 'normal' | 'italic';
  url: string;
  fileName: string;
  /** Диапазон символов файла (как unicode-range в CSS) — у встроенных шрифтов файл разбит по алфавитам */
  unicodeRange?: string;
}

interface ZoneBase extends TemplateRect {
  id: string;
  name: string;
  /**
   * Выключенная зона не рисуется и не закрашивает макет — остаётся оригинал из PNG.
   * Так шаблон без включённых зон повторяет макет дизайнера пиксель в пиксель.
   */
  enabled: boolean;
  /**
   * Подложка под зоной — закрывает старый элемент макета.
   * null — «как фон вокруг»: зона закрашивается материалом, которого больше всего в её
   * прямоугольнике (цвет и прозрачность), поэтому на матовой шапке не остаётся глухого пятна;
   * на прозрачном месте закрашивания нет. Строка — непрозрачный цвет '#rrggbb'.
   */
  cover: string | null;
}

export interface TextZone extends ZoneBase {
  type: 'text';
  text: string;
  fontFamily: string;
  /** px макета */
  fontSize: number;
  fontWeight: number;
  italic: boolean;
  /** Межбуквенный интервал, px макета */
  letterSpacing: number;
  /** Множитель к размеру шрифта */
  lineHeight: number;
  multiline: boolean;
  color: string;
  align: TextAlign;
  vAlign: TextVAlign;
}

export interface ImageZone extends ZoneBase {
  type: 'image';
  src: string | null;
  fit: TemplateAssetFit;
}

export type TemplateZone = TextZone | ImageZone;

/** Что можно поменять у зоны: любые поля, кроме идентификатора и типа. */
export type TemplateZonePatch = Partial<Omit<TextZone, 'id' | 'type'>> &
  Partial<Omit<ImageZone, 'id' | 'type'>>;

/**
 * Конфиг шаблона рамки для фото «Наши работы». Хранится на бэкенде одной JSON-строкой;
 * структуру ведёт фронтенд, бэкенд проверяет только базовую форму.
 */
export interface PhotoTemplateConfig {
  version: 1;
  /** Применять ли шаблон при загрузке фото в «Наши работы» */
  enabled: boolean;
  /** Сам PNG-макет */
  image: { url: string; width: number; height: number };
  /** Цвет под снимком: виден только там, где снимок не закрыл кадр (поля при «вписать») */
  backgroundColor: string;
  colorReplacements: ColorReplacementRule[];
  photoWindow: PhotoWindowSettings;
  fonts: TemplateFont[];
  zones: TemplateZone[];
}
