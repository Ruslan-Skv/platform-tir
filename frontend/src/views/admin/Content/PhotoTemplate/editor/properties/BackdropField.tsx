'use client';

import type { TemplateDocument, TemplateLayer } from '@/features/photo-template/document/types';
import { findBackdropTarget } from '@/features/photo-template/engine/picture-pixels';

import { ColorField, SelectField, SubTitle } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';

const OPTIONS = [
  { value: 'none', label: 'Не закрывать' },
  { value: 'match', label: 'Как вокруг в макете' },
  { value: 'color', label: 'Свой цвет' },
] as const;

export interface BackdropFieldProps {
  layer: TemplateLayer;
  document: TemplateDocument;
  onPatch: (patch: Partial<TemplateLayer>) => void;
}

/**
 * Подложка под слоем: закрашивает его место в картинке-макете ниже (например, старый текст).
 * Показывается, только когда под слоем есть картинка, которую можно почистить.
 */
export function BackdropField({ layer, document, onPatch }: BackdropFieldProps) {
  if (layer.type === 'photo' || layer.type === 'picture') return null;
  const index = document.layers.findIndex((item) => item.id === layer.id);
  if (findBackdropTarget(document.layers, index) === null) return null;

  return (
    <>
      <SubTitle>Подложка под слоем</SubTitle>
      <SelectField
        label="Чем закрыть старое"
        hint="Закрашивает место слоя в картинке-макете, лежащей под ним. «Как вокруг» берёт материала, которого больше всего в этом месте макета."
        value={layer.backdrop.type}
        options={OPTIONS}
        onChange={(type) =>
          onPatch({
            backdrop:
              type === 'match'
                ? { type: 'match' }
                : type === 'color'
                  ? { type: 'color', color: '#ffffff' }
                  : { type: 'none' },
          })
        }
      />
      {layer.backdrop.type === 'color' && (
        <ColorField
          label="Цвет подложки"
          value={layer.backdrop.color}
          onChange={(color) => onPatch({ backdrop: { type: 'color', color } })}
        />
      )}
      {layer.rotation !== 0 && (
        <p className={fieldStyles.muted}>
          У повёрнутого слоя подложка не действует: верните поворот к 0°, чтобы закрыть старое.
        </p>
      )}
    </>
  );
}
