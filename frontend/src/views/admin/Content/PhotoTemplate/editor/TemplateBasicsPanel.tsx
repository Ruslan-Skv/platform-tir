'use client';

import { type ChangeEvent, useRef } from 'react';

import type {
  PhotoTemplateConfig,
  PhotoWindowSettings,
} from '@/features/photo-template/lib/photo-template.types';

import styles from './PhotoTemplatePage.module.css';
import { ColorField, NumberField, Panel, Row, SelectField, ToggleField } from './TemplateFields';

export interface TemplateBasicsPanelProps {
  config: PhotoTemplateConfig;
  disabled: boolean;
  uploadingImage: boolean;
  picking: boolean;
  onTogglePicking: () => void;
  onEnabledChange: (enabled: boolean) => void;
  onBackgroundChange: (color: string) => void;
  onWindowChange: (patch: Partial<PhotoWindowSettings>) => void;
  onDetectWindow: () => void;
  onWindowFullSize: () => void;
  onUploadImage: (file: File) => void;
}

const FIT_OPTIONS: ReadonlyArray<{ value: PhotoWindowSettings['fit']; label: string }> = [
  { value: 'cover', label: 'Заполняет кадр (с обрезкой)' },
  { value: 'contain', label: 'Вписывается целиком (с полями)' },
];

function fileNameOf(url: string): string {
  try {
    return decodeURIComponent(url.split('/').pop() || url);
  } catch {
    return url;
  }
}

/** Макет, включатель шаблона, цвет под снимком и прозрачное окно. */
export function TemplateBasicsPanel({
  config,
  disabled,
  uploadingImage,
  picking,
  onTogglePicking,
  onEnabledChange,
  onBackgroundChange,
  onWindowChange,
  onDetectWindow,
  onWindowFullSize,
  onUploadImage,
}: TemplateBasicsPanelProps) {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const { image, photoWindow } = config;

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    if (file) onUploadImage(file);
    event.target.value = '';
  };

  return (
    <Panel
      title="Макет"
      aside={
        <button
          data-admin-mutation
          type="button"
          className={styles.button}
          disabled={disabled || uploadingImage}
          onClick={() => fileInputRef.current?.click()}
        >
          {uploadingImage ? 'Загрузка…' : 'Загрузить PNG'}
        </button>
      }
    >
      <input
        ref={fileInputRef}
        type="file"
        accept="image/png,image/webp"
        className={styles.hiddenInput}
        data-admin-mutation
        onChange={handleFile}
      />

      <ToggleField
        label="Применять шаблон при загрузке фото в «Наши работы»"
        checked={config.enabled}
        onChange={onEnabledChange}
        disabled={disabled}
      />

      <Row>
        <div className={`${styles.field} ${styles.growFull}`}>
          <span className={styles.fieldLabel}>Файл макета</span>
          <span className={styles.muted}>
            {fileNameOf(image.url)} · {image.width}×{image.height} px
          </span>
          <span className={styles.fieldHint}>
            Снимок накладывается под весь макет: через прозрачные места виден целиком, через
            полупрозрачные — просвечивает. Окно в новом файле определяется по прозрачности; зоны и
            замены цветов остаются.
          </span>
        </div>
      </Row>

      <Row>
        <ColorField
          label="Цвет под снимком"
          value={config.backgroundColor}
          onChange={onBackgroundChange}
          disabled={disabled}
          onPick={onTogglePicking}
          picking={picking}
        />
      </Row>
      <p className={styles.muted}>
        Виден только там, где снимок не закрыл кадр (поля при «вписать»). Цвет самой рамки меняйте
        заменами цветов ниже.
      </p>

      <Row>
        <SelectField
          label="Снимок по умолчанию"
          value={photoWindow.fit}
          options={FIT_OPTIONS}
          onChange={(value) => onWindowChange({ fit: value as PhotoWindowSettings['fit'] })}
          disabled={disabled}
        />
      </Row>

      <p className={styles.subTitle}>Окно под фото</p>
      <p className={styles.muted}>
        Область, где снимок виден целиком, — остальное закрыто рамкой. Рамку окна можно таскать и
        растягивать прямо на холсте.
      </p>
      <Row>
        <NumberField
          label="X"
          value={photoWindow.x}
          min={0}
          max={image.width - 1}
          onCommit={(value) => onWindowChange({ x: value })}
          disabled={disabled}
        />
        <NumberField
          label="Y"
          value={photoWindow.y}
          min={0}
          max={image.height - 1}
          onCommit={(value) => onWindowChange({ y: value })}
          disabled={disabled}
        />
        <NumberField
          label="Ширина"
          value={photoWindow.width}
          min={1}
          max={image.width}
          onCommit={(value) => onWindowChange({ width: value })}
          disabled={disabled}
        />
        <NumberField
          label="Высота"
          value={photoWindow.height}
          min={1}
          max={image.height}
          onCommit={(value) => onWindowChange({ height: value })}
          disabled={disabled}
        />
      </Row>
      <Row>
        <button
          data-admin-mutation
          type="button"
          className={styles.button}
          disabled={disabled}
          onClick={onDetectWindow}
        >
          Найти окно автоматически
        </button>
        <button
          data-admin-mutation
          type="button"
          className={styles.button}
          disabled={disabled}
          onClick={onWindowFullSize}
        >
          Окно на весь макет
        </button>
      </Row>
    </Panel>
  );
}
