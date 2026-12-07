'use client';

import type { StageZoom } from '../hooks/usePhotoTemplateEditor';
import styles from './StageToolbar.module.css';

const ZOOM_OPTIONS: ReadonlyArray<{ value: StageZoom; label: string }> = [
  { value: 'fit', label: 'Вписать' },
  { value: 0.5, label: '50%' },
  { value: 1, label: '100%' },
  { value: 2, label: '200%' },
];

export interface StageToolbarProps {
  zoom: StageZoom;
  onZoomChange: (zoom: StageZoom) => void;
  snapping: boolean;
  onSnappingChange: (value: boolean) => void;
  /** Пипетка включена: следующий клик по холсту берёт цвет */
  picking: boolean;
  onTogglePicking: () => void;
  hasTestPhoto: boolean;
  onSelectTestPhoto: (file: File) => void;
  onClearTestPhoto: () => void;
  onDownloadPng: () => void;
  onDownloadFile: () => void;
  downloading: boolean;
}

/** Инструменты над холстом: масштаб, привязка, пипетка, тестовое фото и скачивание. */
export function StageToolbar({
  zoom,
  onZoomChange,
  snapping,
  onSnappingChange,
  picking,
  onTogglePicking,
  hasTestPhoto,
  onSelectTestPhoto,
  onClearTestPhoto,
  onDownloadPng,
  onDownloadFile,
  downloading,
}: StageToolbarProps) {
  return (
    <div className={styles.toolbar}>
      <div className={styles.group}>
        <label
          className={styles.zoomLabel}
          title="Масштаб превью на экране: «Вписать» показывает холст целиком. На итоговый кадр не влияет"
        >
          Масштаб
          <select
            className={styles.select}
            value={String(zoom)}
            onChange={(event) => {
              const value = event.target.value;
              onZoomChange(value === 'fit' ? 'fit' : (Number(value) as StageZoom));
            }}
          >
            {ZOOM_OPTIONS.map((option) => (
              <option key={option.label} value={String(option.value)}>
                {option.label}
              </option>
            ))}
          </select>
        </label>
        <label
          className={styles.checkLabel}
          title="Привязка: при перетаскивании слой прилипает к краям и серединам холста и других слоёв"
        >
          <input
            type="checkbox"
            checked={snapping}
            onChange={(event) => onSnappingChange(event.target.checked)}
          />
          Привязка
        </label>
        <button
          type="button"
          className={[styles.button, picking ? styles.buttonActive : ''].filter(Boolean).join(' ')}
          aria-pressed={picking}
          title="Пипетка: взять цвет с холста для выделенного текста или иконки. Включите и кликните по нужному месту"
          onClick={onTogglePicking}
        >
          {picking ? 'Кликните по холсту…' : 'Пипетка'}
        </button>
      </div>

      <div className={styles.group}>
        {hasTestPhoto ? (
          <>
            <span className={styles.hint}>Тестовое фото включено</span>
            <button
              type="button"
              className={styles.button}
              title="Убрать тестовое фото: на месте снимка снова видна заглушка"
              onClick={onClearTestPhoto}
            >
              Убрать фото
            </button>
          </>
        ) : (
          <label
            className={styles.button}
            title="Тестовое фото: загрузите любой снимок, чтобы проверить, как он смотрится в рамке. Файл используется только для превью и никуда не отправляется"
          >
            <input
              type="file"
              accept="image/*"
              className={styles.hiddenInput}
              onChange={(event) => {
                const file = event.target.files?.[0];
                event.target.value = '';
                if (file) onSelectTestPhoto(file);
              }}
            />
            Тестовое фото
          </label>
        )}
      </div>

      <div className={styles.group}>
        <button
          type="button"
          className={styles.button}
          disabled={downloading}
          title="Скачать PNG-макет в полном размере: без снимка, окно под фото прозрачное"
          onClick={onDownloadPng}
        >
          Скачать PNG
        </button>
        <button
          type="button"
          className={styles.button}
          disabled={downloading}
          title="Скачать файл шаблона со вложенными картинками и шрифтами — чтобы перенести на другой сервер"
          onClick={onDownloadFile}
        >
          Скачать файл шаблона
        </button>
      </div>
    </div>
  );
}
