'use client';

import type { ToneLevels } from '../../engine/tone';
import { MONO_SATURATION } from '../../model/photo-edit.defaults';
import type { PhotoTone } from '../../model/photo-edit.types';
import { TONE_PRESETS, type TonePresetId } from '../../model/presets';
import { type GestureProps, HelpText, RangeField, Section, ToggleField } from '../ToolFields';
import ui from '../editor-ui.module.css';

export interface ToneToolProps extends GestureProps {
  tone: PhotoTone;
  sharpen: number;
  vignette: number;
  /** Автоматические уровни, рассчитанные по снимку */
  autoLevels: ToneLevels | null;
  disabled: boolean;
  /** Пресет, который сейчас совпадает с тоном */
  preset: TonePresetId | null;
  onPreset: (id: TonePresetId) => void;
  /** Правка тона во время движения ползунка */
  onTone: (patch: Partial<PhotoTone>) => void;
  onSharpen: (value: number) => void;
  onVignette: (value: number) => void;
  onAutoToggle: (checked: boolean) => void;
  onReset: () => void;
}

const signed = (value: number): string => (value > 0 ? `+${value}` : String(value));
const percent = (value: number): string => `${Math.round(value * 100)}%`;
const mono = (tone: PhotoTone): boolean => tone.saturation <= MONO_SATURATION;

/** Панель «Свет, цвет и фильтры»: пресеты, тон, уровни, резкость и виньетка. */
export function ToneTool({
  tone,
  sharpen,
  vignette,
  autoLevels,
  disabled,
  preset,
  onPreset,
  onTone,
  onSharpen,
  onVignette,
  onAutoToggle,
  onReset,
  onGestureStart,
  onGestureEnd,
}: ToneToolProps) {
  const defaultTone = tone.auto === false;
  const untouched =
    defaultTone &&
    tone.exposure === 0 &&
    tone.contrast === 0 &&
    tone.saturation === 0 &&
    tone.warmth === 0 &&
    tone.shadows === 0 &&
    tone.highlights === 0 &&
    sharpen === 0 &&
    vignette === 0;

  return (
    <>
      <Section
        title="Пресеты"
        aside={
          <button
            type="button"
            className={`${ui.button} ${ui.chip}`}
            disabled={disabled || untouched}
            title="Снять обработку тона: вернуть исходные свет, цвет, резкость и виньетку"
            onClick={onReset}
          >
            Сбросить
          </button>
        }
      >
        <div className={ui.chipGrid}>
          {TONE_PRESETS.map((item) => (
            <button
              key={item.id}
              type="button"
              className={`${ui.button} ${ui.chip} ${preset === item.id ? ui.buttonOn : ''}`}
              aria-pressed={preset === item.id}
              disabled={disabled}
              title={item.hint}
              onClick={() => onPreset(item.id)}
            >
              {item.label}
            </button>
          ))}
        </div>
      </Section>

      <Section title="Свет и цвет">
        <RangeField
          label="Экспозиция"
          value={tone.exposure}
          min={-100}
          max={100}
          format={signed}
          disabled={disabled}
          title="Экспозиция: светлее или темнее весь снимок"
          onChange={(value) => onTone({ exposure: value })}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
        <RangeField
          label="Контраст"
          value={tone.contrast}
          min={-100}
          max={100}
          format={signed}
          disabled={disabled}
          title="Контраст: разница между светлыми и тёмными участками"
          onChange={(value) => onTone({ contrast: value })}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
        <RangeField
          label="Насыщенность"
          value={tone.saturation}
          min={-100}
          max={100}
          format={(value) => (value <= MONO_SATURATION ? 'ч/б' : signed(value))}
          disabled={disabled}
          title="Насыщенность: ярче или спокойнее цвет. При −100 снимок становится чёрно-белым"
          onChange={(value) => onTone({ saturation: value })}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
        <RangeField
          label="Теплота"
          value={tone.warmth}
          min={-100}
          max={100}
          format={signed}
          disabled={disabled || mono(tone)}
          title="Теплота: тёплые (желтоватые) или холодные (голубоватые) тона"
          onChange={(value) => onTone({ warmth: value })}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
        {mono(tone) && <HelpText>Снимок чёрно-белый — теплота не действует.</HelpText>}
      </Section>

      <Section title="Тени и света">
        <ToggleField
          label="Авто: по самому снимку"
          checked={tone.auto}
          disabled={disabled}
          title="Автоматические уровни: чёрная и белая точки рассчитываются по гистограмме снимка. Такой же расчёт переносится на все фото серии"
          onChange={onAutoToggle}
        />
        {tone.auto ? (
          <HelpText>
            {autoLevels
              ? `Чёрная точка ${Math.round(autoLevels.black * 100)}% · белая ${Math.round(autoLevels.white * 100)}%. Отключите «Авто», чтобы править вручную.`
              : 'Точки рассчитываются по снимку…'}
          </HelpText>
        ) : (
          <>
            <RangeField
              label="Глубина теней"
              value={tone.shadows}
              min={0}
              max={25}
              format={(value) => `${value}%`}
              disabled={disabled}
              title="Глубина теней: насколько темнее становится чёрный цвет"
              onChange={(value) => onTone({ shadows: value })}
              onGestureStart={onGestureStart}
              onGestureEnd={onGestureEnd}
            />
            <RangeField
              label="Яркость светов"
              value={tone.highlights}
              min={0}
              max={25}
              format={(value) => `${value}%`}
              disabled={disabled}
              title="Яркость светов: насколько светлее становится белый цвет"
              onChange={(value) => onTone({ highlights: value })}
              onGestureStart={onGestureStart}
              onGestureEnd={onGestureEnd}
            />
          </>
        )}
      </Section>

      <Section title="Эффекты">
        <RangeField
          label="Резкость"
          value={sharpen}
          min={0}
          max={100}
          format={percent}
          disabled={disabled}
          title="Резкость: подчёркивает контуры и детали. Слишком сильная даёт ореолы"
          onChange={onSharpen}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
        <RangeField
          label="Виньетка"
          value={vignette}
          min={0}
          max={100}
          format={percent}
          disabled={disabled}
          title="Виньетка: лёгкое затемнение краёв кадра, взгляд уходит к центру"
          onChange={onVignette}
          onGestureStart={onGestureStart}
          onGestureEnd={onGestureEnd}
        />
      </Section>
    </>
  );
}
