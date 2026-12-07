'use client';

import {
  CANVAS_MAX_SIZE,
  CANVAS_MIN_SIZE,
  CANVAS_PRESETS,
} from '@/features/photo-template/document/template-document';
import type { CanvasBackground } from '@/features/photo-template/document/types';

import { ColorField, NumberField, Panel, Row, SelectField } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';

type BackgroundKind = CanvasBackground['type'];

const CUSTOM_PRESET = 'custom';

const BACKGROUND_OPTIONS: ReadonlyArray<{ value: BackgroundKind; label: string }> = [
  { value: 'color', label: 'Сплошной цвет' },
  { value: 'gradient', label: 'Градиент' },
  { value: 'image', label: 'Картинка' },
];

const IMAGE_FIT_OPTIONS: ReadonlyArray<{ value: 'cover' | 'contain'; label: string }> = [
  { value: 'cover', label: 'Заполняет холст (с обрезкой)' },
  { value: 'contain', label: 'Вписывается целиком' },
];

export interface CanvasPanelProps {
  canvas: { width: number; height: number; background: CanvasBackground };
  /** Слои масштабируются вместе с холстом */
  onSizeChange: (width: number, height: number) => void;
  onBackgroundChange: (background: CanvasBackground) => void;
  onUploadBackground: (file: File) => void;
  uploading: boolean;
}

/** Размер холста и его фон — то, что есть у шаблона независимо от слоёв. */
export function CanvasPanel({
  canvas,
  onSizeChange,
  onBackgroundChange,
  onUploadBackground,
  uploading,
}: CanvasPanelProps) {
  const { background } = canvas;
  const presetId =
    CANVAS_PRESETS.find((item) => item.width === canvas.width && item.height === canvas.height)
      ?.id ?? CUSTOM_PRESET;
  const presetOptions: ReadonlyArray<{ value: string; label: string }> = [
    ...CANVAS_PRESETS.map((item) => ({ value: item.id, label: `${item.label} — ${item.hint}` })),
    { value: CUSTOM_PRESET, label: 'Свой размер' },
  ];

  return (
    <Panel title="Холст и фон">
      <Row>
        <SelectField
          label="Формат"
          title="Формат холста. При смене формата все слои масштабируются вместе с холстом"
          value={presetId}
          options={presetOptions}
          onChange={(id) => {
            const preset = CANVAS_PRESETS.find((item) => item.id === id);
            if (preset) onSizeChange(preset.width, preset.height);
          }}
        />
        <NumberField
          label="Ширина, px"
          value={canvas.width}
          min={CANVAS_MIN_SIZE}
          max={CANVAS_MAX_SIZE}
          onCommit={(width) => onSizeChange(width, canvas.height)}
        />
        <NumberField
          label="Высота, px"
          value={canvas.height}
          min={CANVAS_MIN_SIZE}
          max={CANVAS_MAX_SIZE}
          onCommit={(height) => onSizeChange(canvas.width, height)}
        />
      </Row>

      <SelectField<BackgroundKind>
        label="Фон"
        hint="Заливается первым, под всеми слоями. При смене размера слои масштабируются вместе с холстом."
        value={background.type}
        options={BACKGROUND_OPTIONS}
        onChange={(type) => {
          if (type === background.type) return;
          onBackgroundChange(
            type === 'gradient'
              ? { type, from: '#ffffff', to: '#111827', angle: 90 }
              : type === 'image'
                ? { type, src: '', fit: 'cover' }
                : { type, color: '#ffffff' }
          );
        }}
      />

      {background.type === 'color' && (
        <ColorField
          label="Цвет фона"
          value={background.color}
          onChange={(color) => onBackgroundChange({ type: 'color', color })}
        />
      )}

      {background.type === 'gradient' && (
        <>
          <Row>
            <ColorField
              label="От"
              value={background.from}
              onChange={(from) => onBackgroundChange({ ...background, from })}
            />
            <ColorField
              label="До"
              value={background.to}
              onChange={(to) => onBackgroundChange({ ...background, to })}
            />
            <NumberField
              label="Угол, °"
              value={background.angle}
              min={-360}
              max={360}
              onCommit={(angle) => onBackgroundChange({ ...background, angle })}
            />
          </Row>
          <p className={fieldStyles.muted}>0° — снизу вверх, 90° — слева направо.</p>
        </>
      )}

      {background.type === 'image' && (
        <>
          <Row>
            <label
              className={fieldStyles.button}
              title="Загрузить картинку фона: она растянется на весь холст под всеми слоями"
            >
              <input
                type="file"
                accept="image/*,.svg"
                className={fieldStyles.hiddenInput}
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = '';
                  if (file) onUploadBackground(file);
                }}
              />
              {uploading ? 'Загрузка…' : 'Загрузить картинку фона'}
            </label>
            <SelectField
              label="Вписывание"
              title="Как картинка фона встаёт в холст: заполняет его с обрезкой или вписывается целиком"
              value={background.fit}
              options={IMAGE_FIT_OPTIONS}
              onChange={(fit) => onBackgroundChange({ ...background, fit })}
            />
          </Row>
          <p className={fieldStyles.muted}>
            {!background.src
              ? 'Картинка пока не загружена — фон белый.'
              : 'Картинка растягивается на весь холст под всеми слоями.'}
          </p>
        </>
      )}
    </Panel>
  );
}
