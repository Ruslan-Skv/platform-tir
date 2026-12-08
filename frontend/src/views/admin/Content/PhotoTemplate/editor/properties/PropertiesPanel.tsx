'use client';

import { useState } from 'react';

import { LAYER_TYPE_LABELS } from '@/features/photo-template/document/template-document';
import type { TemplateDocument, TemplateLayer } from '@/features/photo-template/document/types';
import type { Alignment } from '@/features/photo-template/engine/layer-geometry';
import type { TemplateFont } from '@/features/photo-template/lib/photo-template.types';

import { Divider, Panel } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import { CommonProperties, LayerNameField } from './CommonProperties';
import { IconProperties } from './IconProperties';
import { PhotoProperties } from './PhotoProperties';
import { PictureProperties } from './PictureProperties';
import styles from './PropertiesPanel.module.css';
import { ShapeProperties } from './ShapeProperties';
import { TextProperties } from './TextProperties';

export interface PropertiesPanelProps {
  layer: TemplateLayer | null;
  document: TemplateDocument;
  /** Все файлы шрифтов, по которым рисуется шаблон: библиотека и принесённые прежним макетом */
  fontFiles: readonly TemplateFont[];
  /** Пипетка включена: какой-то цвет ждёт клика по холсту */
  picking: boolean;
  onPatch: (id: string, patch: Partial<TemplateLayer>) => void;
  onStartPick: (handler: (color: string) => void, sourceLayerId?: string) => void;
  onAlign: (id: string, alignment: Alignment) => void;
  onOpenIconPicker: () => void;
  onReplacePicture: (file: File) => void;
  uploading: boolean;
}

/** Правая колонка редактора: свойства выделенного слоя или подсказка, если ничего не выделено. */
export function PropertiesPanel({
  layer,
  document,
  fontFiles,
  picking,
  onPatch,
  onStartPick,
  onAlign,
  onOpenIconPicker,
  onReplacePicture,
  uploading,
}: PropertiesPanelProps) {
  // пипетка знает, для какого поля её включили: надпись «Кликните по холсту» — только у него
  const [pickKey, setPickKey] = useState<string | null>(null);

  if (!layer) {
    return (
      <Panel title="Свойства слоя">
        <p className={fieldStyles.muted}>
          Выберите слой в списке слева или кликните по нему на холсте — здесь появятся его
          настройки: содержание и цвет слоя, положение, размер, прозрачность и прочее.
        </p>
      </Panel>
    );
  }

  const shared = {
    isPicking: (key: string) => picking && pickKey === key,
    onPatch: (patch: Partial<TemplateLayer>) => onPatch(layer.id, patch),
    onPick: (key: string, handler: (color: string) => void, sourceLayerId?: string) => {
      setPickKey(key);
      onStartPick(handler, sourceLayerId);
    },
  };

  return (
    <Panel
      title={
        <>
          <span className={styles.typeBadge}>{LAYER_TYPE_LABELS[layer.type]}</span> Свойства слоя
        </>
      }
    >
      {/* Настройки самого слоя — раньше общих: выбрав иконку или фигуру, цвет ищут сразу,
          а не в конце длинной панели, за её краем */}
      <LayerNameField layer={layer} onPatch={shared.onPatch} />

      {layer.type === 'photo' && <PhotoProperties layer={layer} onPatch={shared.onPatch} />}

      {layer.type === 'text' && (
        <TextProperties layer={layer} document={document} fontFiles={fontFiles} {...shared} />
      )}

      {layer.type === 'picture' && (
        <PictureProperties
          layer={layer}
          {...shared}
          onReplace={onReplacePicture}
          uploading={uploading}
        />
      )}

      {layer.type === 'icon' && (
        <IconProperties
          layer={layer}
          document={document}
          {...shared}
          onOpenIconPicker={onOpenIconPicker}
        />
      )}

      {layer.type === 'shape' && <ShapeProperties layer={layer} document={document} {...shared} />}

      <Divider />

      <CommonProperties
        layer={layer}
        {...shared}
        onAlign={(alignment) => onAlign(layer.id, alignment)}
      />
    </Panel>
  );
}
