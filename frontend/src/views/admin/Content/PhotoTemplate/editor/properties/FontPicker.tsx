'use client';

import { useEffect, useMemo, useRef, useState } from 'react';

import { fontFamilyOptions } from '@/features/photo-template/assets/font-sources';
import { cssFontFamily, loadFontPreview } from '@/features/photo-template/lib/fonts';
import type { TemplateFont } from '@/features/photo-template/lib/photo-template.types';

import { Field } from '../fields/EditorFields';
import fieldStyles from '../fields/EditorFields.module.css';
import styles from './FontPicker.module.css';

const SAMPLE = 'Аа Бб Яя 123';

export interface FontPickerProps {
  value: string;
  /** Все доступные файлы шрифтов: загруженные и встроенная библиотека */
  files: readonly TemplateFont[];
  onChange: (family: string) => void;
}

function FontOption({
  family,
  files,
  selected,
  onSelect,
}: {
  family: string;
  files: readonly TemplateFont[];
  selected: boolean;
  onSelect: () => void;
}) {
  const ref = useRef<HTMLButtonElement>(null);
  const [ready, setReady] = useState(false);

  // файлы семейства подгружаем, только когда строка прокрутилась в зону видимости
  useEffect(() => {
    const element = ref.current;
    if (!element) return;
    let cancelled = false;
    const load = () => {
      loadFontPreview(family, files).then(
        () => {
          if (!cancelled) setReady(true);
        },
        // шрифт не прочитался — название покажется запасным
        () => undefined
      );
    };
    if (typeof IntersectionObserver === 'undefined') {
      load();
      return () => {
        cancelled = true;
      };
    }
    const observer = new IntersectionObserver((entries) => {
      if (entries.some((entry) => entry.isIntersecting)) {
        observer.disconnect();
        load();
      }
    });
    observer.observe(element);
    return () => {
      cancelled = true;
      observer.disconnect();
    };
  }, [family, files]);

  return (
    <li>
      <button
        ref={ref}
        type="button"
        role="option"
        aria-selected={selected}
        className={[styles.option, selected ? styles.optionSelected : ''].filter(Boolean).join(' ')}
        title={`Выбрать шрифт «${family}»${selected ? ' — уже выбран' : ''}`}
        onClick={onSelect}
      >
        <span
          className={styles.sample}
          style={ready ? { fontFamily: cssFontFamily(family) } : undefined}
        >
          {SAMPLE}
        </span>
        <span className={styles.family}>{family}</span>
      </button>
    </li>
  );
}

/** Выбор шрифта: раскрывающийся список семейств с образцом, нарисованным самим шрифтом. */
export function FontPicker({ value, files, onChange }: FontPickerProps) {
  const [open, setOpen] = useState(false);
  const [query, setQuery] = useState('');
  const rootRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (event: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const families = useMemo(() => fontFamilyOptions(files), [files]);
  const needle = query.trim().toLowerCase();
  const visible = needle
    ? families.filter((family) => family.toLowerCase().includes(needle))
    : families;

  return (
    <Field
      label="Шрифт"
      full
      title="Шрифт текстового слоя. Щёлкните по названию, чтобы раскрыть список семейств"
    >
      <div ref={rootRef} className={styles.root}>
        <button
          type="button"
          className={`${fieldStyles.select} ${styles.trigger}`}
          aria-expanded={open}
          aria-haspopup="listbox"
          title="Раскрыть список шрифтов: название каждого семейства нарисовано самим шрифтом"
          onClick={() => setOpen((prev) => !prev)}
        >
          <span className={styles.value} style={{ fontFamily: cssFontFamily(value) }}>
            {value}
          </span>
        </button>

        {open && (
          <div className={styles.popover}>
            <input
              type="search"
              className={fieldStyles.input}
              placeholder="Поиск шрифта"
              aria-label="Поиск шрифта"
              title="Поиск шрифта по названию"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
            <ul className={styles.list} role="listbox" aria-label="Шрифт">
              {visible.map((family) => (
                <FontOption
                  key={family}
                  family={family}
                  files={files}
                  selected={family === value}
                  onSelect={() => {
                    onChange(family);
                    setOpen(false);
                  }}
                />
              ))}
              {visible.length === 0 && <li className={fieldStyles.muted}>Ничего не найдено</li>}
            </ul>
          </div>
        )}
      </div>
    </Field>
  );
}
