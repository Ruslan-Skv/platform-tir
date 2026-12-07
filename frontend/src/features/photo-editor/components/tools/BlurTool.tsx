'use client';

import { BLUR_MAX_SIZE, BLUR_MIN_SIZE } from '../../model/photo-edit.defaults';
import { type GestureProps, HelpText, RangeField, Section } from '../ToolFields';
import ui from '../editor-ui.module.css';

export interface BlurToolProps extends GestureProps {
  /** Число размытых участков на снимке */
  strokeCount: number;
  disabled: boolean;
  /** Толщина кисти — доля ширины снимка */
  brushSize: number;
  onBrushSize: (size: number) => void;
  onClear: () => void;
}

/** Панель «Размытие участков»: кисть и список того, что уже скрыто. */
export function BlurTool({
  strokeCount,
  disabled,
  brushSize,
  onBrushSize,
  onClear,
  onGestureStart,
  onGestureEnd,
}: BlurToolProps) {
  return (
    <>
      <Section title="Кисть">
        <RangeField
          label="Толщина кисти"
          value={brushSize}
          min={BLUR_MIN_SIZE}
          max={BLUR_MAX_SIZE}
          step={0.005}
          format={(value) => `${Math.round(value * 100)}%`}
          disabled={disabled}
          title="Толщина кисти — процент от ширины снимка. Кисть показана кружком вместо курсора"
          onChange={onBrushSize}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
        <HelpText>
          Проведите кистью по тому, что нужно скрыть: лицу, номеру машины, чужой вещи. Участок
          размывается прямо на снимке — и в готовом кадре.
        </HelpText>
      </Section>
      <Section title="Размытые участки" aside={<span className={ui.help}>{strokeCount}</span>}>
        <button
          type="button"
          className={ui.dangerButton}
          disabled={disabled || strokeCount === 0}
          title="Убрать всё размытие со снимка"
          onClick={onClear}
        >
          Убрать всё размытие
        </button>
        {strokeCount === 0 && <HelpText>Размытых участков пока нет.</HelpText>}
        <HelpText>Отменить последний мазок — Ctrl+Z.</HelpText>
      </Section>
    </>
  );
}
