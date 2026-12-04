'use client';

import { type ChangeEvent, useRef, useState } from 'react';

import { TEXT_FONT_WEIGHTS } from '@/features/photo-template/lib/photo-template-config';
import type { TemplateFont } from '@/features/photo-template/lib/photo-template.types';

import styles from './PhotoTemplatePage.module.css';
import { Panel, Row, SelectField } from './TemplateFields';

export interface FontUploadMeta {
  family: string;
  weight: number;
  style: TemplateFont['style'];
}

export interface TemplateFontsPanelProps {
  fonts: TemplateFont[];
  /** Файлы, которые браузер не смог прочитать */
  failedFonts: TemplateFont[];
  disabled: boolean;
  uploading: boolean;
  onUpload: (file: File, meta: FontUploadMeta) => void;
  onRemove: (id: string) => void;
}

const WEIGHT_BY_SUFFIX: Record<string, number> = {
  thin: 100,
  extralight: 200,
  light: 300,
  regular: 400,
  medium: 500,
  semibold: 600,
  demibold: 600,
  bold: 700,
  extrabold: 800,
  black: 900,
  heavy: 900,
};

const WEIGHT_LABELS: Record<number, string> = {
  100: 'Thin (100)',
  200: 'ExtraLight (200)',
  300: 'Light (300)',
  400: 'Regular (400)',
  500: 'Medium (500)',
  600: 'SemiBold (600)',
  700: 'Bold (700)',
  800: 'ExtraBold (800)',
  900: 'Black (900)',
};

const STYLE_OPTIONS: ReadonlyArray<{ value: TemplateFont['style']; label: string }> = [
  { value: 'normal', label: 'Обычный' },
  { value: 'italic', label: 'Курсив' },
];

/** Семейство и насыщенность из имени файла: «FuturaPT-Medium» → FuturaPT, 500. */
export function guessFontMeta(fileName: string): FontUploadMeta {
  const base = fileName.replace(/\.[^.]+$/, '');
  const suffix =
    /(thin|extralight|light|regular|medium|semibold|demibold|bold|extrabold|black|heavy)[-_]?(italic|oblique)?$/i.exec(
      base
    );
  const italic = Boolean(suffix && /italic|oblique/i.test(suffix[2] ?? ''));
  return {
    family:
      (suffix ? base.slice(0, suffix.index) : base).replace(/[-_.]+/g, ' ').trim() || 'Мой шрифт',
    weight: suffix ? (WEIGHT_BY_SUFFIX[suffix[1].toLowerCase()] ?? 400) : 400,
    style: italic ? 'italic' : 'normal',
  };
}

function weightOptions(current: number) {
  const values = [...TEXT_FONT_WEIGHTS];
  if (!values.includes(current)) values.push(current);
  return values
    .sort((a, b) => a - b)
    .map((value) => ({ value: String(value), label: WEIGHT_LABELS[value] ?? String(value) }));
}

/** Шрифты для текстовых зон: файлы загружаются сюда и подключаются к странице через FontFace. */
export function TemplateFontsPanel({
  fonts,
  failedFonts,
  disabled,
  uploading,
  onUpload,
  onRemove,
}: TemplateFontsPanelProps) {
  const [file, setFile] = useState<File | null>(null);
  const [family, setFamily] = useState('');
  const [weight, setWeight] = useState(400);
  const [style, setStyle] = useState<TemplateFont['style']>('normal');
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFile = (event: ChangeEvent<HTMLInputElement>) => {
    const next = event.target.files?.[0] ?? null;
    setFile(next);
    if (next) {
      const guess = guessFontMeta(next.name);
      setFamily(guess.family);
      setWeight(guess.weight);
      setStyle(guess.style);
    }
    event.target.value = '';
  };

  const canSubmit = file !== null && family.trim() !== '' && !disabled && !uploading;

  return (
    <Panel title="Шрифты">
      <p className={styles.muted}>
        На сайте нет фирменного шрифта макета. Загрузите его файл (.ttf, .otf, .woff, .woff2) — он
        появится в списке шрифтов текстовых зон. Для каждого начертания — отдельный файл с тем же
        названием семейства.
      </p>

      <Row>
        <div className={`${styles.field} ${styles.growFull}`}>
          <span className={styles.fieldLabel}>Файл шрифта</span>
          <span className={styles.muted}>
            {file ? `${file.name} (${Math.round(file.size / 1024)} КБ)` : 'Не выбран'}
          </span>
        </div>
        <button
          data-admin-mutation
          type="button"
          className={styles.button}
          disabled={disabled || uploading}
          onClick={() => fileInputRef.current?.click()}
        >
          Выбрать файл
        </button>
        <button
          data-admin-mutation
          type="button"
          className={styles.primaryButton}
          disabled={!canSubmit}
          onClick={() => {
            if (file) onUpload(file, { family, weight, style });
          }}
        >
          {uploading ? 'Подключение…' : 'Подключить'}
        </button>
      </Row>
      <input
        ref={fileInputRef}
        type="file"
        accept=".ttf,.otf,.woff,.woff2,font/ttf,font/otf,font/woff,font/woff2"
        className={styles.hiddenInput}
        data-admin-mutation
        onChange={handleFile}
      />
      <Row>
        <div className={`${styles.field} ${styles.growFull}`}>
          <span className={styles.fieldLabel}>Название семейства</span>
          <input
            type="text"
            className={styles.input}
            value={family}
            placeholder="Например: Futura PT"
            aria-label="Название семейства шрифта"
            disabled={disabled || !file}
            onChange={(event) => setFamily(event.target.value)}
          />
        </div>
        <SelectField
          label="Насыщенность"
          value={String(weight)}
          options={weightOptions(weight)}
          onChange={(value) => setWeight(Number(value))}
          disabled={disabled || !file}
        />
        <SelectField
          label="Начертание"
          value={style}
          options={STYLE_OPTIONS}
          onChange={(value) => setStyle(value === 'italic' ? 'italic' : 'normal')}
          disabled={disabled || !file}
        />
      </Row>

      <div className={styles.list} role="list">
        {fonts.map((font) => (
          <div key={font.id} role="listitem" className={styles.listItem}>
            <span className={styles.listName}>
              {font.family} · {WEIGHT_LABELS[font.weight] ?? font.weight}
              {font.style === 'italic' ? ' · курсив' : ''}
            </span>
            <span className={styles.muted}>{font.fileName}</span>
            <button
              data-admin-mutation
              type="button"
              className={styles.iconButton}
              aria-label="Удалить шрифт"
              disabled={disabled}
              onClick={() => onRemove(font.id)}
            >
              ×
            </button>
          </div>
        ))}
        {fonts.length === 0 && <p className={styles.muted}>Файлы шрифтов ещё не загружали.</p>}
      </div>

      {failedFonts.length > 0 && (
        <p className={`${styles.banner} ${styles.bannerError}`}>
          Не удалось загрузить: {failedFonts.map((font) => font.fileName || font.family).join(', ')}
          . Текст таких зон рисуется запасным шрифтом.
        </p>
      )}
    </Panel>
  );
}
