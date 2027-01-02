import { createPskPresetConfig } from '../lib/photo-template-psk-preset';
import type { PhotoTemplateConfig } from '../lib/photo-template.types';
import { createLayer } from './template-document';
import type {
  CanvasBackground,
  IconLayer,
  ShapeLayer,
  TemplateDocument,
  TemplateLayer,
  TextLayer,
} from './types';

/** Заготовка, из которой одним кликом создаётся свой шаблон. */
export interface BuiltinTemplate {
  id: string;
  name: string;
  description: string;
  /** Документ любого формата: фирменный макет остался в прежнем */
  document: TemplateDocument | PhotoTemplateConfig;
}

/** Подписи контактов в заготовках — пример, а не чей-то настоящий номер: сотрудник заменит на свой. */
const PLACEHOLDER_PHONE = '+7 (900) 000-00-00';
const PLACEHOLDER_SITE = 'example.ru';

/** Пресет «tir»: встроенные фирменные материалы экземпляра, работавшего до профиля компании. */
export const LEGACY_BRAND_PRESET = 'tir';
/** Название рамки, которая работает, пока в библиотеке нет ни одного шаблона. */
export const PSK_FALLBACK_NAME = 'Фирменный макет ПСК';

type Canvas = { width: number; height: number };

function layer<K extends TemplateLayer['type']>(
  type: K,
  canvas: Canvas,
  patch: Record<string, unknown>
): Extract<TemplateLayer, { type: K }> {
  return { ...createLayer(type, canvas), ...patch } as Extract<TemplateLayer, { type: K }>;
}

const photo = (canvas: Canvas, patch: Record<string, unknown> = {}) =>
  layer('photo', canvas, patch);
const text = (canvas: Canvas, patch: Record<string, unknown> = {}) =>
  layer('text', canvas, patch) as TextLayer;
const shape = (canvas: Canvas, patch: Record<string, unknown> = {}) =>
  layer('shape', canvas, patch) as ShapeLayer;
const icon = (canvas: Canvas, patch: Record<string, unknown> = {}) =>
  layer('icon', canvas, patch) as IconLayer;

function documentOf(
  canvas: Canvas,
  background: CanvasBackground,
  layers: TemplateLayer[]
): TemplateDocument {
  return { version: 2, canvas: { ...canvas, background }, layers };
}

const PORTRAIT: Canvas = { width: 3024, height: 4032 };

/** Классическая светлая рамка: фото в тонкой тени, подпись и фирменная линия снизу. */
function classic(): TemplateDocument {
  return documentOf(PORTRAIT, { type: 'color', color: '#ffffff' }, [
    photo(PORTRAIT, {
      name: 'Фото',
      x: 150,
      y: 150,
      width: 2724,
      height: 3324,
      cornerRadius: 24,
      shadow: { color: 'rgba(17, 24, 39, 0.18)', blur: 60, offsetX: 0, offsetY: 24 },
    }),
    text(PORTRAIT, {
      name: 'Подпись',
      text: 'Название объекта',
      fontFamily: 'Montserrat',
      fontWeight: 600,
      fontSize: 110,
      color: '#111827',
      x: 150,
      y: 3550,
      width: 1900,
      height: 170,
      vAlign: 'top',
    }),
    shape(PORTRAIT, {
      name: 'Линия',
      shape: 'line',
      x: 150,
      y: 3770,
      width: 420,
      height: 12,
      fill: { type: 'color', color: '#f02d1f' },
    }),
    text(PORTRAIT, {
      name: 'Телефон',
      text: PLACEHOLDER_PHONE,
      fontFamily: 'Montserrat',
      fontSize: 84,
      color: '#6b7280',
      x: 2050,
      y: 3560,
      width: 824,
      height: 140,
      align: 'right',
    }),
  ]);
}

/** Цветная шапка с заголовком, фото и подвал с контактами. */
function headerFooter(): TemplateDocument {
  return documentOf(PORTRAIT, { type: 'color', color: '#ffffff' }, [
    photo(PORTRAIT, { name: 'Фото', x: 120, y: 500, width: 2784, height: 2960 }),
    shape(PORTRAIT, {
      name: 'Шапка',
      x: 0,
      y: 0,
      width: 3024,
      height: 400,
      fill: { type: 'color', color: '#f02d1f' },
    }),
    text(PORTRAIT, {
      name: 'Заголовок',
      text: 'НАШИ РАБОТЫ',
      fontFamily: 'Montserrat',
      fontWeight: 700,
      fontSize: 150,
      letterSpacing: 24,
      color: '#ffffff',
      x: 120,
      y: 100,
      width: 2784,
      height: 200,
      align: 'center',
    }),
    shape(PORTRAIT, {
      name: 'Линия',
      shape: 'line',
      x: 120,
      y: 3600,
      width: 2784,
      height: 8,
      fill: { type: 'color', color: '#e5e7eb' },
    }),
    icon(PORTRAIT, {
      name: 'Иконка телефона',
      iconId: 'phone',
      color: '#111827',
      x: 120,
      y: 3690,
      width: 90,
      height: 90,
    }),
    text(PORTRAIT, {
      name: 'Телефон',
      text: PLACEHOLDER_PHONE,
      fontFamily: 'Montserrat',
      fontWeight: 600,
      fontSize: 92,
      color: '#111827',
      x: 250,
      y: 3660,
      width: 700,
      height: 150,
    }),
    icon(PORTRAIT, {
      name: 'Иконка сайта',
      iconId: 'globe',
      color: '#6b7280',
      x: 1100,
      y: 3690,
      width: 90,
      height: 90,
    }),
    text(PORTRAIT, {
      name: 'Сайт',
      text: PLACEHOLDER_SITE,
      fontFamily: 'Montserrat',
      fontSize: 92,
      color: '#6b7280',
      x: 1230,
      y: 3660,
      width: 1674,
      height: 150,
    }),
  ]);
}

