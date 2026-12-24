'use client';

import { useEffect, useState } from 'react';

import { getSalonOpenStatus } from '@/shared/lib/working-hours';

import { usePublicContacts } from './usePublicContacts';

/** Как часто пересчитываем, открыт ли хоть один салон (мс) — как у живого статуса в окошке. */
const TICK_MS = 30_000;

/**
 * Открыт ли сейчас хотя бы один салон из публичного блока «Контакты» — по сегодняшним часам
 * каждого салона. Нужно шапке заранее, для индикатора на иконке локации, поэтому контакты
 * запрашиваются сразу; кэш общий с окошком контактов (usePublicContacts), так что запрос
 * остаётся один. Пока данные не получены — false. Пересчитывается каждые полминуты:
 * индикатор гаснет и загорается без перезагрузки страницы.
 */
export function useAnySalonOpen(): boolean {
  const { data } = usePublicContacts();
  const [now, setNow] = useState<Date | null>(null);

  useEffect(() => {
    setNow(new Date());
    const timer = setInterval(() => setNow(new Date()), TICK_MS);
    return () => clearInterval(timer);
  }, []);

  return Boolean(
    now &&
    data?.salons.some(
      (salon) => getSalonOpenStatus(salon.today, salon.nextOpenAt, now).state === 'open'
    )
  );
}
