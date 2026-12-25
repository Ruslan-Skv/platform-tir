'use client';

import React, {
  type RefObject,
  forwardRef,
  useEffect,
  useImperativeHandle,
  useRef,
  useState,
} from 'react';

import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import styles from './HeroSection.module.css';

export const HERO_FADE = {
  /** Сколько фото стоит в покое после перехода — до начала следующего (с); как в режиме распада. */
  calmSeconds: 6,
  /** Старое фото гаснет, новое проявляется (с) — столько же идёт transition у fadeLayer в HeroSection.module.css. */
  fadeSeconds: 1.2,
} as const;

export interface HeroFadeHandle {
  /** Перейти к слайду с перекрытием. На текущем слайде игнорируется. */
  goTo: (index: number) => void;
}

interface HeroFadeSlideshowProps {
  slides: { id: string; imageUrl: string }[];
  /** Рамка слайд-шоу (HeroSection) — по ней видно, на экране ли блок. */
  boxRef: RefObject<HTMLDivElement | null>;
  /** Активный слайд — в начале каждого перехода. */
  onChange: (index: number) => void;
}

/**
 * Слайд-шоу «плавное перекрытие»: фото лежат стопкой, активное непрозрачно. Смена слайда ведёт
 * старое фото к нулевой прозрачности, а новое — от нулевой к полной; сама анимация — CSS-переход
 * (fadeLayer в HeroSection.module.css). Все фото остаются в разметке, так что картинка следующего
 * слайда успевает загрузиться до перехода. Точки под слайдами переключают слайды — goTo.
 *
 * При системном «уменьшить движение» фото меняются сразу. Скрытой вкладке и блоку за экраном
 * переходы не нужны.
 */
export const HeroFadeSlideshow = forwardRef<HeroFadeHandle, HeroFadeSlideshowProps>(
  function HeroFadeSlideshow({ slides, boxRef, onChange }, ref) {
    const onChangeRef = useRef(onChange);
    const goToRef = useRef<((index: number) => void) | null>(null);
    const [index, setIndex] = useState(0);

    const urls = slides.map((slide) => publicUploadUrl(slide.imageUrl));
    const urlKey = urls.join('\n');

    useEffect(() => {
      onChangeRef.current = onChange;
    }, [onChange]);

    useImperativeHandle(ref, () => ({ goTo: (target) => goToRef.current?.(target) }), []);

    useEffect(() => {
      const box = boxRef.current;
      const count = urls.length;
      if (!box || count <= 1) return;
      // Набор слайдов сменился — показываем первый
      setIndex(0);

      const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)');
      let disposed = false;
      let inView = true;
      let timerId = 0;
      let current = 0;

      const isActive = () => inView && !document.hidden;

      const goTo = (target: number) => {
        if (target < 0 || target >= count || target === current) return;
        current = target;
        setIndex(target);
        onChangeRef.current?.(target);
        scheduleAuto();
      };

      /** Следующая смена — через покой после окончания текущего перехода. */
      const scheduleAuto = () => {
        clearTimeout(timerId);
        if (disposed || !isActive()) return;
        // При системном «уменьшить движение» переход мгновенный
        const fadeSeconds = reducedMotion.matches ? 0 : HERO_FADE.fadeSeconds;
        timerId = window.setTimeout(
          () => goTo((current + 1) % count),
          (fadeSeconds + HERO_FADE.calmSeconds) * 1000
        );
      };
      goToRef.current = goTo;

      const handleActiveChange = () => {
        // Блок снова на виду — покой отсчитывается заново
        if (isActive()) scheduleAuto();
        else clearTimeout(timerId);
      };

      const observer =
        typeof IntersectionObserver === 'undefined'
          ? null
          : new IntersectionObserver(([entry]) => {
              inView = entry?.isIntersecting ?? true;
              handleActiveChange();
            });
      observer?.observe(box);
      document.addEventListener('visibilitychange', handleActiveChange);

      scheduleAuto();

      return () => {
        disposed = true;
        clearTimeout(timerId);
        observer?.disconnect();
        document.removeEventListener('visibilitychange', handleActiveChange);
        goToRef.current = null;
      };
      // urls пересоздаётся каждый рендер — зависимость идёт строкой адресов
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [boxRef, urlKey]);

    return (
      <>
        {slides.map((slide, i) => (
          <div
            key={slide.id}
            className={`${styles.fadeLayer} ${i === index ? styles.fadeLayerActive : ''}`}
            style={{ backgroundImage: `url(${urls[i]})` }}
          />
        ))}
      </>
    );
  }
);
