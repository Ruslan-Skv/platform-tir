'use client';

import { parseShadowColor, toShadowColor } from '@/features/photo-template/editor/shadow-color';

import {
  ColorField,
  Divider,
  NumberField,
  RangeField,
  Row,
  SelectField,
  TextField,
  ToggleField,
} from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import { ALIGN_OPTIONS, BLEND_OPTIONS } from './property-options';
import type { CommonPropertiesProps } from './property-types';

/** Начальные значения, когда обводку или тень только что включили. */
const NEW_STROKE = { color: '#111827', width: 8 };
const NEW_SHADOW = { color: 'rgba(0, 0, 0, 0.35)', blur: 40, offsetX: 0, offsetY: 20 };

/** Название слоя — в самом верху панели: сразу видно, какой слой выделен. */
export function LayerNameField({
  layer,
  onPatch,
}: Pick<CommonPropertiesProps, 'layer' | 'onPatch'>) {
  return (
    <TextField label="Название слоя" value={layer.name} onChange={(name) => onPatch({ name })} />
  );
}

/** Что есть у любого слоя: положение, размер, поворот, прозрачность, обводка, тень, наложение. */
export function CommonProperties({
  layer,
  isPicking,
  onPatch,
  onPick,
  onAlign,
}: CommonPropertiesProps) {
  const isPhoto = layer.type === 'photo';
  const isLine = layer.type === 'shape' && layer.shape === 'line';
  const isEllipse = layer.type === 'shape' && layer.shape === 'ellipse';
  const stroke = layer.stroke;
  const shadow = layer.shadow;
  // цвет тени хранится одной строкой rgba: цвет и плотность правим по отдельности
  const shadowParts = parseShadowColor(shadow?.color ?? NEW_SHADOW.color);

  return (
    <>
      <Row>
        <NumberField
          label="X"
          value={Math.round(layer.x)}
          title="Расстояние от левого края холста до слоя, px макета"
          onCommit={(x) => onPatch({ x })}
        />
        <NumberField
          label="Y"
          value={Math.round(layer.y)}
          title="Расстояние от верхнего края холста до слоя, px макета"
          onCommit={(y) => onPatch({ y })}
        />
        <NumberField
          label="Ширина"
          title="Ширина слоя, px макета"
          value={Math.round(layer.width)}
          min={1}
          onCommit={(width) => onPatch({ width })}
        />
        <NumberField
          label="Высота"
          title="Высота слоя, px макета"
          value={Math.round(layer.height)}
          min={1}
          onCommit={(height) => onPatch({ height })}
        />
      </Row>

      <Row>
        <NumberField
          label="Поворот, °"
          title="Поворот слоя вокруг его центра, градусы по часовой стрелке"
          value={Math.round(layer.rotation)}
          min={-360}
          max={360}
          onCommit={(rotation) => onPatch({ rotation })}
        />
        <RangeField
          label="Прозрачность"
          title="Прозрачность слоя: 100% — полностью непрозрачный, 0% — невидимый"
          value={Math.round(layer.opacity * 100)}
          min={0}
          max={100}
          unit="%"
          disabled={isPhoto}
          onChange={(value) => onPatch({ opacity: value / 100 })}
        />
      </Row>

      <div className={fieldStyles.panelAside}>
        {ALIGN_OPTIONS.map((option) => (
          <button
            key={option.value}
            type="button"
            className={fieldStyles.iconButton}
            title={option.title}
            aria-label={option.title}
            onClick={() => onAlign(option.value)}
          >
            {option.label}
          </button>
        ))}
      </div>

      {!isLine && !isEllipse && (
        <NumberField
          label="Скругление углов"
          title="Радиус скругления углов, px макета. У места под фото большой радиус даёт круг или овал"
          value={Math.round(layer.cornerRadius)}
          min={0}
          max={Math.round(Math.min(layer.width, layer.height) / 2)}
          onCommit={(cornerRadius) => onPatch({ cornerRadius })}
        />
      )}

      {(isPhoto || layer.type === 'picture' || (layer.type === 'shape' && !isLine)) && (
        <>
          <Divider />
          <ToggleField
            label="Обводка"
            title="Обводка: рамка по контуру слоя. Включите, чтобы задать её цвет и толщину"
            checked={stroke !== null}
            onChange={(on) => onPatch({ stroke: on ? NEW_STROKE : null })}
          />
          {stroke && (
            <Row>
              <ColorField
                label="Цвет обводки"
                value={stroke.color}
                onChange={(color) => onPatch({ stroke: { ...stroke, color } })}
              />
              <NumberField
                label="Толщина"
                title="Толщина обводки, px макета"
                value={Math.round(stroke.width)}
                min={1}
                max={200}
                onCommit={(width) => onPatch({ stroke: { ...stroke, width } })}
              />
            </Row>
          )}
        </>
      )}

      <Divider />
      <ToggleField
        label="Тень"
        title="Тень: мягкая тень под слоем. Включите, чтобы задать цвет, плотность, размытие и сдвиг"
        checked={shadow !== null}
        onChange={(on) => onPatch({ shadow: on ? NEW_SHADOW : null })}
      />
      {shadow && (
        <>
          {/* цвет с пипеткой и ползунок рядом не помещаются в узкой панели — столбиком */}
          <div className={fieldStyles.stack}>
            <ColorField
              label="Цвет тени"
              value={shadowParts.color}
              onPick={() =>
                onPick('shadow', (color) =>
                  onPatch({ shadow: { ...shadow, color: toShadowColor(color, shadowParts.alpha) } })
                )
              }
              picking={isPicking('shadow')}
              onChange={(color) =>
                onPatch({ shadow: { ...shadow, color: toShadowColor(color, shadowParts.alpha) } })
              }
            />
            <RangeField
              label="Плотность"
              value={Math.round(shadowParts.alpha * 100)}
              min={0}
              max={100}
              unit="%"
              onChange={(value) =>
                onPatch({
                  shadow: { ...shadow, color: toShadowColor(shadowParts.color, value / 100) },
                })
              }
            />
          </div>
          <Row>
            <NumberField
              label="Размытие"
              title="Размытие тени, px макета"
              value={Math.round(shadow.blur)}
              min={0}
              onCommit={(blur) => onPatch({ shadow: { ...shadow, blur } })}
            />
            <NumberField
              label="Сдвиг X"
              title="Смещение тени вправо, px макета"
              value={Math.round(shadow.offsetX)}
              onCommit={(offsetX) => onPatch({ shadow: { ...shadow, offsetX } })}
            />
            <NumberField
              label="Сдвиг Y"
              title="Смещение тени вниз, px макета"
              value={Math.round(shadow.offsetY)}
              onCommit={(offsetY) => onPatch({ shadow: { ...shadow, offsetY } })}
            />
          </Row>
        </>
      )}

      {!isPhoto && (
        <SelectField
          label="Режим наложения"
          hint="Как слой смешивается с тем, что под ним."
          value={layer.blend}
          options={BLEND_OPTIONS}
          onChange={(blend) => onPatch({ blend })}
        />
      )}
    </>
  );
}
