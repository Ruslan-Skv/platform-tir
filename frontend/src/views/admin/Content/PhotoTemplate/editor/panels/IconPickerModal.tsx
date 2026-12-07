'use client';

import { useMemo, useState } from 'react';

import { IconGlyph } from '@/features/photo-template/assets/IconGlyph';
import { ICONS, ICON_CATEGORIES } from '@/features/photo-template/assets/icons';
import { Modal } from '@/shared/ui/Modal';

import fieldStyles from '../fields/EditorFields.module.css';
import styles from './IconPickerModal.module.css';

const ALL_CATEGORIES = 'all';

export interface IconPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  onPick: (iconId: string) => void;
}

/** Выбор иконки из встроенного набора: поиск по названию и группы. */
export function IconPickerModal({ isOpen, onClose, onPick }: IconPickerModalProps) {
  const [query, setQuery] = useState('');
  const [category, setCategory] = useState(ALL_CATEGORIES);

  const icons = useMemo(() => {
    const needle = query.trim().toLowerCase();
    return ICONS.filter(
      (icon) =>
        (category === ALL_CATEGORIES || icon.category === category) &&
        (needle === '' ||
          icon.name.toLowerCase().includes(needle) ||
          icon.id.replace(/-/g, ' ').includes(needle))
    );
  }, [query, category]);

  return (
    <Modal isOpen={isOpen} onClose={onClose} title="Выбор иконки" size="lg">
      <div className={styles.filters}>
        <input
          type="search"
          className={fieldStyles.input}
          placeholder="Поиск: телефон, дом, звезда…"
          aria-label="Поиск иконки"
          title="Поиск иконки по названию"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
        />
        <select
          className={fieldStyles.select}
          aria-label="Группа иконок"
          title="Показать иконки одной группы"
          value={category}
          onChange={(event) => setCategory(event.target.value)}
        >
          <option value={ALL_CATEGORIES}>Все группы</option>
          {ICON_CATEGORIES.map((name) => (
            <option key={name} value={name}>
              {name}
            </option>
          ))}
        </select>
      </div>

      {icons.length === 0 ? (
        <p className={fieldStyles.muted}>Ничего не найдено. Измените запрос или группу.</p>
      ) : (
        <ul className={styles.grid}>
          {icons.map((icon) => (
            <li key={icon.id}>
              <button
                type="button"
                className={styles.cell}
                title={`Выбрать иконку «${icon.name}»`}
                aria-label={icon.name}
                onClick={() => onPick(icon.id)}
              >
                <IconGlyph icon={icon} size={30} />
              </button>
            </li>
          ))}
        </ul>
      )}
    </Modal>
  );
}
