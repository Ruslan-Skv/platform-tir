'use client';

import React, { useEffect, useState } from 'react';

import {
  useHomeDirectionsCards,
  useHomeDirectionsImages,
} from '@/shared/lib/hooks/useHomePageData';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import { type Category, categories } from '../../lib/constants';
import { DEFAULT_DIRECTION_IMAGES } from '../../lib/constants/homeConstants';
import styles from './CategoriesGrid.module.css';
import { CategoryCard } from './CategoryCard';

const DIRECTIONS_IMAGES_STORAGE_KEY = 'platform-tir:home-directions-images';

function normalizeDirectionImages(data: Record<string, string>): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [slug, url] of Object.entries(data)) {
    out[slug] = publicUploadUrl(url);
  }
  return out;
}

function getStoredDirectionImages(): Record<string, string> {
  if (typeof window === 'undefined') return {};
  try {
    const raw = localStorage.getItem(DIRECTIONS_IMAGES_STORAGE_KEY);
    if (!raw) return {};
    const data = JSON.parse(raw);
    return data && typeof data === 'object' ? data : {};
  } catch {
    return {};
  }
}

function setStoredDirectionImages(data: Record<string, string>): void {
  if (typeof window === 'undefined') return;
  try {
    localStorage.setItem(DIRECTIONS_IMAGES_STORAGE_KEY, JSON.stringify(data));
  } catch {
    // ignore
  }
}

export const CategoriesGrid: React.FC = () => {
  // Дефолты на SSR и первом клиентском кадре — иначе localStorage/React Query дают другие URL и ломают гидрацию.
  const [directionImages, setDirectionImages] = useState<Record<string, string>>(
    () => DEFAULT_DIRECTION_IMAGES
  );
  const { data: fetchedImages } = useHomeDirectionsImages();
  // Привязки к разделам навигации и счётчики товаров (из API, без localStorage-кэша — не должны протухать)
  const { data: directionCards } = useHomeDirectionsCards();

  useEffect(() => {
    if (fetchedImages && Object.keys(fetchedImages).length > 0) {
      const normalized = normalizeDirectionImages(fetchedImages);
      setStoredDirectionImages(normalized);
      setDirectionImages(normalized);
      return;
    }
    const stored = getStoredDirectionImages();
    if (Object.keys(stored).length > 0) {
      setDirectionImages(normalizeDirectionImages(stored));
    }
  }, [fetchedImages]);

  const categoriesWithImages: Category[] = categories.map((cat) => {
    const card = directionCards?.find((item) => item.slug === cat.slug);
    return {
      ...cat,
      image: directionImages[cat.slug] || cat.image,
      href: card?.link ?? null,
      showProductCount: card?.showProductCount ?? false,
      productCount: card?.productCount ?? null,
    };
  });

  return (
    <section className={styles.categories}>
      <div className={styles.container}>
        <div className={styles.header}>
          <h2 className={styles.title}>Наши направления</h2>
          <p className={styles.subtitle}>Полный спектр услуг для вашего интерьера</p>
        </div>

        <div className={styles.grid}>
          {categoriesWithImages.map((category) => (
            <CategoryCard key={category.id} category={category} />
          ))}
        </div>
      </div>
    </section>
  );
};
