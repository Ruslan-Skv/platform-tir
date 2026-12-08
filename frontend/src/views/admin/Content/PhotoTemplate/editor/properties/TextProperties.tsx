'use client';

import { fontWeightOptions } from '@/features/photo-template/assets/font-sources';
import type { TemplateDocument, TextLayer } from '@/features/photo-template/document/types';
import type { TemplateFont } from '@/features/photo-template/lib/photo-template.types';

import {
  ColorField,
  NumberField,
  Row,
  SelectField,
  SubTitle,
  TextAreaField,
  ToggleField,
} from '../fields/EditorFields';
import { BackdropField } from './BackdropField';
import { FontPicker } from './FontPicker';
import { TEXT_ALIGN_OPTIONS, TEXT_VALIGN_OPTIONS, weightLabel } from './property-options';
import type { LayerPropertyProps } from './property-types';

export interface TextPropertiesProps extends LayerPropertyProps {
  layer: TextLayer;
  document: TemplateDocument;
  fontFiles: readonly TemplateFont[];
}

/** Текстовый слой: содержание, шрифт, начертание, интервалы, цвет, выравнивание. */
export function TextProperties({
  layer,
  document,
  fontFiles,
  isPicking,
  onPatch,
  onPick,
}: TextPropertiesProps) {
  const current = `${layer.fontWeight}|${layer.italic ? 'italic' : 'normal'}`;
  const styleOptions = fontWeightOptions(layer.fontFamily, fontFiles).map((option) => ({
    value: `${option.weight}|${option.style}`,
    label: weightLabel(option.weight, option.style === 'italic'),
  }));
  // начертание может остаться от удалённого файла — оставляем его в списке, чтобы не подменять молча
  if (!styleOptions.some((option) => option.value === current)) {
    styleOptions.push({
      value: current,
      label: `${weightLabel(layer.fontWeight, layer.italic)} (нет файла)`,
    });
  }

  return (
    <>
      <TextAreaField
        label="Текст"
        value={layer.text}
        rows={3}
        multiline={layer.multiline}
        title="Текст слоя. Enter переносит строку, если включён перенос; выключен — Enter завершает правку. Щелчок мимо поля сохраняет правку"
        onChange={(text) => onPatch({ text })}
      />

      <FontPicker
        value={layer.fontFamily}
        files={fontFiles}
        onChange={(fontFamily) => {
          // у нового семейства может не быть выбранной насыщенности — берём ближайшую из его файлов
          const available = fontWeightOptions(fontFamily, fontFiles);
          const same = available.find(
            (option) =>
              option.weight === layer.fontWeight &&
              option.style === (layer.italic ? 'italic' : 'normal')
          );
          const nearest = available.reduce(
            (best, option) =>
              Math.abs(option.weight - layer.fontWeight) < Math.abs(best.weight - layer.fontWeight)
                ? option
                : best,
            available[0]
          );
          onPatch(
            same || !nearest
              ? { fontFamily }
              : { fontFamily, fontWeight: nearest.weight, italic: nearest.style === 'italic' }
          );
        }}
      />

      <Row>
        <SelectField
          label="Начертание"
          title="Насыщенность и курсив. В списке только те начертания, файлы которых есть для выбранного шрифта"
          value={current}
          options={styleOptions}
          onChange={(value) => {
            const [weight, style] = value.split('|');
            onPatch({ fontWeight: Number(weight), italic: style === 'italic' });
          }}
        />
        <NumberField
          label="Размер"
          title="Размер шрифта, px макета"
          value={Math.round(layer.fontSize)}
          min={1}
          onCommit={(fontSize) => onPatch({ fontSize })}
        />
      </Row>

      <Row>
        <NumberField
          label="Между буквами"
          title="Дополнительный интервал между буквами, px макета: больше 0 — разрядка, меньше 0 — плотнее"
          value={Math.round(layer.letterSpacing)}
          step={0.5}
          onCommit={(letterSpacing) => onPatch({ letterSpacing })}
        />
        <NumberField
          label="Между строками"
          title="Межстрочный интервал — множитель к размеру шрифта: 1.2 — обычный, больше — свободнее"
          value={layer.lineHeight}
          min={0.5}
          max={4}
          step={0.05}
          onCommit={(lineHeight) => onPatch({ lineHeight })}
        />
      </Row>

      <ColorField
        label="Цвет текста"
        title="Цвет текста. Пипетка берёт цвет с холста — нажмите и кликните по нужному месту"
        value={layer.color}
        onPick={() => onPick('text', (color) => onPatch({ color }))}
        picking={isPicking('text')}
        onChange={(color) => onPatch({ color })}
      />

      <Row>
        <SelectField
          label="По горизонтали"
          title="Выравнивание текста внутри слоя по горизонтали"
          value={layer.align}
          options={TEXT_ALIGN_OPTIONS}
          onChange={(align) => onPatch({ align })}
        />
        <SelectField
          label="По вертикали"
          title="Положение текста внутри слоя по вертикали"
          value={layer.vAlign}
          options={TEXT_VALIGN_OPTIONS}
          onChange={(vAlign) => onPatch({ vAlign })}
        />
      </Row>

      <SubTitle>Оформление</SubTitle>
      <ToggleField
        label="Подчёркивание"
        title="Подчеркнуть текст линией"
        checked={layer.underline}
        onChange={(underline) => onPatch({ underline })}
      />
      <ToggleField
        label="Переносить строки"
        title="Переносить длинный текст на несколько строк внутри слоя. Выключено — текст в одну строку"
        checked={layer.multiline}
        onChange={(multiline) => onPatch({ multiline })}
      />
      <ToggleField
        label="Уменьшать шрифт, если текст не влезает"
        title="Автоуменьшение: если текст не помещается в слой, шрифт уменьшается. Выключено — лишнее обрезается границами слоя"
        checked={layer.autoFit}
        onChange={(autoFit) => onPatch({ autoFit })}
      />

      <BackdropField layer={layer} document={document} onPatch={onPatch} />
    </>
  );
}
