'use client';

import { useAuth } from '@/features/auth';

import { LoginEventsSection } from './LoginEventsSection';
import { TwoFactorSection } from './TwoFactorSection';
import { useLoginEventsSection } from './hooks/useLoginEventsSection';
import { useTwoFactorSection } from './hooks/useTwoFactorSection';

/**
 * Разделы безопасности страницы авторизации: обязательность 2FA, сотрудники и журнал входов.
 * Доступны только супер-администратору — остальные роли получают 403 от API.
 */
export function AuthSecuritySections() {
  const { user } = useAuth();
  const twoFactor = useTwoFactorSection();
  const loginEvents = useLoginEventsSection();

  if (user?.role !== 'SUPER_ADMIN') return null;

  return (
    <>
      <TwoFactorSection hook={twoFactor} />
      <LoginEventsSection
        hook={loginEvents}
        retentionDays={twoFactor.state?.loginEventRetentionDays}
      />
    </>
  );
}