/** Круглое фото с белой обводкой на градиенте. */
function roundPhoto(): TemplateDocument {
  const square: Canvas = { width: 3024, height: 3024 };
  return documentOf(square, { type: 'gradient', from: '#2563eb', to: '#7c3aed', angle: 135 }, [
    photo(square, {
      name: 'Фото',
      x: 512,
      y: 430,
      width: 2000,
      height: 2000,
      cornerRadius: 1000,
      stroke: { color: '#ffffff', width: 28 },
      shadow: { color: 'rgba(0, 0, 0, 0.35)', blur: 90, offsetX: 0, offsetY: 40 },
    }),
    text(square, {
      name: 'Подпись',
      text: 'Ваша компания',
      fontFamily: 'Montserrat',
      fontWeight: 600,
      fontSize: 130,
      color: '#ffffff',
      x: 212,
      y: 2560,
      width: 2600,
      height: 220,
      align: 'center',
    }),
  ]);
}

/** Формат истории: фото на весь кадр, затемнение снизу и заголовок на нём. */
function story(): TemplateDocument {
  const tall: Canvas = { width: 2160, height: 3840 };
  return documentOf(tall, { type: 'color', color: '#111827' }, [
    photo(tall, { name: 'Фото' }),
    shape(tall, {
      name: 'Затемнение',
      x: 0,
      y: 3040,
      width: 2160,
      height: 800,
      fill: { type: 'color', color: '#000000' },
      opacity: 0.45,
    }),
    text(tall, {
      name: 'Заголовок',
      text: 'Название объекта',
      fontFamily: 'Montserrat',
      fontWeight: 700,
      fontSize: 150,
      color: '#ffffff',
      x: 120,
      y: 3140,
      width: 1920,
      height: 220,
      vAlign: 'top',
    }),
    text(tall, {
      name: 'Подпись',
      text: 'Короткое описание работы',
      fontFamily: 'Montserrat',
      fontSize: 84,
      color: '#ffffff',
      opacity: 0.85,
      x: 120,
      y: 3390,
      width: 1920,
      height: 140,
      vAlign: 'top',
    }),
    shape(tall, {
      name: 'Плашка',
      x: 120,
      y: 120,
      width: 520,
      height: 120,
      cornerRadius: 60,
      fill: { type: 'color', color: '#ffffff' },
      opacity: 0.92,
    }),
    text(tall, {
      name: 'Метка',
      text: 'ДО · ПОСЛЕ',
      fontFamily: 'Montserrat',
      fontWeight: 700,
      fontSize: 56,
      letterSpacing: 4,
      color: '#111827',
      x: 120,
      y: 120,
      width: 520,
      height: 120,
      align: 'center',
    }),
  ]);
}

export const BUILTIN_TEMPLATES: readonly BuiltinTemplate[] = [
  {
    id: 'builtin-classic',
    name: 'Классика',
    description: 'Светлая рамка, фото с мягкой тенью, подпись и фирменная линия',
    document: classic(),
  },
  {
    id: 'builtin-header',
    name: 'Шапка и подвал',
    description: 'Цветная шапка с заголовком, фото и контакты внизу с иконками',
    document: headerFooter(),
  },
  {
    id: 'builtin-round',
    name: 'Круглое фото',
    description: 'Квадратный кадр: круглое фото с обводкой на градиенте',
    document: roundPhoto(),
  },
  {
    id: 'builtin-story',
    name: 'История 9:16',
    description: 'Вертикальный формат для историй: фото во весь кадр и заголовок на затемнении',
    document: story(),
  },
];

/**
 * Фирменный макет ПСК — только для экземпляра с пресетом «tir»: в его графике вшит бренд,
 * поэтому остальным он не предлагается.
 */
export const PSK_BUILTIN_TEMPLATE: BuiltinTemplate = {
  id: 'builtin-psk',
  name: PSK_FALLBACK_NAME,
  description: 'Рамка с логотипом, подписью и контактами — как в дизайн-макете',
  document: createPskPresetConfig(),
};

/** Рамка, которая работает, пока в библиотеке нет ни одного шаблона. */
export interface FallbackFrame {
  name: string;
  document: TemplateDocument | PhotoTemplateConfig;
}

/**
 * Запасная рамка: для экземпляра с пресетом «tir» — фирменный макет, как до библиотеки
 * шаблонов; для остальных — нейтральная светлая рамка.
 */
export function getFallbackFrame(brandPreset: string): FallbackFrame {
  return brandPreset === LEGACY_BRAND_PRESET
    ? { name: PSK_FALLBACK_NAME, document: createPskPresetConfig() }
    : { name: 'Светлая рамка', document: classic() };
}
