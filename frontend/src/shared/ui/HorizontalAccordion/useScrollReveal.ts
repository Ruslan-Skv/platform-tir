'use client';

import { useEffect, useRef, useState } from 'react';

export type ScrollRevealState = 'none' | 'pending' | 'shown';

/**
 * Появление блока при прокрутке: 'pending' — блок ещё не доскроллили (его можно
 * спрятать до анимации), 'shown' — блок вошёл в кадр. Если блок после загрузки уже
 * на экране, остаётся 'none' — видимая страница не «моргает».
 */
export function useScrollReveal<T extends Element>() {
  const ref = useRef<T>(null);
  const [state, setState] = useState<ScrollRevealState>('none');

  useEffect(() => {
    const node = ref.current;
    if (!node || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return;
    if (node.getBoundingClientRect().top < window.innerHeight) return;

    setState('pending');
    const observer = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setState('shown');
        observer.disconnect();
      },
      { rootMargin: '0px 0px -10% 0px' }
    );
    observer.observe(node);
    return () => observer.disconnect();
  }, []);

  return { ref, state };
}
