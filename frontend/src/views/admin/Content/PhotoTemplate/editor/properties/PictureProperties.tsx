'use client';

import type { PictureLayer } from '@/features/photo-template/document/types';

import { Row, SelectField } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import { ColorReplacements } from './ColorReplacements';
import { PICTURE_FIT_OPTIONS } from './property-options';
import type { LayerPropertyProps } from './property-types';

export interface PicturePropertiesProps extends LayerPropertyProps {
  layer: PictureLayer;
  /** Заменить картинку файла, сохранив положение и размер слоя */
  onReplace: (file: File) => void;
  uploading: boolean;
}

/** Слой-картинка: файл макета или логотип, вписывание и замены цветов. */
export function PictureProperties({
  layer,
  isPicking,
  onPatch,
  onPick,
  onReplace,
  uploading,
}: PicturePropertiesProps) {
  return (
    <>
      <Row>
        <label
          className={fieldStyles.button}
          title="Заменить картинку файла: положение и размер слоя сохранятся. Файл SVG превращается в PNG прямо в браузере"
        >
          <input
            type="file"
            accept="image/*,.svg"
            className={fieldStyles.hiddenInput}
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (file) onReplace(file);
            }}
          />
          {uploading ? 'Загрузка…' : 'Заменить картинку'}
        </label>
        <SelectField
          label="Вписывание"
          title="Как картинка встаёт в рамку слоя: целиком внутри или заполняет её с обрезкой"
          value={layer.fit}
          options={PICTURE_FIT_OPTIONS}
          onChange={(fit) => onPatch({ fit })}
        />
      </Row>

      <ColorReplacements
        rules={layer.colorReplacements}
        isPicking={isPicking}
        onChange={(colorReplacements) => onPatch({ colorReplacements })}
        onPick={onPick}
        sourceLayerId={layer.id}
      />

      {layer.colorReplacements.length > 0 && (
        <p className={fieldStyles.muted}>
          Не забудьте подложить цвета под новые надписи — иначе они сольются с перекрашенным
          макетом.
        </p>
      )}
    </>
  );
}
