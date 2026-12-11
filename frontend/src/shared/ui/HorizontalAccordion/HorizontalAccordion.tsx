'use client';

import { PlusIcon } from '@heroicons/react/24/outline';

import { useId, useState } from 'react';
import type { CSSProperties, ComponentType, KeyboardEvent, PointerEvent, ReactNode } from 'react';

import { useScrollReveal } from '@/shared/lib/hooks';

import styles from './HorizontalAccordion.module.css';

/** Иконка-компонент (например, из heroicons), которой достаточно className и aria-hidden. */
export type AccordionIcon = ComponentType<{
  className?: string;
  'aria-hidden'?: boolean | 'true' | 'false';
}>;

export type HorizontalAccordionItem = {
  /** Уникальный ключ карточки */
  key: string;
  /** Название на свёрнутой карточке */
  label: string;
  /** Содержимое раскрытой карточки */
  content: ReactNode;
};

export type AccordionIconRule = { pattern: RegExp; icon: AccordionIcon };

type HorizontalAccordionProps = {
  items: HorizontalAccordionItem[];
  /**
   * Оформление: 'neutral' — светлые карточки с акцентной линией;
   * 'blue-green' — цветные карточки (голубой/салатовый), 'violet' — (фиолетовый/фуксия)
   */
  variant?: 'neutral' | 'blue-green' | 'violet';
  /** Подсветка, которая следует за курсором по карточкам */
  spotlight?: boolean;
  ariaLabel: string;
};

/** Номер карточки на «корешке»: 01, 02… */
function formatIndex(index: number): string {
  return String(index + 1).padStart(2, '0');
}

/**
 * Подбирает иконку по словам в заголовке карточки; если заголовок не распознан —
 * берёт запасную иконку по порядку карточки.
 */
export function pickIconByTitle(
  title: string,
  rules: AccordionIconRule[],
  fallbackIcons: AccordionIcon[],
  index: number
): AccordionIcon {
  return (
    rules.find(({ pattern }) => pattern.test(title))?.icon ??
    fallbackIcons[index % fallbackIcons.length]
  );
}

/**
 * Горизонтальный аккордеон: на широких экранах раскрытая карточка занимает всю
 * оставшуюся ширину, остальные свёрнуты в узкие «корешки» с вертикальным названием.
 * На узких экранах — вертикальный аккордеон.
 */
export function HorizontalAccordion({
  items,
  variant = 'neutral',
  spotlight = false,
  ariaLabel,
}: HorizontalAccordionProps) {
  const [active, setActive] = useState<number | null>(0);
  const { ref, state } = useScrollReveal<HTMLUListElement>();
  const uid = useId();

  // Стрелки и Home/End переводят фокус между карточками
  const handleKeyDown = (event: KeyboardEvent<HTMLUListElement>) => {
    // На широких экранах «корешок» раскрытой карточки скрыт — фокус на него не переводим
    const buttons = Array.from(
      event.currentTarget.querySelectorAll<HTMLButtonElement>('button')
    ).filter((button) => getComputedStyle(button).visibility !== 'hidden');
    const currentIndex = buttons.findIndex((button) => button === document.activeElement);
    if (currentIndex === -1) return;

    let nextIndex: number | null = null;
    if (event.key === 'ArrowDown' || event.key === 'ArrowRight') {
      nextIndex = (currentIndex + 1) % buttons.length;
    } else if (event.key === 'ArrowUp' || event.key === 'ArrowLeft') {
      nextIndex = (currentIndex - 1 + buttons.length) % buttons.length;
    } else if (event.key === 'Home') {
      nextIndex = 0;
    } else if (event.key === 'End') {
      nextIndex = buttons.length - 1;
    }
    if (nextIndex === null) return;

    event.preventDefault();
    buttons[nextIndex]?.focus();
  };

  // Координаты курсора пишем прямо в стили карточек (не через state):
  // меняются только CSS-переменные, раскладка не пересчитывается
  const handlePointerMove = (event: PointerEvent<HTMLUListElement>) => {
    event.currentTarget.querySelectorAll<HTMLElement>('li').forEach((card) => {
      const rect = card.getBoundingClientRect();
      card.style.setProperty('--mx', `${event.clientX - rect.left}px`);
      card.style.setProperty('--my', `${event.clientY - rect.top}px`);
    });
  };

  const className = [
    styles.accordion,
    variant !== 'neutral' && styles.accordionTone,
    variant === 'violet' && styles.accordionToneViolet,
    spotlight && styles.accordionSpotlight,
  ]
    .filter(Boolean)
    .join(' ');

  return (
    <ul
      ref={ref}
      className={className}
      data-count={items.length}
      data-reveal={state === 'none' ? undefined : state}
      data-closed={active === null || undefined}
      style={{ '--count': items.length } as CSSProperties}
      aria-label={ariaLabel}
      onKeyDown={handleKeyDown}
      onPointerMove={spotlight ? handlePointerMove : undefined}
    >
      {items.map((item, index) => {
        const isActive = index === active;
        const tabId = `${uid}-tab-${index}`;
        const panelId = `${uid}-panel-${index}`;

        return (
          <li
            key={item.key}
            className={styles.accItem}
            data-active={isActive || undefined}
            style={{ '--index': index } as CSSProperties}
          >
            <button
              type="button"
              id={tabId}
              className={styles.accSpine}
              aria-expanded={isActive}
              aria-controls={panelId}
              onClick={() => setActive(isActive ? null : index)}
            >
              <span className={styles.accIndex}>{formatIndex(index)}</span>
              <span className={styles.accSpineName}>{item.label}</span>
              <PlusIcon className={styles.accPlus} aria-hidden="true" />
            </button>

            <div id={panelId} role="region" aria-labelledby={tabId} className={styles.accPanel}>
              <div className={styles.accPanelInner}>{item.content}</div>
            </div>
          </li>
        );
      })}
    </ul>
  );
}

type AccordionCardProps = {
  icon: AccordionIcon;
  title: string;
  text: string;
  /** Уровень заголовка внутри карточки */
  headingLevel?: 'h3' | 'h4';
};

/** Содержимое раскрытой карточки: значок, название и текст. */
export function AccordionCard({
  icon: Icon,
  title,
  text,
  headingLevel: Heading = 'h3',
}: AccordionCardProps) {
  return (
    <div className={styles.accCard}>
      <span className={styles.accCardIcon}>
        <Icon aria-hidden="true" />
      </span>
      <div>
        <Heading className={styles.accCardTitle}>{title}</Heading>
        <p className={styles.accCardText}>{text}</p>
      </div>
    </div>
  );
}
