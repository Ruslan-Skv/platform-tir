'use client';

import { Suspense, useEffect, useState } from 'react';

import { usePathname, useSearchParams } from 'next/navigation';
import Script from 'next/script';

import { useCompanyProfile } from '@/shared/lib/contexts/SitePublicConfigContext';
import {
  getYandexMetrikaCounterId,
  startYandexMetrika,
  stopYandexMetrika,
  trackYandexMetrikaPageview,
} from '@/shared/lib/yandex-metrika';

/** Закрытая часть приложения: на её адресах счётчик не запускается (включая 404 внутри /admin). */
const PRIVATE_PATH_PREFIX = '/admin';

/** На сервере адреса нет — считаем, что счётчик разрешён; на клиенте решает первый рендер. */
function isMetrikaAllowedHere(): boolean {
  return typeof window === 'undefined' || !window.location.pathname.startsWith(PRIVATE_PATH_PREFIX);
}

/**
 * Счётчик Яндекс.Метрики публичной части: админка живёт вне layout'ов с ним, а на её адресах
 * он не запускается сам. Изменения адреса внутри SPA счётчик сам не видит — показ
 * отправляется при каждой смене адреса.
 */
export function YandexMetrika() {
  // Номер счётчика — из профиля компании: у каждого экземпляра свой при одном образе на всех
  const { yandexMetrikaCounterId } = useCompanyProfile();
  const counterId = getYandexMetrikaCounterId(yandexMetrikaCounterId);
  if (!counterId) return null;

  // В статичных страницах useSearchParams требует Suspense — иначе страница рендерится на клиенте
  return (
    <Suspense fallback={null}>
      <Metrika counterId={counterId} />
    </Suspense>
  );
}

function Metrika({ counterId }: { counterId: number }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  // Адрес — из window, а не из usePathname: у статичной страницы 404 роутер не знает настоящий
  // адрес. Решение принимается один раз, при первом рендере на клиенте.
  const [isAllowed] = useState(isMetrikaAllowedHere);

  // Счётчик живёт, пока публичная часть в DOM
  useEffect(() => () => stopYandexMetrika(counterId), [counterId]);

  useEffect(() => {
    if (!isAllowed) return;
    // Первый показ счётчик отправляет сам при подключении
    if (startYandexMetrika(counterId)) return;
    const searchPart = search ? `?${search}` : '';
    trackYandexMetrikaPageview(counterId, `${window.location.origin}${pathname}${searchPart}`);
  }, [counterId, isAllowed, pathname, search]);

  if (!isAllowed) return null;

  return (
    <Script
      id="yandex-metrika"
      src="https://mc.yandex.ru/metrika/tag.js"
      strategy="afterInteractive"
    />
  );
}
