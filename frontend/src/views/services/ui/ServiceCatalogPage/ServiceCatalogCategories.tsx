'use client';

import { ArrowRightIcon, WrenchScrewdriverIcon } from '@heroicons/react/24/outline';

import type { CSSProperties, PointerEvent } from 'react';

import Link from 'next/link';

import type { ServiceCatalogCategory } from '@/shared/api/service-catalog';
import { getSafeHref } from '@/shared/lib/sanitize';
import { serviceCatalogIconMap } from '@/shared/lib/serviceCatalogIcons';
import { useScrollReveal } from '@/shared/ui/HorizontalAccordion';

import styles from './ServiceCatalogCategories.module.css';

type ServiceCatalogCategoriesProps = {
  categories: ServiceCatalogCategory[];
};

const SECTION_TITLE = 'Выберите категорию работ';

function pluralizeWorkTypes(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'вид работ';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'вида работ';
  return 'видов работ';
}

/** Номер карточки: 01, 02… */
function formatIndex(index: number): string {
  return String(index + 1).padStart(2, '0');
}

/** Карточка-ссылка категории: значок, название и число видов работ. */
function CategoryCard({ cat, index }: { cat: ServiceCatalogCategory; index: number }) {
  // Координаты курсора пишем прямо в стили карточки (не через state):
  // меняются только CSS-переменные подсветки, раскладка не пересчитывается
  const handlePointerMove = (event: PointerEvent<HTMLAnchorElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    event.currentTarget.style.setProperty('--mx', `${event.clientX - rect.left}px`);
    event.currentTarget.style.setProperty('--my', `${event.clientY - rect.top}px`);
  };

  // Картинка и фон карточки из админки в блоке не показываем — только значок
  const IconComponent = (cat.icon && serviceCatalogIconMap[cat.icon]) || WrenchScrewdriverIcon;
  const positionCount = cat.totalWorkTypes ?? cat.items.length;
  const description = cat.description?.trim();

  return (
    <li className={styles.item} style={{ '--index': index } as CSSProperties}>
      <Link
        href={getSafeHref(`/catalog/services/${cat.slug}`)}
        className={styles.card}
        onPointerMove={handlePointerMove}
      >
        <span className={styles.iconTile}>
          <IconComponent aria-hidden="true" />
        </span>
        <span className={styles.index} aria-hidden="true">
          {formatIndex(index)}
        </span>
        <h3 className={styles.title}>{cat.name}</h3>
        {description ? <p className={styles.description}>{description}</p> : null}
        <span className={styles.count}>
          {positionCount > 0
            ? `${positionCount} ${pluralizeWorkTypes(positionCount)}`
            : 'Подробнее'}
        </span>
        <span className={styles.arrow} aria-hidden="true">
          <span className={styles.arrowWindow}>
            <span className={styles.arrowIcons}>
              <ArrowRightIcon />
              <ArrowRightIcon />
            </span>
          </span>
        </span>
      </Link>
    </li>
  );
}

/**
 * Блок «Выберите категорию работ» — карточки-ссылки со значками категорий
 * в оформлении аккордеонов разделов «Мебель» и «Натяжные потолки».
 */
export function ServiceCatalogCategories({ categories }: ServiceCatalogCategoriesProps) {
  const { ref, state } = useScrollReveal<HTMLUListElement>();

  return (
    <section className={styles.section} aria-label="Категории работ">
      <h2 className={styles.sectionTitle}>{SECTION_TITLE}</h2>
      <ul ref={ref} className={styles.list} data-reveal={state === 'none' ? undefined : state}>
        {categories.map((cat, index) => (
          <CategoryCard key={cat.id} cat={cat} index={index} />
        ))}
      </ul>
    </section>
  );
}
