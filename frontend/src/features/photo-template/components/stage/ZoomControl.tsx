'use client';

import { useState } from 'react';

import type { StageZoom } from '../../lib/stage-zoom';
import {
  ZOOM_KEY_STEP,
  ZOOM_MIN,
  ZOOM_PRESETS,
  clampZoom,
  isCustomZoomValue,
  parseZoomPercent,
  zoomPercent,
  zoomSelectValue,
} from '../../lib/stage-zoom';
import styles from './ZoomControl.module.css';

export interface ZoomControlProps {
  /** «Вписать» либо доля от натуральной величины (1 — 100%) */
  zoom: StageZoom;
  /** Масштаб на экране при «Вписать» — чтобы показать фактический процент */
  fitScale: number;
  onZoomChange: (zoom: StageZoom) => void;
  /** Изменить масштаб в несколько раз относительно текущего, вокруг центра окна */
  onZoomStep: (factor: number) => void;
}

/**
 * Масштаб холста в строке состояния: шаг кнопками, список готовых значений
 * и поле точного процента — как точное значение у ползунков в свойствах.
 */
export function ZoomControl({ zoom, fitScale, onZoomChange, onZoomStep }: ZoomControlProps) {
  const scale = zoom === 'fit' ? fitScale : zoom;
  const percent = zoomPercent(scale);
  const value = zoom === 'fit' ? 'fit' : zoomSelectValue(zoom);

  // точный процент правится числом: пока печатают, в поле набранное (draft), иначе — текущий процент
  const [draft, setDraft] = useState<string | null>(null);

  const commit = (typed: string | null) => {
    const typedPercent = typed === null ? null : parseZoomPercent(typed);
    if (typedPercent === null) return;
    // вне пределов — ближайший допустимый процент; вокруг центра окна — как кнопки и готовые значения
    const target = clampZoom(typedPercent / 100);
    if (target !== scale) onZoomStep(target / scale);
  };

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
      <span className={styles.divider} aria-hidden />
      {/* при входе в поле весь процент выделяется: щелчок по полю — и можно сразу печатать новый */}
      <input
        type="text"
        inputMode="decimal"
        className={styles.exactInput}
        value={draft ?? String(percent)}
        aria-label="Точный масштаб в процентах"
        title="Точный масштаб: введите проценты и нажмите Enter. На готовый кадр не влияет"
        onChange={(event) => setDraft(event.target.value)}
        onFocus={(event) => event.currentTarget.select()}
        onBlur={() => {
          commit(draft);
          setDraft(null);
        }}
        onKeyDown={(event) => {
          if (event.key === 'Enter') {
            commit(draft);
            setDraft(null);
          }
          if (event.key === 'Escape') setDraft(null);
        }}
      />
      <span className={styles.exactUnit} aria-hidden>
        %
      </span>
    </div>
  );
}
