'use client';

import type { ShapeLayer, TemplateDocument } from '@/features/photo-template/document/types';

import { ColorField, Divider, NumberField, SelectField } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import { BackdropField } from './BackdropField';
import { FILL_OPTIONS, SHAPE_OPTIONS } from './property-options';
import type { LayerPropertyProps } from './property-types';

export interface ShapePropertiesProps extends LayerPropertyProps {
  layer: ShapeLayer;
  document: TemplateDocument;
}

/** Слой-фигура: вид (прямоугольник, круг, линия) и заливка — цвет, градиент или ничего. */
export function ShapeProperties({
  layer,
  document,
  isPicking,
  onPatch,
  onPick,
}: ShapePropertiesProps) {
  const { fill } = layer;
  return (
    <>
      <SelectField
        label="Фигура"
        title="Вид фигуры: прямоугольник, круг или линия. У круга и линии скругление углов не используется"
        value={layer.shape}
        options={SHAPE_OPTIONS}
        onChange={(shape) => onPatch({ shape })}
      />

      <Divider />

      <SelectField
        label="Заливка"
        title="Чем закрашена фигура: сплошным цветом, градиентом или ничего. Линия без заливки не видна"
        value={fill.type}
        options={FILL_OPTIONS}
        onChange={(type) =>
          onPatch({
            fill:
              type === 'gradient'
                ? { type, from: '#ffffff', to: '#111827', angle: 90 }
                : type === 'none'
                  ? { type }
                  : { type, color: '#111827' },
          })
        }
      />

      {fill.type === 'color' && (
        <ColorField
          label="Цвет"
          value={fill.color}
          onPick={() => onPick('fill', (color) => onPatch({ fill: { type: 'color', color } }))}
          picking={isPicking('fill')}
          onChange={(color) => onPatch({ fill: { type: 'color', color } })}
        />
      )}

      {fill.type === 'gradient' && (
        <>
          {/* два цвета с пипетками рядом не помещаются в узкой панели — столбиком */}
          <div className={fieldStyles.stack}>
            <ColorField
              label="От"
              value={fill.from}
              onPick={() => onPick('fillFrom', (from) => onPatch({ fill: { ...fill, from } }))}
              picking={isPicking('fillFrom')}
              onChange={(from) => onPatch({ fill: { ...fill, from } })}
            />
            <ColorField
              label="До"
              value={fill.to}
              onPick={() => onPick('fillTo', (to) => onPatch({ fill: { ...fill, to } }))}
              picking={isPicking('fillTo')}
              onChange={(to) => onPatch({ fill: { ...fill, to } })}
            />
            <NumberField
              label="Угол, °"
              value={fill.angle}
              min={-360}
              max={360}
              onCommit={(angle) => onPatch({ fill: { ...fill, angle } })}
            />
          </div>
          <p className={fieldStyles.muted}>0° — снизу вверх, 90° — слева направо.</p>
        </>
      )}

      {layer.shape === 'line' && fill.type === 'none' && (
        <p className={fieldStyles.muted}>Линия без заливки не видна: выберите цвет или градиент.</p>
      )}

      <BackdropField layer={layer} document={document} onPatch={onPatch} />
    </>
  );
}
