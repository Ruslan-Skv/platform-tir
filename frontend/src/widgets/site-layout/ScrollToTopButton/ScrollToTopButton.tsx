'use client';

import { ArrowUpIcon } from '@heroicons/react/24/outline';

import { useCallback } from 'react';

import { useHeaderScrolled } from '@/widgets/header/useHeaderScrolled';

import styles from './ScrollToTopButton.module.css';

/** Прокрутка (px), после которой на телефоне появляется кнопка «Наверх». */
const SCROLL_THRESHOLD = 480;

/** Зона нечувствительности (px): кнопка не мигает, когда страница стоит на границе порога. */
const SCROLL_HYSTERESIS = 80;

const REDUCED_MOTION_QUERY = '(prefers-reduced-motion: reduce)';

/**
 * Кнопка «Наверх» — плавающая, у левого края экрана (место — в css: на телефоне над нижним
 * меню, на десктопе над иконкой обратной связи): длинную страницу не приходится проматывать
 * вручную. Появляется после прокрутки на SCROLL_THRESHOLD и снова скрывается у верха страницы.
 */
export function ScrollToTopButton() {
  const visible = useHeaderScrolled(SCROLL_THRESHOLD, SCROLL_HYSTERESIS);

  const scrollToTop = useCallback(() => {
    // При системной настройке «уменьшить движение» — без плавной прокрутки
    const reducedMotion = window.matchMedia?.(REDUCED_MOTION_QUERY).matches;
    window.scrollTo({ top: 0, behavior: reducedMotion ? 'auto' : 'smooth' });
  }, []);

  if (!visible) return null;

  return (
    <button
      type="button"
      className={styles.button}
      aria-label="Прокрутить наверх"
      onClick={scrollToTop}
    >
      <ArrowUpIcon className={styles.icon} />
    </button>
  );
}
