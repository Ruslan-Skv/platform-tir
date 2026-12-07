'use client';

import { useState } from 'react';

import { type FontMeta, guessFontMeta } from '@/features/photo-template/assets/font-sources';
import type { TemplateFont } from '@/features/photo-template/lib/photo-template.types';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { AdminFormMessage } from '@/shared/ui/admin/AdminFormMessage';

import { Panel, Row, SelectField, TextField } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import styles from './UploadedFontsPanel.module.css';

const WEIGHTS = [100, 200, 300, 400, 500, 600, 700, 800, 900] as const;

const WEIGHT_OPTIONS: ReadonlyArray<{ value: string; label: string }> = WEIGHTS.map((weight) => ({
  value: String(weight),
  label: String(weight),
}));

const STYLE_OPTIONS: ReadonlyArray<{ value: FontMeta['style']; label: string }> = [
  { value: 'normal', label: 'Обычное' },
  { value: 'italic', label: 'Курсив' },
];

const FONT_FILE_ACCEPT = '.ttf,.otf,.woff,.woff2';

export interface UploadedFontsPanelProps {
  /** Только загруженные файлы: встроенная библиотека и шрифты сайта здесь не перечисляются */
  fonts: readonly TemplateFont[];
  status: 'loading' | 'ready' | 'error';
  uploading: boolean;
  onUpload: (file: File, meta: FontMeta) => Promise<unknown>;
  onRemove: (id: string) => Promise<unknown>;
}

interface Draft {
  file: File;
  family: string;
  weight: string;
  style: FontMeta['style'];
}

function toErrorMessage(error: unknown, fallback: string): string {
  return error instanceof Error && error.message ? error.message : fallback;
}

/** Загруженные свои шрифты: список и подключение нового файла. */
export function UploadedFontsPanel({
  fonts,
  status,
  uploading,
  onUpload,
  onRemove,
}: UploadedFontsPanelProps) {
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [removeTarget, setRemoveTarget] = useState<TemplateFont | null>(null);
  const [removing, setRemoving] = useState(false);

  const submit = async () => {
    if (!draft || draft.family.trim() === '') return;
    setError(null);
    try {
      await onUpload(draft.file, {
        family: draft.family.trim(),
        weight: Number(draft.weight),
        style: draft.style,
      });
      setDraft(null);
    } catch (err) {
      setError(toErrorMessage(err, 'Не удалось подключить шрифт'));
    }
  };

  const confirmRemove = async () => {
    if (!removeTarget) return;
    setRemoving(true);
    try {
      await onRemove(removeTarget.id);
      setRemoveTarget(null);
    } catch (err) {
      setError(toErrorMessage(err, 'Не удалось удалить шрифт'));
    } finally {
      setRemoving(false);
    }
  };

  return (
    <Panel
      title="Свои шрифты"
      aside={
        <label
          className={fieldStyles.button}
          title="Загрузить свой шрифт (.ttf, .otf, .woff, .woff2, до 10 МБ): он появится в списке «Шрифт» текстовых слоёв"
        >
          <input
            type="file"
            accept={FONT_FILE_ACCEPT}
            className={fieldStyles.hiddenInput}
            aria-label="Файл шрифта"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = '';
              if (!file) return;
              const meta = guessFontMeta(file.name);
              setError(null);
              setDraft({
                file,
                family: meta.family,
                weight: String(meta.weight),
                style: meta.style,
              });
            }}
          />
          Загрузить шрифт
        </label>
      }
    >
      {error && <AdminFormMessage type="error">{error}</AdminFormMessage>}

      {status === 'error' ? (
        <p className={fieldStyles.muted}>Не удалось загрузить список шрифтов.</p>
      ) : fonts.length === 0 && status === 'ready' ? (
        <p className={fieldStyles.muted}>
          Своих шрифтов пока нет. Встроенная библиотека и шрифты сайта доступны без загрузки.
        </p>
      ) : (
        <ul className={styles.list}>
          {fonts.map((font) => (
            <li key={font.id} className={styles.item}>
              <div className={styles.info}>
                <span
                  className={styles.family}
                  style={{ fontFamily: `"${font.family.replace(/["\\]/g, '')}"` }}
                >
                  {font.family}
                </span>
                <span className={styles.meta}>
                  {font.weight} · {font.style === 'italic' ? 'курсив' : 'обычное'} · {font.fileName}
                </span>
              </div>
              <button
                type="button"
                className={fieldStyles.iconButton}
                aria-label={`Удалить шрифт ${font.family}`}
                title="Удалить шрифт из библиотеки: текст слоёв с ним будет нарисован запасным шрифтом"
                onClick={() => setRemoveTarget(font)}
              >
                ×
              </button>
            </li>
          ))}
        </ul>
      )}

      {draft && (
        <div className={styles.form}>
          <p className={fieldStyles.muted}>Файл: {draft.file.name}</p>
          <TextField
            label="Название семейства"
            title="Название семейства шрифта — как в списке «Шрифт». У обычного, жирного и курсивного вариантов одного шрифта оно должно совпадать"
            hint="Как в редакторах: «Montserrat», «PT Sans»"
            value={draft.family}
            onChange={(family) => setDraft({ ...draft, family })}
          />
          <Row>
            <SelectField
              label="Насыщенность"
              title="Толщина знаков: 400 — обычный, 700 — жирный"
              value={draft.weight}
              options={WEIGHT_OPTIONS}
              onChange={(weight) => setDraft({ ...draft, weight })}
            />
            <SelectField
              label="Начертание"
              title="Обычное или курсивное начертание файла"
              value={draft.style}
              options={STYLE_OPTIONS}
              onChange={(style) => setDraft({ ...draft, style })}
            />
          </Row>
          <p className={fieldStyles.muted}>
            Название, насыщенность и начертание определены по имени файла — проверьте их: обычный,
            жирный и курсивный варианты считаются одним шрифтом, если название семейства у них
            совпадает.
          </p>
          <Row>
            <button
              type="button"
              className={fieldStyles.primaryButton}
              disabled={uploading || draft.family.trim() === ''}
              title="Подключить шрифт: загрузить файл на сервер и добавить его в библиотеку шрифтов"
              onClick={submit}
            >
              {uploading ? 'Подключение…' : 'Подключить'}
            </button>
            <button
              type="button"
              className={fieldStyles.button}
              disabled={uploading}
              title="Отменить подключение: файл не загружается"
              onClick={() => setDraft(null)}
            >
              Отмена
            </button>
          </Row>
        </div>
      )}

      {removeTarget && (
        <ConfirmModal
          isOpen
          title="Удалить шрифт?"
          message={`Вы уверены, что хотите удалить шрифт «${removeTarget.family}» (${removeTarget.weight}${removeTarget.style === 'italic' ? ', курсив' : ''})? Текст слоёв с ним будет нарисован запасным шрифтом.`}
          onConfirm={confirmRemove}
          onClose={() => setRemoveTarget(null)}
          confirmText={removing ? 'Удаление…' : 'Удалить'}
          variant="danger"
          closeOnConfirm={false}
          confirmLoading={removing}
        />
      )}
    </Panel>
  );
}
