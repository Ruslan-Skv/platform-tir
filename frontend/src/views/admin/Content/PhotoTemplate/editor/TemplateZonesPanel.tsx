'use client';

import { type ChangeEvent, useRef } from 'react';

import { TEXT_FONT_WEIGHTS } from '@/features/photo-template/lib/photo-template-config';
import type {
  PhotoTemplateConfig,
  TemplateZonePatch,
  TextAlign,
  TextVAlign,
} from '@/features/photo-template/lib/photo-template.types';

import styles from './PhotoTemplatePage.module.css';
import {
  ColorField,
  Field,
  NumberField,
  Panel,
  Row,
  SelectField,
  ToggleField,
} from './TemplateFields';

export interface TemplateZonesPanelProps {
  config: PhotoTemplateConfig;
  selectedZoneId: string | null;
  disabled: boolean;
  fontFamilies: string[];
  uploadingZoneId: string | null;
  onSelect: (id: string | null) => void;
  onAddText: () => void;
  onAddImage: () => void;
  onChange: (id: string, patch: TemplateZonePatch) => void;
  onRemove: (id: string) => void;
  onMove: (id: string, direction: -1 | 1) => void;
  onUploadImage: (id: string, file: File) => void;
}

const ALIGN_OPTIONS: ReadonlyArray<{ value: TextAlign; label: string }> = [
  { value: 'left', label: 'По левому краю' },
  { value: 'center', label: 'По центру' },
  { value: 'right', label: 'По правому краю' },
];

const VALIGN_OPTIONS: ReadonlyArray<{ value: TextVAlign; label: string }> = [
  { value: 'top', label: 'По верху' },
  { value: 'middle', label: 'По центру' },
  { value: 'bottom', label: 'По низу' },
];

const WEIGHT_LABELS: Record<number, string> = {
  300: 'Light (300)',
  400: 'Regular (400)',
  500: 'Medium (500)',
  600: 'SemiBold (600)',
  700: 'Bold (700)',
};

function stop(event: { stopPropagation(): void }) {
  event.stopPropagation();
}

function weightOptions(current: number) {
  const values = TEXT_FONT_WEIGHTS.includes(current)
    ? TEXT_FONT_WEIGHTS
    : [...TEXT_FONT_WEIGHTS, current].sort((a, b) => a - b);
  return values.map((value) => ({
    value: String(value),
    label: WEIGHT_LABELS[value] ?? String(value),
  }));
}

