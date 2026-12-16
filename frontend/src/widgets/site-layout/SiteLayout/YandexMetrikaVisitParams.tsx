'use client';

import { useEffect } from 'react';

import { useUserAuth } from '@/features/auth/context/UserAuthContext';
import { setYandexMetrikaVisitParams } from '@/shared/lib/yandex-metrika';

/**
 * Помечает визит в Метрике авторизацией и ролью посетителя: по этим параметрам строятся
 * сегменты и отчёт «Параметры визитов» — например, что смотрят сотрудники, а что покупатели.
 * Ничего не рисует; живёт внутри UserAuthProvider.
 */
export function YandexMetrikaVisitParams() {
  const { user, isAuthenticated, isLoading } = useUserAuth();
  const role = user?.role;

  useEffect(() => {
    // Пока сессия проверяется, метка была бы неверной
    if (isLoading) return;
    setYandexMetrikaVisitParams(
      isAuthenticated ? { Авторизован: 'да', Роль: role ?? null } : { Авторизован: 'нет' }
    );
  }, [isAuthenticated, isLoading, role]);

  return null;
}
