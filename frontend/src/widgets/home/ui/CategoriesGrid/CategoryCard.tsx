import React from 'react';

import Link from 'next/link';

import { formatProductsCount } from '@/shared/lib/pluralize-products';

import type { Category } from '../../lib/constants';
import styles from './CategoriesGrid.module.css';

interface CategoryCardProps {
  category: Category;
}

export const CategoryCard: React.FC<CategoryCardProps> = ({ category }) => {
  const showCount = category.showProductCount && category.productCount != null;

  const content = (
    <>
      <div
        className={styles.cardImage}
        style={category.image ? { backgroundImage: `url(${category.image})` } : undefined}
      >
        {category.isSale && <span className={styles.saleBadge}>Акция</span>}
      </div>
      <div className={styles.cardContent}>
        <h3 className={styles.cardTitle}>{category.name}</h3>
        <p className={styles.cardDescription}>{category.description}</p>
        <div className={styles.cardFooter}>
          {showCount && (
            <span className={styles.productCount}>
              {formatProductsCount(category.productCount as number)}
            </span>
          )}
          <span className={styles.arrow} aria-hidden="true">
            →
          </span>
        </div>
      </div>
    </>
  );

  const className = `${styles.card} ${category.isSale ? styles.saleCard : ''}`;

  // Карточка — ссылка в привязанный раздел навигации (настраивается в админке); без привязки — просто плитка.
  if (category.href) {
    return (
      <Link href={category.href} className={className}>
        {content}
      </Link>
    );
  }

  return <div className={className}>{content}</div>;
};
