'use client';

import { useContext, useEffect } from 'react';

import { YandexMetrika } from '@/features/yandex-metrika';
import { trackYandexMetrikaNotFoundPage } from '@/shared/lib/yandex-metrika';
import { NotFoundPage } from '@/shared/ui/NotFoundPage';
import { InsideSiteLayoutContext } from '@/widgets/site-layout';

/**
 * Страница 404 публичной части. При переходе без перезагрузки Next рисует её в слоте layout'а
 * сайта — там счётчик уже подключён и есть своя шапка. При прямой загрузке она одна под корневым
 * layout'ом: тогда счётчик подключается здесь (иначе 404 не попадают в Метрику) и страница
 * рисуется как отдельная.
 */
export function SiteNotFoundPage() {
  const insideSiteLayout = useContext(InsideSiteLayoutContext);

  // Визит помечается как 404 (см. trackYandexMetrikaNotFoundPage). Адрес — из window: роутер
  // его не знает. Счётчик подключается раньше — в layout'е сайта или компонентом ниже.
  useEffect(() => {
    trackYandexMetrikaNotFoundPage(window.location.pathname);
  }, []);

  if (insideSiteLayout) {
    return <NotFoundPage withLogo={false} fullScreen={false} />;
  }

  return (
    <>
      <YandexMetrika />
      <NotFoundPage />
    </>
  );
}
