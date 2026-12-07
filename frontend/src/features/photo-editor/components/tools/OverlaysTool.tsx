'use client';

import {
  ChatBubbleBottomCenterTextIcon,
  PhotoIcon,
  PlusIcon,
  TrashIcon,
} from '@heroicons/react/24/outline';

import { useMemo } from 'react';

import {
  type FontWeightOption,
  fontFamilyOptions,
  fontWeightOptions,
} from '@/features/photo-template/assets/font-sources';
import { useTemplateFonts } from '@/features/photo-template/hooks/useTemplateFonts';

import type { Size } from '../../engine/geometry';
import {
  type AlignHorizontal,
  type AlignVertical,
  alignOverlay,
  overlayBox,
  textLines,
} from '../../engine/overlays';
import type { OverlayItem } from '../../model/photo-edit.types';
import {
  ColorField,
  type GestureProps,
  HelpText,
  RangeField,
  Row,
  Section,
  SelectField,
  TextAreaField,
} from '../ToolFields';
import ui from '../editor-ui.module.css';
import styles from './OverlaysTool.module.css';

const WEIGHT_NAMES: Record<number, string> = {
  100: 'Тонкий',
  200: 'Очень светлый',
  300: 'Светлый',
  400: 'Обычный',
  500: 'Средний',
  600: 'Полужирный',
  700: 'Жирный',
  800: 'Очень жирный',
  900: 'Чёрный',
};

const ALIGNMENTS: readonly {
  id: string;
  sign: string;
  horizontal: AlignHorizontal;
  vertical: AlignVertical;
  title: string;
}[] = [
  { id: 'lt', sign: '↖', horizontal: 'left', vertical: 'top', title: 'по левому верхнему углу' },
  { id: 'ct', sign: '↑', horizontal: 'center', vertical: 'top', title: 'по верху по центру' },
  { id: 'rt', sign: '↗', horizontal: 'right', vertical: 'top', title: 'по правому верхнему углу' },
  {
    id: 'lc',
    sign: '←',
    horizontal: 'left',
    vertical: 'middle',
    title: 'по левому краю по центру',
  },
  { id: 'cc', sign: '•', horizontal: 'center', vertical: 'middle', title: 'по центру кадра' },
  {
    id: 'rc',
    sign: '→',
    horizontal: 'right',
    vertical: 'middle',
    title: 'по правому краю по центру',
  },
  { id: 'lb', sign: '↙', horizontal: 'left', vertical: 'bottom', title: 'по левому нижнему углу' },
  { id: 'cb', sign: '↓', horizontal: 'center', vertical: 'bottom', title: 'по низу по центру' },
  {
    id: 'rb',
    sign: '↘',
    horizontal: 'right',
    vertical: 'bottom',
    title: 'по правому нижнему углу',
  },
];

const percent = (value: number): string => `${Math.round(value * 100)}%`;

function styleName(option: FontWeightOption): string {
  const name = WEIGHT_NAMES[option.weight] ?? '';
  return `${option.style === 'italic' ? 'Курсив ' : ''}${name} ${option.weight}`.trim();
}

function overlayLabel(overlay: OverlayItem): string {
  if (overlay.type === 'logo') return 'Логотип';
  const first = textLines(overlay)
    .find((line) => line.trim() !== '')
    ?.trim();
  return first ? (first.length > 28 ? `${first.slice(0, 28)}…` : first) : 'Пустая надпись';
}

export interface OverlaysToolProps extends GestureProps {
  overlays: readonly OverlayItem[];
  selectedId: string | null;
  disabled: boolean;
  /** Размер готового кадра превью, px — по нему считаются пропорции для выравнивания */
  frame: Size;
  onSelect: (id: string | null) => void;
  onAddText: () => void;
  /** null — добавить новый логотип, иначе — заменить картинку у заданного */
  onLogoFile: (id: string | null, file: File) => Promise<void>;
  /** Разовая правка выделенной надписи — сразу в историю */
  onChange: (id: string, patch: Partial<OverlayItem>) => void;
  /** Правка во время набора текста или движения ползунка */
  onDraft: (id: string, patch: Partial<OverlayItem>) => void;
  onRemove: (id: string) => void;
}

