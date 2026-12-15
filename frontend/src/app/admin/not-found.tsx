import type { Metadata } from 'next';

import { NotFoundPage } from '@/shared/ui/NotFoundPage';

export const metadata: Metadata = { title: 'Страница не найдена' };

/** 404 внутри админки — без счётчика Метрики: он подключён только к публичной части. */
export default function AdminNotFound() {
  return (
    <NotFoundPage
      withLogo={false}
      fullScreen={false}
      links={[{ href: '/admin', label: 'В админку' }]}
    />
  );
}
