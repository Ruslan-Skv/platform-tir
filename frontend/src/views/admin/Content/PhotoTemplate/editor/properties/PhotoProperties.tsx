'use client';

import type { PhotoLayer } from '@/features/photo-template/document/types';

import { SelectField } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import { FIT_OPTIONS } from './property-options';

export interface PhotoPropertiesProps {
  layer: PhotoLayer;
  onPatch: (patch: Partial<PhotoLayer>) => void;
}

/** Место под фото: единственный обязательный слой — его нельзя удалить или спрятать. */
export function PhotoProperties({ layer, onPatch }: PhotoPropertiesProps) {
  return (
    <>
      <SelectField
        label="Снимок по умолчанию"
        title="Как снимок встаёт в место под фото при загрузке: заполняет его с обрезкой или вписывается целиком"
        hint="Как снимок встаёт в это место при загрузке. У каждого фото его потом подгоняют кнопкой «Подогнать кадр» в «Наши работы»."
        value={layer.fit}
        options={FIT_OPTIONS}
        onChange={(fit) => onPatch({ fit })}
      />
      <p className={fieldStyles.muted}>
        Снимок виден только внутри этого прямоугольника. Скругление углов превращает его в круг или
        овал, тень и обводка задают рамку вокруг снимка.
      </p>
    </>
  );
}
