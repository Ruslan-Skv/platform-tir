'use client';

import { useEffect, useState } from 'react';

/**
 * Состояние «страница прокручена» — пассивный слушатель скролла с гистерезисом:
 * включается выше `threshold`, а выключается только заметно ниже — на ширину
 * `hysteresis`. Так смена высоты шапки (а вместе с ней и scrollY — из-за scroll
 * anchoring или подрезки прокрутки на коротких страницах) не переключает режим
 * сама по себе, туда-сюда.
 *
 * Общий для липкой шапки на десктопе (StickyHeader), «пилюль» на телефоне
 * (MobileHeader, MobileBottomNav) и кнопки «Наверх» телефона (ScrollToTopButton):
 * у каждого своё состояние со своим порогом, но одно правило переключения.
 */
export function useHeaderScrolled(threshold: number, hysteresis: number) {
  const [scrolled, setScrolled] = useState(false);

  useEffect(() => {
    // Вход в компактный режим — выше порога; выход — ниже порога на ширину гистерезиса
    const enterAt = threshold;
    const exitAt = threshold - hysteresis;
    const update = () => setScrolled((prev) => window.scrollY > (prev ? exitAt : enterAt));
    update();
    window.addEventListener('scroll', update, { passive: true });
    window.addEventListener('resize', update, { passive: true });
    return () => {
      window.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [threshold, hysteresis]);

  return scrolled;
}
