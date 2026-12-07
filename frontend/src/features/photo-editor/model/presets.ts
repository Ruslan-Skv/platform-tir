import { DEFAULT_TONE } from './photo-edit.defaults';
import type { PhotoTone } from './photo-edit.types';

export type TonePresetId =
  | 'original'
  | 'auto'
  | 'brighter'
  | 'warmer'
  | 'colder'
  | 'contrast'
  | 'soft'
  | 'mono';

export interface TonePreset {
  id: TonePresetId;
  label: string;
  /** Подсказка при наведении */
  hint: string;
  tone: PhotoTone;
}

const tone = (patch: Partial<PhotoTone>): PhotoTone => ({ ...DEFAULT_TONE, ...patch });

export const TONE_PRESETS: readonly TonePreset[] = [
  {
    id: 'original',
    label: 'Исходное',
    hint: 'Снять обработку: тон, резкость и виньетку — снимок как был',
    tone: tone({}),
  },
  {
    id: 'auto',
    label: 'Авто',
    hint: 'Тени и света — по самому снимку',
    tone: tone({ auto: true }),
  },
  { id: 'brighter', label: 'Ярче', hint: 'Снимок светлее', tone: tone({ exposure: 35 }) },
  {
    id: 'warmer',
    label: 'Тёплый',
    hint: 'Тёплые тона, чуть светлее',
    tone: tone({ warmth: 40, exposure: 10 }),
  },
  { id: 'colder', label: 'Холодный', hint: 'Холодные тона', tone: tone({ warmth: -40 }) },
  {
    id: 'contrast',
    label: 'Контрастный',
    hint: 'Глубже тени, насыщеннее цвет',
    tone: tone({ contrast: 35, saturation: 10 }),
  },
  {
    id: 'soft',
    label: 'Мягкий',
    hint: 'Нежнее свет, спокойнее цвет',
    tone: tone({ contrast: -20, saturation: -10, exposure: 10 }),
  },
  {
    id: 'mono',
    label: 'Чёрно-белый',
    hint: 'Без цвета, с выразительным контрастом',
    tone: tone({ saturation: -100, contrast: 15 }),
  },
];

/** Пресет, который сейчас совпадает с тоном, — чтобы подсветить его в панели. */
export function matchingPresetId(value: PhotoTone): TonePresetId | null {
  const matched = TONE_PRESETS.find((preset) => toneEquals(preset.tone, value));
  return matched ? matched.id : null;
}

export function toneEquals(a: PhotoTone, b: PhotoTone): boolean {
  return (
    a.auto === b.auto &&
    a.exposure === b.exposure &&
    a.contrast === b.contrast &&
    a.saturation === b.saturation &&
    a.warmth === b.warmth &&
    a.shadows === b.shadows &&
    a.highlights === b.highlights
  );
}
