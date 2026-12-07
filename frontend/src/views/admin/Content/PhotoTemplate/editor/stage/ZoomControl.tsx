'use client';

import type { StageZoom } from '../hooks/usePhotoTemplateEditor';
import styles from './ZoomControl.module.css';
import {
  ZOOM_KEY_STEP,
  ZOOM_MIN,
  ZOOM_PRESETS,
  isCustomZoomValue,
  zoomPercent,
  zoomSelectValue,
} from './stage-zoom';

export interface ZoomControlProps {
  /** «Вписать» либо доля от натуральной величины (1 — 100%) */
  zoom: StageZoom;
  /** Масштаб на экране при «Вписать» — чтобы показать фактический процент */
  fitScale: number;
  onZoomChange: (zoom: StageZoom) => void;
  /** Изменить масштаб в несколько раз относительно текущего, вокруг центра окна */
  onZoomStep: (factor: number) => void;
}

/** Масштаб холста в строке состояния: шаг кнопками и список готовых значений. */
export function ZoomControl({ zoom, fitScale, onZoomChange, onZoomStep }: ZoomControlProps) {
  const scale = zoom === 'fit' ? fitScale : zoom;
  const percent = zoomPercent(scale);
  const value = zoom === 'fit' ? 'fit' : zoomSelectValue(zoom);

  return (
    <div className={styles.control}>
      <button
        type="button"
        className={styles.button}
        aria-label="Уменьшить масштаб"
        title="Уменьшить масштаб холста (Ctrl + −). На готовый кадр не влияет"
        disabled={scale <= ZOOM_MIN}
        onClick={() => onZoomStep(1 / ZOOM_KEY_STEP)}
      >
        −
      </button>
      <select
        className={styles.select}
        aria-label="Масштаб холста"
        title="Масштаб холста на экране: готовый процент или «Вписать» — показать шаблон целиком (Ctrl + 0). На готовый кадр не влияет"
        value={value}
        onChange={(event) => {
          const next = event.target.value;
          // готовое значение приближает к центру окна — так же, как кнопки «+» и «−»
          if (next === 'fit') onZoomChange('fit');
          else if (!isCustomZoomValue(next)) onZoomStep(Number(next) / scale);
        }}
      >
        <option value="fit">Вписать ({percent}%)</option>
        {isCustomZoomValue(value) && <option value="custom">{percent}%</option>}
        {ZOOM_PRESETS.map((preset) => (
          <option key={preset} value={String(preset)}>
            {zoomPercent(preset)}%
          </option>
        ))}
      </select>
      <button
        type="button"
        className={styles.button}
        aria-label="Увеличить масштаб"
        title="Увеличить масштаб холста (Ctrl + +). Колесо мыши с зажатым Ctrl меняет масштаб вокруг курсора"
        onClick={() => onZoomStep(ZOOM_KEY_STEP)}
      >
        +
      </button>
    </div>
  );
}
