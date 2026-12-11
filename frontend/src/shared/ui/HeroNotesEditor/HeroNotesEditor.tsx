'use client';

import { HeroNoteIcon } from '@/shared/lib/hero-notes';
import type { HeroNote } from '@/shared/lib/hero-notes';
import { serviceCatalogIconMap } from '@/shared/lib/serviceCatalogIcons';

import styles from './HeroNotesEditor.module.css';

const ICON_OPTIONS = Object.keys(serviceCatalogIconMap).sort((a, b) => a.localeCompare(b, 'ru'));

export type HeroNotesEditorProps = {
  notes: HeroNote[];
  onChange: (notes: HeroNote[]) => void;
  /** Максимальное число пунктов */
  maxNotes?: number;
  placeholder?: string;
  /** Подпись кнопки добавления */
  addLabel?: string;
};

/**
 * Редактор пунктов с иконками в шапке раздела: список «иконка + текст»
 * (например, «Бесплатный замер», «Гарантия до 15 лет»).
 */
export function HeroNotesEditor({
  notes,
  onChange,
  maxNotes = 6,
  placeholder = 'Например: Бесплатный замер',
  addLabel = '+ Добавить пункт',
}: HeroNotesEditorProps) {
  const update = (index: number, patch: Partial<HeroNote>) =>
    onChange(notes.map((note, i) => (i === index ? { ...note, ...patch } : note)));
  const remove = (index: number) => onChange(notes.filter((_, i) => i !== index));
  const add = () => onChange([...notes, { icon: 'CheckBadge', text: '' }]);

  return (
    <div className={styles.editor}>
      {notes.map((note, index) => (
        <div key={index} className={styles.row}>
          <span className={styles.preview} aria-hidden="true">
            <HeroNoteIcon icon={note.icon} />
          </span>
          <select
            value={note.icon ?? ''}
            onChange={(e) => update(index, { icon: e.target.value || null })}
            className={styles.iconSelect}
            aria-label={`Иконка пункта ${index + 1}`}
          >
            <option value="">Без иконки</option>
            {ICON_OPTIONS.map((icon) => (
              <option key={icon} value={icon}>
                {icon}
              </option>
            ))}
          </select>
          <input
            type="text"
            value={note.text}
            onChange={(e) => update(index, { text: e.target.value })}
            placeholder={placeholder}
            className={styles.input}
            aria-label={`Текст пункта ${index + 1}`}
          />
          <button
            type="button"
            className={styles.removeButton}
            onClick={() => remove(index)}
            aria-label={`Удалить пункт ${index + 1}`}
          >
            Удалить
          </button>
        </div>
      ))}
      {notes.length < maxNotes ? (
        <button type="button" className={styles.addButton} onClick={add}>
          {addLabel}
        </button>
      ) : null}
    </div>
  );
}
