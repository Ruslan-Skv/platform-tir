'use client';

import { useEffect } from 'react';

import { useRouter } from 'next/navigation';

import { useAuth } from '@/features/auth';
import {
  INSTANCE_SETUP_PATH,
  isInstanceSetupDismissed,
  isInstanceSetupPath,
} from '@/shared/config/instance-setup';
import { useCompanyProfile } from '@/shared/lib/contexts/SitePublicConfigContext';

/**
 * Новый экземпляр: профиль компании пуст, поэтому сайт не знает, чьё имя показывать.
 * Супер-администратора после входа отправляем в мастер первого входа (один раз за сеанс —
 * «Заполнить позже» отключает до закрытия вкладки). Остальных ролей не трогаем.
 */
export function useInstanceSetupRedirect(pathname: string | null): void {
  const router = useRouter();
  const { user, isAuthenticated, isLoading } = useAuth();
  const { name } = useCompanyProfile();

  useEffect(() => {
    if (isLoading || !isAuthenticated || user?.role !== 'SUPER_ADMIN') return;
    if (isInstanceSetupPath(pathname)) return;
    if (name.trim() !== '') return;
    if (isInstanceSetupDismissed()) return;
    router.replace(INSTANCE_SETUP_PATH);
  }, [isAuthenticated, isLoading, name, pathname, router, user?.role]);
}
