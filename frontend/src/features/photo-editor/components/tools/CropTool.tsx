'use client';

import {
  ArrowUturnLeftIcon,
  ArrowUturnRightIcon,
  ArrowsRightLeftIcon,
  ArrowsUpDownIcon,
} from '@heroicons/react/24/outline';

import type { Size } from '../../engine/geometry';
import { CROP_FORMATS, cropFormat } from '../../model/photo-edit.defaults';
import type { CropFormatId, PhotoEdit } from '../../model/photo-edit.types';
import { type GestureProps, HelpText, RangeField, Row, Section, SelectField } from '../ToolFields';
import ui from '../editor-ui.module.css';

export interface CropToolProps extends GestureProps {
  edit: PhotoEdit;
  disabled: boolean;
  /** Наибольший наклон, возможный для пропорций этого снимка, градусов */
  straightenLimit: number;
  format: CropFormatId;
  /** Рамка не выбрана — формата шаблона нет в списке */
  hasTemplate: boolean;
  /** Готовый кадр в пикселях исходника */
  frame: Size;
  onFormatChange: (format: CropFormatId) => void;
  onRotate: (direction: 1 | -1) => void;
  onFlip: (axis: 'x' | 'y') => void;
  /** Наклон во время движения ползунка */
  onStraighten: (degrees: number) => void;
  /** Вернуть весь снимок: без наклона и обрезки */
  onReset: () => void;
}

/** Панель «Кадр и геометрия»: поворот, отражение, выравнивание горизонта и формат кадра. */
export function CropTool({
  edit,
  disabled,
  straightenLimit,
  format,
  hasTemplate,
  frame,
  onFormatChange,
  onRotate,
  onFlip,
  onStraighten,
  onReset,
  onGestureStart,
  onGestureEnd,
}: CropToolProps) {
  const options = CROP_FORMATS.filter((item) => item.id !== 'template' || hasTemplate).map(
    (item) => ({ value: item.id, label: item.label })
  );
  const untouched = edit.crop === null && edit.straighten === 0;

  return (
    <>
      <Section title="Поворот и отражение">
        <Row>
          <button
            type="button"
            className={ui.button}
            disabled={disabled}
            title="Повернуть снимок на 90° против часовой стрелки. Кадр и размытие останутся на своём месте"
            onClick={() => onRotate(-1)}
          >
            <ArrowUturnLeftIcon className={ui.icon} aria-hidden />
            Влево 90°
          </button>
          <button
            type="button"
            className={ui.button}
            disabled={disabled}
            title="Повернуть снимок на 90° по часовой стрелке. Кадр и размытие останутся на своём месте"
            onClick={() => onRotate(1)}
          >
            <ArrowUturnRightIcon className={ui.icon} aria-hidden />
            Вправо 90°
          </button>
          <button
            type="button"
            className={ui.button}
            disabled={disabled}
            title="Отразить снимок слева направо, как в зеркале"
            aria-pressed={edit.flipX}
            onClick={() => onFlip('x')}
          >
            <ArrowsRightLeftIcon className={ui.icon} aria-hidden />
            По горизонтали
          </button>
          <button
            type="button"
            className={ui.button}
            disabled={disabled}
            title="Отразить снимок сверху вниз"
            aria-pressed={edit.flipY}
            onClick={() => onFlip('y')}
          >
            <ArrowsUpDownIcon className={ui.icon} aria-hidden />
            По вертикали
          </button>
        </Row>
        {(edit.flipX || edit.flipY) && (
          <HelpText>Снимок отражён — нажмите ещё раз, чтобы вернуть.</HelpText>
        )}
      </Section>

      <Section title="Выравнивание горизонта">
        <RangeField
          label="Наклон"
          value={edit.straighten}
          min={-straightenLimit}
          max={straightenLimit}
          step={0.1}
          format={(value) => `${value > 0 ? '+' : ''}${value.toFixed(1)}°`}
          disabled={disabled || straightenLimit === 0}
          title="Наклон: поверните снимок на небольшой угол, чтобы выровнять горизонт. Пустые углы срежутся сами"
          onChange={onStraighten}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
        <HelpText>
          {straightenLimit === 0
            ? 'У снимка с такими пропорциями выравнивание недоступно.'
            : 'Совместите линии сетки на кадре с горизонтом или стенами — кадр пересчитается сам.'}
        </HelpText>
      </Section>

      <Section title="Формат кадра">
        <SelectField<CropFormatId>
          label="Пропорции"
          value={format}
          options={options}
          disabled={disabled}
          title={cropFormat(format).hint}
          onChange={onFormatChange}
        />
        <HelpText>
          Готовый кадр: {Math.round(frame.width)} × {Math.round(frame.height)} px
        </HelpText>
        <HelpText>Рамку кадра на снимке можно двигать и растягивать за ручки.</HelpText>
      </Section>

      <Section title="">
        <button
          type="button"
          className={ui.button}
          disabled={disabled || untouched}
          title="Вернуть весь снимок: снять обрезку и наклон"
          onClick={onReset}
        >
          Сбросить кадр
        </button>
      </Section>
    </>
  );
}
