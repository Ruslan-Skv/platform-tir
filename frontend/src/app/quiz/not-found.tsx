import type { Metadata } from 'next';

import { NotFoundPage } from '@/shared/ui/NotFoundPage';

export const metadata: Metadata = { title: 'Страница не найдена' };

/** 404 квизов — без счётчика Метрики: квизы работают на отдельных доменах и не учитываются. */
export default function QuizNotFound() {
  return <NotFoundPage withLogo={false} links={[{ href: '/', label: 'На главную' }]} />;
}
