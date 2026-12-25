'use client';

import { useEffect, useState } from 'react';

import type { ContactManagerWorkDay } from '@/shared/lib/contacts';
import { BadgeTooltip } from '@/shared/ui/BadgeTooltip';

import { useManagersAtWork } from '../useManagersAtWork';
import styles from './ManagerWorkDayIndicator.module.css';

/** Как часто сверяемся с концом рабочего дня, пока день открыт. */
const TICK_MS = 30_000;

/** Подсказка у кружка — словами менеджера. */
const AT_WORK_TEXT = 'Я уже на работе';
const NOT_AT_WORK_TEXT = 'Пока не на работе';

export interface ManagerWorkDayIndicatorProps {
  managerId: string;
  /**
   * Рабочий день, как пришло с сервера; null — менеджер без сотрудника с учётом времени,
   * кружка не будет
   */
  workDay: ContactManagerWorkDay | null | undefined;
}

/**
 * Кружок у имени менеджера на сайте. Залит зелёным, пока менеджер на работе: открыл рабочий
 * день в «Рабочих днях», и по его графику день ещё не кончился — забытый закрыть день гаснет
 * в конце рабочего дня. Без заливки — день не открыт или уже завершён. Наведение и фокус —
 * подсказка («Я уже на работе»). Первый рендер — как на сервере (там уже учтено время);
 * дальше конец дня сверяем со своими часами, а открывание и завершение дня узнаём от сервера
 * раз в минуту (useManagersAtWork).
 */
export function ManagerWorkDayIndicator({ managerId, workDay }: ManagerWorkDayIndicatorProps) {
  const { data } = useManagersAtWork(Boolean(workDay));
  // Свежий ответ опроса точнее данных страницы; пока его нет — верим странице
  const current = data?.managers[managerId] ?? workDay ?? null;
  const isOpen = Boolean(current?.isOpen);
  const parsedEndsAt = current?.endsAt ? Date.parse(current.endsAt) : Number.NaN;
  const endsAt = Number.isNaN(parsedEndsAt) ? null : parsedEndsAt;
  /** «Сейчас» — после первого рендера: тот должен совпасть с серверным */
  const [now, setNow] = useState<number | null>(null);

  // Пока день открыт — следим за его концом по графику
  useEffect(() => {
    if (!isOpen) return;
    const update = () => setNow(Date.now());
    update();
    const timer = setInterval(update, TICK_MS);
    return () => clearInterval(timer);
  }, [isOpen, endsAt]);

  // Рабочий день по графику кончился — кружок гаснет, даже если день не закрыт в системе
  const atWork = isOpen && (now === null || endsAt === null || now < endsAt);

  if (!workDay) return null;

  const text = atWork ? AT_WORK_TEXT : NOT_AT_WORK_TEXT;
  return (
    <BadgeTooltip content={text} side="right">
      <span
        className={atWork ? `${styles.dot} ${styles.dotAtWork}` : styles.dot}
        role="img"
        aria-label={text}
        tabIndex={0}
      />
    </BadgeTooltip>
  );
}
