'use client';

import { useState } from 'react';

import type { SeriesCopyOptions } from '../../engine/copy-settings';
import { DEFAULT_SERIES_COPY } from '../../engine/copy-settings';
import { HelpText, Section, ToggleField } from '../ToolFields';
import ui from '../editor-ui.module.css';

export interface SeriesToolProps {
  /** Снимков в серии */
  photoCount: number;
  /** Из них обработано */
  editedCount: number;
  disabled: boolean;
  /** Применить настройки текущего снимка к остальным */
  onApplyToAll: (options: SeriesCopyOptions) => void;
}

const OPTION_TITLES = {
  tone: 'Перенести на все фото тон, резкость и виньетку. «Авто» на каждом снимке рассчитается заново',
  crop: 'Перенести на все фото формат кадра — пропорции обрезки. Положение кадра у каждого снимка своё',
  overlays: 'Перенести на все фото надписи и логотипы',
} as const;

/** Блок «Применить ко всем фото»: что из настроек текущего снимка перенести на остальные. */
export function SeriesTool({ photoCount, editedCount, disabled, onApplyToAll }: SeriesToolProps) {
  const [options, setOptions] = useState<SeriesCopyOptions>(DEFAULT_SERIES_COPY);

  return (
    <Section title="Применить ко всем фото">
      {(Object.keys(OPTION_TITLES) as (keyof SeriesCopyOptions)[]).map((key) => (
        <ToggleField
          key={key}
          label={
            key === 'tone'
              ? 'Тон и эффекты'
              : key === 'crop'
                ? 'Формат кадра'
                : 'Надписи и логотипы'
          }
          checked={options[key]}
          disabled={disabled}
          title={OPTION_TITLES[key]}
          onChange={(checked) => setOptions((previous) => ({ ...previous, [key]: checked }))}
        />
      ))}
      <HelpText>
        Размытие, поворот и выравнивание переносятся только вручную — они зависят от снимка.
      </HelpText>
      <button
        type="button"
        className={ui.primaryButton}
        disabled={disabled || !(options.tone || options.crop || options.overlays)}
        title={`Перенести отмеченное с текущего фото на остальные ${photoCount - 1} — у каждого останется своя история правок`}
        onClick={() => onApplyToAll(options)}
      >
        Применить к остальным {photoCount - 1}
      </button>
      <HelpText>
        Обработано {editedCount} из {photoCount} фото.
      </HelpText>
    </Section>
  );
}
