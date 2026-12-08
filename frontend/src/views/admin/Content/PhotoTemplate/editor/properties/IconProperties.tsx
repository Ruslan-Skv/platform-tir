'use client';

import { IconGlyph } from '@/features/photo-template/assets/IconGlyph';
import { findIcon } from '@/features/photo-template/assets/icons';
import type { IconLayer, TemplateDocument } from '@/features/photo-template/document/types';

import { ColorField, RangeField, Row, ToggleField } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import { BackdropField } from './BackdropField';
import type { LayerPropertyProps } from './property-types';

export interface IconPropertiesProps extends LayerPropertyProps {
  layer: IconLayer;
  document: TemplateDocument;
  onOpenIconPicker: () => void;
}

/** Слой-иконка из встроенного набора: сама иконка, цвет, заливка и толщина линий. */
export function IconProperties({
  layer,
  document,
  isPicking,
  onPatch,
  onPick,
  onOpenIconPicker,
}: IconPropertiesProps) {
  const icon = findIcon(layer.iconId);
  return (
    <>
      <Row>
        <button
          type="button"
          className={fieldStyles.button}
          style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          title={
            icon
              ? 'Открыть набор иконок и заменить эту на другую'
              : 'Открыть набор иконок и выбрать иконку для слоя'
          }
          onClick={onOpenIconPicker}
        >
          {icon && <IconGlyph icon={icon} size={20} filled={layer.filled} />}
          {icon ? 'Поменять иконку' : 'Выбрать иконку'}
        </button>
        <span className={fieldStyles.muted}>{icon ? icon.name : 'Иконка не выбрана'}</span>
      </Row>

      <ColorField
        label="Цвет"
        title="Цвет линий и заливки иконки. Пипетка берёт цвет с холста — нажмите и кликните по нужному месту"
        value={layer.color}
        onPick={() => onPick('icon', (color) => onPatch({ color }))}
        picking={isPicking('icon')}
        onChange={(color) => onPatch({ color })}
      />

      <ToggleField
        label="Залить контур цветом"
        title="Включено — иконка залита цветом, выключено — только контурные линии"
        checked={layer.filled}
        onChange={(filled) => onPatch({ filled })}
      />
      <RangeField
        label="Толщина линий"
        title="Толщина линий иконки относительно штатной: 100% — как в наборе, больше — жирнее"
        value={layer.strokeScale}
        min={0.25}
        max={4}
        step={0.05}
        unit="%"
        toInputValue={(value) => Math.round(value * 100)}
        fromInputValue={(percent) => percent / 100}
        onChange={(strokeScale) => onPatch({ strokeScale })}
      />
      <p className={fieldStyles.muted}>
        Нужной иконки нет в наборе? Загрузите свой SVG кнопкой «+ Картинка» в списке слоёв.
      </p>

      <BackdropField layer={layer} document={document} onPatch={onPatch} />
    </>
  );
}