/** Панель «Надписи и логотип»: список надписей и свойства выделенной. */
export function OverlaysTool({
  overlays,
  selectedId,
  disabled,
  frame,
  onSelect,
  onAddText,
  onLogoFile,
  onChange,
  onDraft,
  onRemove,
  onGestureStart,
  onGestureEnd,
}: OverlaysToolProps) {
  const fonts = useTemplateFonts();
  const families = useMemo(
    () => fontFamilyOptions(fonts.files).map((family) => ({ value: family, label: family })),
    [fonts.files]
  );
  const selected = overlays.find((overlay) => overlay.id === selectedId) ?? null;
  const styleOptions = useMemo(
    () =>
      selected?.type === 'text'
        ? fontWeightOptions(selected.fontFamily, fonts.files).map((option) => ({
            value: `${option.weight}|${option.style}`,
            label: styleName(option),
          }))
        : [],
    [selected, fonts.files]
  );

  const pickStyle = (value: string): void => {
    if (!selected || selected.type !== 'text') return;
    const [weight, style] = value.split('|');
    onChange(selected.id, { fontWeight: Number(weight), italic: style === 'italic' });
  };

  const align = (horizontal: AlignHorizontal, vertical: AlignVertical): void => {
    if (!selected || frame.width <= 0 || frame.height <= 0) return;
    const box = overlayBox(selected, frame.width, frame.height);
    const aligned = alignOverlay(
      selected,
      { width: box.width / frame.width, height: box.height / frame.height },
      horizontal,
      vertical
    );
    onChange(selected.id, { x: aligned.x, y: aligned.y });
  };

  const logoInput = (id: string | null) => (
    <input
      type="file"
      accept="image/png,image/jpeg,image/webp,image/svg+xml"
      className={ui.hiddenInput}
      onChange={(event) => {
        const file = event.target.files?.[0];
        event.target.value = '';
        if (file) void onLogoFile(id, file);
      }}
    />
  );

  return (
    <>
      <Section title="Надписи и логотипы">
        <Row>
          <button
            type="button"
            className={ui.button}
            disabled={disabled}
            title="Добавить на кадр текстовую надпись — подпись, телефон, адрес сайта"
            onClick={onAddText}
          >
            <PlusIcon className={ui.icon} aria-hidden />
            Текст
          </button>
          <label
            className={ui.button}
            title="Добавить на кадр логотип картинкой — лучше PNG с прозрачным фоном"
          >
            <PlusIcon className={ui.icon} aria-hidden />
            Логотип
            {logoInput(null)}
          </label>
        </Row>
        {overlays.length === 0 ? (
          <HelpText>Надписей пока нет. Добавьте текст или логотип.</HelpText>
        ) : (
          <ul className={styles.list}>
            {overlays.map((overlay) => {
              const active = overlay.id === selectedId;
              return (
                <li key={overlay.id} className={styles.item}>
                  <button
                    type="button"
                    className={active ? `${styles.pick} ${styles.pickActive}` : styles.pick}
                    aria-pressed={active}
                    title={`Выделить: ${overlayLabel(overlay)}. Свойства появятся ниже, на фото — рамка для перетаскивания`}
                    onClick={() => onSelect(overlay.id)}
                  >
                    {overlay.type === 'logo' ? (
                      <PhotoIcon className={ui.icon} aria-hidden />
                    ) : (
                      <ChatBubbleBottomCenterTextIcon className={ui.icon} aria-hidden />
                    )}
                    <span className={styles.name}>{overlayLabel(overlay)}</span>
                  </button>
                  <button
                    type="button"
                    className={ui.iconButton}
                    disabled={disabled}
                    title="Удалить надпись с кадра"
                    aria-label={`Удалить: ${overlayLabel(overlay)}`}
                    onClick={() => onRemove(overlay.id)}
                  >
                    <TrashIcon className={ui.icon} aria-hidden />
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </Section>

      {selected?.type === 'text' && (
        <>
          <Section title="Текст">
            <TextAreaField
              label="Текст надписи"
              value={selected.text}
              rows={3}
              title="Текст надписи. Enter — новая строка. Правка попадает в историю, когда поле теряет фокус"
              onChange={(text) => onDraft(selected.id, { text })}
              onBlur={onGestureEnd}
            />
            <SelectField
              label="Шрифт"
              value={selected.fontFamily}
              options={families}
              title="Шрифт надписи — из библиотеки шаблонов"
              onChange={(fontFamily) => onChange(selected.id, { fontFamily })}
            />
            <SelectField
              label="Начертание"
              value={`${selected.fontWeight}|${selected.italic ? 'italic' : 'normal'}`}
              options={styleOptions}
              title="Начертание: насыщенность и курсив. Набор зависит от шрифта"
              onChange={pickStyle}
            />
            <RangeField
              label="Размер"
              value={selected.size}
              min={0.01}
              max={0.25}
              step={0.001}
              format={percent}
              title="Размер шрифта — процент от ширины кадра"
              onChange={(size) => onDraft(selected.id, { size })}
              onGestureStart={onGestureStart}
              onGestureEnd={onGestureEnd}
            />
            <ColorField
              label="Цвет"
              value={selected.color}
              title="Цвет текста"
              onChange={(color) => onChange(selected.id, { color })}
            />
          </Section>
        </>
      )}

      {selected?.type === 'logo' && (
        <Section title="Логотип">
          <label className={ui.button} title="Заменить картинку логотипа другой">
            <PhotoIcon className={ui.icon} aria-hidden />
            Заменить картинку
            {logoInput(selected.id)}
          </label>
          <RangeField
            label="Ширина"
            value={selected.width}
            min={0.03}
            max={0.9}
            step={0.005}
            format={percent}
            title="Ширина логотипа — процент от ширины кадра"
            onChange={(width) => onDraft(selected.id, { width })}
            onGestureStart={onGestureStart}
            onGestureEnd={onGestureEnd}
          />
        </Section>
      )}

      {selected && (
        <>
          <Section title="Вид">
            <RangeField
              label="Прозрачность"
              value={selected.opacity}
              min={0}
              max={1}
              step={0.01}
              format={percent}
              title="Прозрачность: 100% — совсем непрозрачный"
              onChange={(opacity) => onDraft(selected.id, { opacity })}
              onGestureStart={onGestureStart}
              onGestureEnd={onGestureEnd}
            />
            {selected.type === 'text' && (
              <RangeField
                label="Тень"
                value={selected.shadow}
                min={0}
                max={1}
                step={0.01}
                format={percent}
                title="Тень под текстом: отделяет надпись от пёстрого фона"
                onChange={(shadow) => onDraft(selected.id, { shadow })}
                onGestureStart={onGestureStart}
                onGestureEnd={onGestureEnd}
              />
            )}
          </Section>
          <Section title="Положение">
            <div className={styles.alignGrid} role="group" aria-label="Выровнять по кадру">
              {ALIGNMENTS.map((item) => (
                <button
                  key={item.id}
                  type="button"
                  className={styles.alignButton}
                  disabled={disabled}
                  title={`Выровнять ${item.title}`}
                  onClick={() => align(item.horizontal, item.vertical)}
                >
                  <span aria-hidden>{item.sign}</span>
                </button>
              ))}
            </div>
            <HelpText>
              Или перетащите надпись прямо на фото; за углы рамки меняется размер.
            </HelpText>
          </Section>
        </>
      )}
    </>
  );
}
