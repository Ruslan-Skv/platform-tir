'use client';

import { Listbox, ListboxButton, ListboxOption, ListboxOptions } from '@headlessui/react';
import { CheckIcon, ChevronDownIcon } from '@heroicons/react/24/outline';

import React, { useCallback, useEffect, useId, useRef, useState } from 'react';

import fieldStyles from '../FormField/FormField.module.css';
import styles from './FormSelect.module.css';

export interface FormSelectOption {
  value: string;
  label: string;
}

export interface FormSelectProps {
  label: string;
  value: string;
  onChange: (value: string) => void;
  options: readonly FormSelectOption[];
  /** Текст вместо значения, пока ничего не выбрано; нет и его — показываем само значение */
  placeholder?: string;
  /** Выбрано значение — зелёная рамка, как у остальных полей, заполненных верно */
  valid?: boolean;
  /** Обязательное поле: звёздочка у подписи */
  required?: boolean;
  /** Ошибка заполнения: красная рамка и пояснение под полем; кнопка получает aria-invalid */
  error?: React.ReactNode;
  /** Доп. класс: положение поля в сетке формы */
  className?: string;
  /** Кнопка поля — чтобы форма могла поставить в неё курсор при ошибке */
  triggerRef?: React.Ref<HTMLButtonElement>;
}

/** Ниже этого список не сжимаем, даже если места мало: строка из двух вариантов ещё видна */
const MIN_LIST_HEIGHT = 132;
/** Зазор между полем и списком — тот же, что в .options (top / bottom) */
const LIST_GAP = 10;
/** Высота списка, пока он не измерен (18rem — запасное значение в .options) */
const DEFAULT_LIST_HEIGHT = 288;
/** Варианты в списке — в столько колонок */
const LIST_COLUMNS = 2;

interface ListPlacement {
  /** Раскрыть вверх: внизу места меньше */
  dropUp: boolean;
  maxHeight: number;
}

/**
 * Поле-выбор вместо нативного <select>: его всплывающий список браузер рисует сам
 * и стилизовать нельзя. Список раскрывается внутри поля (не в портале — иначе модалка
 * сочтёт клик по варианту кликом «мимо» и закроется) и стилизован под форму. Варианты —
 * в две колонки: список компактнее и в модалке помещается без прокрутки.
 */
export const FormSelect: React.FC<FormSelectProps> = ({
  label,
  value,
  onChange,
  options,
  placeholder,
  valid = false,
  required = false,
  error,
  className,
  triggerRef,
}) => {
  const rootRef = useRef<HTMLDivElement>(null);
  const listRef = useRef<HTMLDivElement>(null);
  const triggerElementRef = useRef<HTMLButtonElement>(null);
  const errorId = `${useId()}-error`;
  const [placement, setPlacement] = useState<ListPlacement>({
    dropUp: false,
    maxHeight: DEFAULT_LIST_HEIGHT,
  });

  /** Кнопка — и нам (поставить aria-describedby), и форме (курсор при ошибке) */
  const handleTriggerRef = useCallback(
    (element: HTMLButtonElement | null) => {
      triggerElementRef.current = element;
      if (typeof triggerRef === 'function') triggerRef(element);
      else if (triggerRef) triggerRef.current = element;
    },
    [triggerRef]
  );

  // Headless UI задаёт у кнопки списка свой aria-describedby и не пропускает наш —
  // атрибут ставим сами, иначе скринридер не узнает текст ошибки
  useEffect(() => {
    const button = triggerElementRef.current;
    if (!button) return;
    if (error) button.setAttribute('aria-describedby', errorId);
    else button.removeAttribute('aria-describedby');
  }, [error, errorId]);

  const selected = options.find((option) => option.value === value);

  /**
   * Список раскрывается в ту сторону, где больше места, и не выше, чем его там есть:
   * панель модалки обрезает всё, что выходит за её края. Границы берём у ближайшего
   * предка с прокруткой (область контента модалки), а нет его — у окна.
   */
  const updatePlacement = useCallback(() => {
    const root = rootRef.current;
    const list = listRef.current;
    if (!root || !list) return;

    let clip: HTMLElement | null = root.parentElement;
    while (clip && !/^(auto|scroll|hidden)$/.test(getComputedStyle(clip).overflowY)) {
      clip = clip.parentElement;
    }

    const rootRect = root.getBoundingClientRect();
    const clipRect = clip?.getBoundingClientRect();
    // + 2px — рамка списка, scrollHeight её не считает
    const fullHeight = list.scrollHeight + 2;
    const spaceBelow = (clipRect?.bottom ?? window.innerHeight) - rootRect.bottom;
    const spaceAbove = rootRect.top - (clipRect?.top ?? 0);
    const dropUp = spaceBelow < fullHeight && spaceAbove > spaceBelow;
    const maxHeight = Math.round(
      Math.max(MIN_LIST_HEIGHT, Math.min(fullHeight, (dropUp ? spaceAbove : spaceBelow) - LIST_GAP))
    );

    setPlacement((prev) =>
      prev.dropUp === dropUp && prev.maxHeight === maxHeight ? prev : { dropUp, maxHeight }
    );
  }, []);

  // Список появляется (и пересоздаётся при каждом открытии) — тогда и меряем
  const handleListRef = useCallback(
    (node: HTMLDivElement | null) => {
      listRef.current = node;
      if (node) updatePlacement();
    },
    [updatePlacement]
  );

  return (
    <Listbox
      as="div"
      ref={rootRef}
      className={`${styles.root}${className ? ` ${className}` : ''}`}
      value={value}
      onChange={onChange}
      data-drop-up={placement.dropUp || undefined}
      style={
        {
          '--select-max-height': `${placement.maxHeight}px`,
          '--select-rows': Math.max(1, Math.ceil(options.length / LIST_COLUMNS)),
        } as React.CSSProperties
      }
    >
      {({ open }) => (
        <>
          <ListboxButton
            ref={handleTriggerRef}
            className={`${fieldStyles.field} ${styles.trigger}`}
            data-placeholder={!value || undefined}
            data-valid={valid || undefined}
            data-invalid={error ? true : undefined}
            aria-invalid={error ? true : undefined}
            // Открытый список держит поле «активным» (синяя рамка из FormField): фокус при этом
            // в самом списке, и своего :focus-within у кнопки нет
            data-field-active={open || undefined}
          >
            <span className={fieldStyles.caption}>
              <span className={fieldStyles.label}>
                {label}
                {required && (
                  <span className={fieldStyles.required} aria-hidden="true">
                    {' '}
                    *
                  </span>
                )}
              </span>
            </span>
            <span className={styles.control}>
              <span className={styles.value}>{selected?.label ?? placeholder ?? value}</span>
              <ChevronDownIcon className={styles.chevron} aria-hidden="true" />
            </span>
          </ListboxButton>

          {error && (
            <span className={`${fieldStyles.error} ${styles.error}`} id={errorId}>
              {error}
            </span>
          )}

          <ListboxOptions ref={handleListRef} className={styles.options} modal={false}>
            {options.map((option) => (
              <ListboxOption
                key={option.value}
                value={option.value}
                className={styles.option}
                data-empty={option.value === '' || undefined}
              >
                <span className={styles.optionLabel}>{option.label}</span>
                <CheckIcon className={styles.optionCheck} aria-hidden="true" />
              </ListboxOption>
            ))}
          </ListboxOptions>
        </>
      )}
    </Listbox>
  );
};
