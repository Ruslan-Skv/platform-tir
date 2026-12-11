'use client';

import type { CSSProperties, PointerEvent } from 'react';

import { useScrollReveal } from '@/shared/lib/hooks';
import { trackSpotlight } from '@/shared/lib/spotlight';

import styles from './StepsTimeline.module.css';

/** Этап работы: название и короткое описание. */
export type StepsTimelineStep = {
  title: string;
  description?: string | null;
};

type StepsTimelineProps = {
  steps: StepsTimelineStep[];
  /** Заголовок блока */
  title?: string;
  /** Название секции для скринридеров; по умолчанию — заголовок блока */
  ariaLabel?: string;
};

const DEFAULT_TITLE = 'Этапы работ';

/** Номер этапа: 01, 02… */
function formatIndex(index: number): string {
  return String(index + 1).padStart(2, '0');
}

/** Сколько карточек в ряду на широком экране, чтобы ряды заполнялись без «одиночек». */
function desktopColumns(count: number): number {
  // 1–4 этапа — карточки одной ширины, короткий ряд стоит по центру
  if (count <= 4) return 4;
  if (count === 5) return 3;
  // Из 3–5 колонок — та, где неполный последний ряд длиннее (7 этапов: 4 + 3, а не 3 + 3 + 1)
  let columns = 3;
  for (const option of [5, 4, 3]) {
    if ((count % option || option) > (count % columns || columns)) columns = option;
  }
  return columns;
}

function handlePointerMove(event: PointerEvent<HTMLDivElement>) {
  trackSpotlight(event.currentTarget, event.clientX, event.clientY);
}

/**
 * Блок «Этапы работ»: номера этапов, соединённые линией, и карточки с описанием —
 * в оформлении аккордеонов разделов и карточек категорий.
 */
export function StepsTimeline({
  steps,
  title = DEFAULT_TITLE,
  ariaLabel = title,
}: StepsTimelineProps) {
  const { ref, state } = useScrollReveal<HTMLOListElement>();

  return (
    <section className={styles.section} aria-label={ariaLabel}>
      <h2 className={styles.sectionTitle}>{title}</h2>
      <ol
        ref={ref}
        className={styles.list}
        data-reveal={state === 'none' ? undefined : state}
        data-columns={desktopColumns(steps.length)}
      >
        {steps.map((step, index) => (
          <li
            key={`${index}-${step.title}`}
            className={styles.item}
            style={{ '--index': index } as CSSProperties}
          >
            {/* Номер этапа и линия к следующему — декор, для скринридеров считывается список */}
            <span className={styles.rail} aria-hidden="true">
              <span className={styles.badge}>{formatIndex(index)}</span>
              <span className={styles.connector} />
            </span>
            <div className={styles.card} onPointerMove={handlePointerMove}>
              <h3 className={styles.stepTitle}>{step.title}</h3>
              {step.description?.trim() ? (
                <p className={styles.stepDescription}>{step.description}</p>
              ) : null}
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
