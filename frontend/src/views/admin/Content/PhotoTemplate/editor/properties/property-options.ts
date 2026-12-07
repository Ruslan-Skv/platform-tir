import { SHAPE_LABELS } from '@/features/photo-template/document/template-document';
import type { ShapeKind, TemplateLayer } from '@/features/photo-template/document/types';
import type { Alignment } from '@/features/photo-template/engine/layer-geometry';
import type { PhotoFit } from '@/shared/api/photo';

export const BLEND_OPTIONS: ReadonlyArray<{ value: TemplateLayer['blend']; label: string }> = [
  { value: 'normal', label: 'Обычный' },
  { value: 'multiply', label: 'Умножение' },
  { value: 'screen', label: 'Экран' },
  { value: 'overlay', label: 'Перекрытие' },
  { value: 'darken', label: 'Затемнение' },
  { value: 'lighten', label: 'Осветление' },
  { value: 'color-dodge', label: 'Осветление основы' },
  { value: 'soft-light', label: 'Мягкий свет' },
];

export const FIT_OPTIONS: ReadonlyArray<{ value: PhotoFit; label: string }> = [
  { value: 'cover', label: 'Заполняет кадр (с обрезкой)' },
  { value: 'contain', label: 'Вписывается целиком (с полями)' },
];

export const PICTURE_FIT_OPTIONS: ReadonlyArray<{
  value: 'contain' | 'cover';
  label: string;
}> = [
  { value: 'contain', label: 'Вписать целиком' },
  { value: 'cover', label: 'Заполнить с обрезкой' },
];

export const ALIGN_OPTIONS: ReadonlyArray<{ value: Alignment; label: string; title: string }> = [
  { value: 'left', label: '⇤', title: 'По левому краю холста' },
  { value: 'hcenter', label: '↔', title: 'По центру по горизонтали' },
  { value: 'right', label: '⇥', title: 'По правому краю холста' },
  { value: 'top', label: '⇡', title: 'По верхнему краю холста' },
  { value: 'vcenter', label: '↕', title: 'По центру по вертикали' },
  { value: 'bottom', label: '⇣', title: 'По нижнему краю холста' },
];

export const TEXT_ALIGN_OPTIONS: ReadonlyArray<{
  value: 'left' | 'center' | 'right';
  label: string;
}> = [
  { value: 'left', label: 'По левому краю' },
  { value: 'center', label: 'По центру' },
  { value: 'right', label: 'По правому краю' },
];

export const TEXT_VALIGN_OPTIONS: ReadonlyArray<{
  value: 'top' | 'middle' | 'bottom';
  label: string;
}> = [
  { value: 'top', label: 'По верху' },
  { value: 'middle', label: 'По центру' },
  { value: 'bottom', label: 'По низу' },
];

export const SHAPE_OPTIONS: ReadonlyArray<{ value: ShapeKind; label: string }> = [
  { value: 'rect', label: SHAPE_LABELS.rect },
  { value: 'ellipse', label: SHAPE_LABELS.ellipse },
  { value: 'line', label: SHAPE_LABELS.line },
];

export const FILL_OPTIONS: ReadonlyArray<{
  value: 'color' | 'gradient' | 'none';
  label: string;
}> = [
  { value: 'color', label: 'Сплошной цвет' },
  { value: 'gradient', label: 'Градиент' },
  { value: 'none', label: 'Без заливки' },
];

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Thin',
  200: 'Extra Light',
  300: 'Light',
  400: 'Regular',
  500: 'Medium',
  600: 'Semi Bold',
  700: 'Bold',
  800: 'Extra Bold',
  900: 'Black',
};

/** «700 Bold», «400 Regular · курсив», «550». */
export function weightLabel(weight: number, italic: boolean): string {
  const name = WEIGHT_NAMES[weight];
  return `${weight}${name ? ` ${name}` : ''}${italic ? ' · курсив' : ''}`;
}
