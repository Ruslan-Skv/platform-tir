export interface DayScheduleEntry {
  enabled: boolean;
  startTime: string;
  endTime: string;
  gracePeriodMinutes: number;
}

export type WeeklySchedule = Record<string, DayScheduleEntry>;

export const WEEKDAY_ROWS = [
  { key: '1', short: 'Пн', label: 'Понедельник' },
  { key: '2', short: 'Вт', label: 'Вторник' },
  { key: '3', short: 'Ср', label: 'Среда' },
  { key: '4', short: 'Чт', label: 'Четверг' },
  { key: '5', short: 'Пт', label: 'Пятница' },
  { key: '6', short: 'Сб', label: 'Суббота' },
  { key: '7', short: 'Вс', label: 'Воскресенье' },
] as const;

export function buildWeeklyScheduleFromLegacy(fields: {
  workDayStartTime: string;
  workDayEndTime: string;
  workDaysOfWeek: number[];
  gracePeriodMinutes: number;
}): WeeklySchedule {
  const schedule: WeeklySchedule = {};
  for (const { key } of WEEKDAY_ROWS) {
    const day = parseInt(key, 10);
    schedule[key] = {
      enabled: fields.workDaysOfWeek.includes(day),
      startTime: fields.workDayStartTime,
      endTime: fields.workDayEndTime,
      gracePeriodMinutes: fields.gracePeriodMinutes,
    };
  }
  return schedule;
}

export function normalizeWeeklySchedule(
  weekly: unknown,
  legacy: {
    workDayStartTime: string;
    workDayEndTime: string;
    workDaysOfWeek: number[];
    gracePeriodMinutes: number;
  }
): WeeklySchedule {
  if (!weekly || typeof weekly !== 'object') {
    return buildWeeklyScheduleFromLegacy(legacy);
  }
  const base = buildWeeklyScheduleFromLegacy(legacy);
  const raw = weekly as Record<string, Partial<DayScheduleEntry>>;
  for (const { key } of WEEKDAY_ROWS) {
    const entry = raw[key];
    if (!entry) continue;
    base[key] = {
      enabled: entry.enabled ?? base[key]!.enabled,
      startTime: entry.startTime ?? base[key]!.startTime,
      endTime: entry.endTime ?? base[key]!.endTime,
      gracePeriodMinutes: entry.gracePeriodMinutes ?? base[key]!.gracePeriodMinutes,
    };
  }
  return base;
}

export function getWeeklyScheduleDurationMinutes(schedule: WeeklySchedule): number {
  let total = 0;
  for (const { key } of WEEKDAY_ROWS) {
    const day = schedule[key];
    if (!day?.enabled) continue;
    const start = parseTimeToMinutes(day.startTime);
    const end = parseTimeToMinutes(day.endTime);
    if (end <= start) continue;
    total += end - start;
  }
  return total;
}

export function formatWeeklyDuration(minutes: number): string {
  if (minutes <= 0) return '0 ч';
  const hours = Math.floor(minutes / 60);
  const mins = minutes % 60;
  return mins > 0 ? `${hours} ч ${mins} мин` : `${hours} ч`;
}

/** Короткое описание графика: «Пн–Пт 09:00–18:00, Сб 10:00–15:00 · 45 ч», «Вт, Чт, Сб 10:00–19:00 · 27 ч». */
export function describeWeeklySchedule(schedule: WeeklySchedule): string {
  type Run = { startKey: string; endKey: string; startTime: string; endTime: string };
  // Смежные дни с одинаковым режимом собираются в отрезки (Пн–Пт)
  const runs: Run[] = [];
  for (const { key } of WEEKDAY_ROWS) {
    const day = schedule[key];
    if (!day?.enabled) continue;
    const last = runs[runs.length - 1];
    const previousKey = String(Number(key) - 1);
    if (
      last &&
      last.endKey === previousKey &&
      last.startTime === day.startTime &&
      last.endTime === day.endTime
    ) {
      last.endKey = key;
    } else {
      runs.push({ startKey: key, endKey: key, startTime: day.startTime, endTime: day.endTime });
    }
  }
  if (runs.length === 0) return 'Нет рабочих дней';
  const short = (key: string) => WEEKDAY_ROWS.find((row) => row.key === key)?.short ?? key;
  // Идущие подряд отрезки с одинаковым режимом не дублируют время (Вт, Чт, Сб 10:00–19:00)
  const entries: { days: string[]; startTime: string; endTime: string }[] = [];
  for (const run of runs) {
    const label =
      run.startKey === run.endKey
        ? short(run.startKey)
        : `${short(run.startKey)}–${short(run.endKey)}`;
    const last = entries[entries.length - 1];
    if (last && last.startTime === run.startTime && last.endTime === run.endTime) {
      last.days.push(label);
    } else {
      entries.push({ days: [label], startTime: run.startTime, endTime: run.endTime });
    }
  }
  const parts = entries.map(
    (entry) => `${entry.days.join(', ')} ${entry.startTime}–${entry.endTime}`
  );
  return `${parts.join(', ')} · ${formatWeeklyDuration(getWeeklyScheduleDurationMinutes(schedule))}`;
}

function parseTimeToMinutes(time: string): number {
  const [h, m] = time.split(':').map((v) => parseInt(v, 10));
  return (h || 0) * 60 + (m || 0);
}

export function patchWeeklyDay(
  schedule: WeeklySchedule,
  key: string,
  patch: Partial<DayScheduleEntry>
): WeeklySchedule {
  return {
    ...schedule,
    [key]: { ...schedule[key]!, ...patch },
  };
}
