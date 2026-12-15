import type { Metadata } from 'next';

import { SiteNotFoundPage } from '@/views/site/not-found/SiteNotFoundPage';

/** Свой заголовок — по нему страницы 404 легко отличить в отчётах Метрики. */
export const metadata: Metadata = { title: 'Страница не найдена' };

/** 404 публичной части; у админки и квизов свои границы без счётчика. */
export default function NotFound() {
  return <SiteNotFoundPage />;
}