/** Текстовые и графические зоны: список и свойства выбранной. */
export function TemplateZonesPanel({
  config,
  selectedZoneId,
  disabled,
  fontFamilies,
  uploadingZoneId,
  onSelect,
  onAddText,
  onAddImage,
  onChange,
  onRemove,
  onMove,
  onUploadImage,
}: TemplateZonesPanelProps) {
  const imageInputRef = useRef<HTMLInputElement | null>(null);
  const uploadZoneIdRef = useRef<string | null>(null);
  const { zones, image } = config;
  const selected = zones.find((zone) => zone.id === selectedZoneId) ?? null;
  // шрифт зоны мог остаться от удалённого файла — не даём выпадающему списку опустеть
  const fontFamilyOptions = (
    selected?.type === 'text' && !fontFamilies.includes(selected.fontFamily)
      ? [selected.fontFamily, ...fontFamilies]
      : fontFamilies
  ).map((family) => ({ value: family, label: family }));

  const handleImageFile = (event: ChangeEvent<HTMLInputElement>) => {
    const file = event.target.files?.[0];
    const zoneId = uploadZoneIdRef.current;
    if (file && zoneId) onUploadImage(zoneId, file);
    event.target.value = '';
  };

  return (
    <Panel
      title="Тексты и картинки"
      aside={
        <>
          <button
            data-admin-mutation
            type="button"
            className={styles.button}
            disabled={disabled}
            onClick={onAddText}
          >
            + Текст
          </button>
          <button
            data-admin-mutation
            type="button"
            className={styles.button}
            disabled={disabled}
            onClick={onAddImage}
          >
            + Картинка
          </button>
        </>
      }
    >
      <p className={styles.muted}>
        Включённая зона закрашивает место под собой тем же материалом, что вокруг неё в макете (на
        прозрачном месте закрашивания нет), и рисует новый текст или картинку. Выключенная зона
        ничего не меняет — остаётся оригинал из PNG.
      </p>

      <div className={styles.list} role="list">
        {zones.map((zone, index) => (
          <div
            key={zone.id}
            role="listitem"
            className={`${styles.listItem} ${selected?.id === zone.id ? styles.listItemSelected : ''}`}
            onClick={() => onSelect(zone.id)}
          >
            <span className={`${styles.badge} ${zone.type === 'image' ? styles.badgeImage : ''}`}>
              {zone.type === 'text' ? 'Т' : 'К'}
            </span>
            <input
              type="checkbox"
              aria-label={`${zone.name}: включена`}
              checked={zone.enabled}
              disabled={disabled}
              onClick={stop}
              onChange={(event) => onChange(zone.id, { enabled: event.target.checked })}
            />
            <span className={styles.listName}>{zone.name}</span>
            <button
              data-admin-mutation
              type="button"
              className={styles.iconButton}
              aria-label="Выше"
              disabled={disabled || index === 0}
              onClick={(event) => {
                stop(event);
                onMove(zone.id, -1);
              }}
            >
              ↑
            </button>
            <button
              data-admin-mutation
              type="button"
              className={styles.iconButton}
              aria-label="Ниже"
              disabled={disabled || index === zones.length - 1}
              onClick={(event) => {
                stop(event);
                onMove(zone.id, 1);
              }}
            >
              ↓
            </button>
            <button
              data-admin-mutation
              type="button"
              className={styles.iconButton}
              aria-label="Удалить зону"
              disabled={disabled}
              onClick={(event) => {
                stop(event);
                onRemove(zone.id);
              }}
            >
              ×
            </button>
          </div>
        ))}
        {zones.length === 0 && <p className={styles.muted}>Зон нет.</p>}
      </div>

      <input
        ref={imageInputRef}
        type="file"
        accept="image/png,image/jpeg,image/webp,image/gif"
        className={styles.hiddenInput}
        data-admin-mutation
        onChange={handleImageFile}
      />

      {selected && (
        <>
          <div className={styles.divider} />
          <Row>
            <div className={`${styles.field} ${styles.growFull}`}>
              <span className={styles.fieldLabel}>Название зоны</span>
              <input
                type="text"
                className={styles.input}
                value={selected.name}
                aria-label="Название зоны"
                disabled={disabled}
                onChange={(event) => onChange(selected.id, { name: event.target.value })}
              />
            </div>
            <ToggleField
              label="Включена"
              checked={selected.enabled}
              onChange={(checked) => onChange(selected.id, { enabled: checked })}
              disabled={disabled}
            />
          </Row>
          <Row>
            <NumberField
              label="X"
              value={selected.x}
              max={image.width}
              onCommit={(value) => onChange(selected.id, { x: value })}
              disabled={disabled}
            />
            <NumberField
              label="Y"
              value={selected.y}
              max={image.height}
              onCommit={(value) => onChange(selected.id, { y: value })}
              disabled={disabled}
            />
            <NumberField
              label="Ширина"
              value={selected.width}
              min={1}
              max={image.width * 2}
              onCommit={(value) => onChange(selected.id, { width: value })}
              disabled={disabled}
            />
            <NumberField
              label="Высота"
              value={selected.height}
              min={1}
              max={image.height * 2}
              onCommit={(value) => onChange(selected.id, { height: value })}
              disabled={disabled}
            />
          </Row>
          <Row>
            <SelectField
              label="Подложка под зоной"
              value={selected.cover ? 'custom' : 'background'}
              options={[
                { value: 'background', label: 'Как фон вокруг в макете' },
                { value: 'custom', label: 'Свой цвет' },
              ]}
              onChange={(value) =>
                onChange(selected.id, { cover: value === 'custom' ? config.backgroundColor : null })
              }
              disabled={disabled}
            />
            {selected.cover && (
              <ColorField
                label="Цвет подложки"
                value={selected.cover}
                onChange={(color) => onChange(selected.id, { cover: color })}
                disabled={disabled}
              />
            )}
          </Row>

          {selected.type === 'text' ? (
            <>
              <Field label="Текст">
                <textarea
                  className={styles.textarea}
                  value={selected.text}
                  rows={2}
                  aria-label="Текст зоны"
                  disabled={disabled}
                  onChange={(event) => onChange(selected.id, { text: event.target.value })}
                />
              </Field>
              <Row>
                <SelectField
                  label="Шрифт"
                  value={selected.fontFamily}
                  options={fontFamilyOptions}
                  onChange={(value) => onChange(selected.id, { fontFamily: value })}
                  disabled={disabled}
                />
                <NumberField
                  label="Размер, px"
                  value={selected.fontSize}
                  min={1}
                  max={image.height}
                  onCommit={(value) => onChange(selected.id, { fontSize: value })}
                  disabled={disabled}
                />
                <SelectField
                  label="Насыщенность"
                  value={String(selected.fontWeight)}
                  options={weightOptions(selected.fontWeight)}
                  onChange={(value) => onChange(selected.id, { fontWeight: Number(value) })}
                  disabled={disabled}
                />
              </Row>
              <Row>
                <NumberField
                  label="Межбуквенный, px"
                  value={selected.letterSpacing}
                  max={image.width}
                  onCommit={(value) => onChange(selected.id, { letterSpacing: value })}
                  disabled={disabled}
                />
                <NumberField
                  label="Межстрочный, ×"
                  value={selected.lineHeight}
                  min={0.5}
                  max={4}
                  step={0.05}
                  onCommit={(value) => onChange(selected.id, { lineHeight: value })}
                  disabled={disabled}
                />
                <ColorField
                  label="Цвет текста"
                  value={selected.color}
                  onChange={(color) => onChange(selected.id, { color })}
                  disabled={disabled}
                />
              </Row>
              <Row>
                <ToggleField
                  label="Курсив"
                  checked={selected.italic}
                  onChange={(checked) => onChange(selected.id, { italic: checked })}
                  disabled={disabled}
                />
                <ToggleField
                  label="Переносить строки"
                  checked={selected.multiline}
                  onChange={(checked) => onChange(selected.id, { multiline: checked })}
                  disabled={disabled}
                />
                <SelectField
                  label="По горизонтали"
                  value={selected.align}
                  options={ALIGN_OPTIONS}
                  onChange={(value) => onChange(selected.id, { align: value as TextAlign })}
                  disabled={disabled}
                />
                <SelectField
                  label="По вертикали"
                  value={selected.vAlign}
                  options={VALIGN_OPTIONS}
                  onChange={(value) => onChange(selected.id, { vAlign: value as TextVAlign })}
                  disabled={disabled}
                />
              </Row>
            </>
          ) : (
            <Row>
              <div className={`${styles.field} ${styles.growFull}`}>
                <span className={styles.fieldLabel}>Картинка</span>
                <span className={styles.muted}>
                  {selected.src ? selected.src.split('/').pop() : 'Файл не выбран'}
                </span>
              </div>
              <button
                data-admin-mutation
                type="button"
                className={styles.button}
                disabled={disabled || uploadingZoneId === selected.id}
                onClick={() => {
                  uploadZoneIdRef.current = selected.id;
                  imageInputRef.current?.click();
                }}
              >
                {uploadingZoneId === selected.id ? 'Загрузка…' : 'Загрузить картинку'}
              </button>
              {selected.src && (
                <button
                  data-admin-mutation
                  type="button"
                  className={styles.button}
                  disabled={disabled}
                  onClick={() => onChange(selected.id, { src: null })}
                >
                  Убрать картинку
                </button>
              )}
              <SelectField
                label="Вписывание"
                value={selected.fit}
                options={[
                  { value: 'contain', label: 'Целиком внутри зоны' },
                  { value: 'cover', label: 'Заполняет зону (с обрезкой)' },
                ]}
                onChange={(value) =>
                  onChange(selected.id, { fit: value === 'cover' ? 'cover' : 'contain' })
                }
                disabled={disabled}
              />
            </Row>
          )}
        </>
      )}
    </Panel>
  );
}
