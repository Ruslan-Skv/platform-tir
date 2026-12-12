import { applyFromDateMinIso, describeApplyFrom, resolveApplyFromDate } from './applyFromDate';

/** 12.12.2026 13:20 по Москве. */
const NOW = new Date('2026-12-12T10:20:30.000Z');

describe('resolveApplyFromDate', () => {
  it('с момента сохранения — дата не нужна и не передаётся', () => {
    expect(resolveApplyFromDate('now', '', NOW)).toEqual({ ok: true });
    expect(resolveApplyFromDate('now', '2020-01-01', NOW)).toEqual({ ok: true });
  });

  it('с даты: будущая дата передаётся как есть', () => {
    expect(resolveApplyFromDate('date', '2026-12-20', NOW)).toEqual({
      ok: true,
      applyFromDate: '2026-12-20',
    });
    expect(resolveApplyFromDate('date', ' 2027-01-01 ', NOW)).toEqual({
      ok: true,
      applyFromDate: '2027-01-01',
    });
  });

  it('прошедшая дата — ошибка: задним числом настройки не меняются', () => {
    const result = resolveApplyFromDate('date', '2026-12-11', NOW);
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.error).toContain('задним числом');
  });

  it('пустая, некорректная или несуществующая дата — ошибка', () => {
    expect(resolveApplyFromDate('date', '', NOW).ok).toBe(false);
    expect(resolveApplyFromDate('date', '20.12.2026', NOW).ok).toBe(false);
    expect(resolveApplyFromDate('date', '2026-02-31', NOW).ok).toBe(false);
  });

  it('сегодня считается по Москве: в 01:30 Москвы 13-го «вчера» уже прошло', () => {
    const afterMidnightMoscow = new Date('2026-12-12T22:30:00.000Z');
    expect(applyFromDateMinIso(afterMidnightMoscow)).toBe('2026-12-13');
    expect(resolveApplyFromDate('date', '2026-12-12', afterMidnightMoscow).ok).toBe(false);
    expect(resolveApplyFromDate('date', '2026-12-13', afterMidnightMoscow)).toEqual({
      ok: true,
      applyFromDate: '2026-12-13',
    });
  });
});

describe('describeApplyFrom', () => {
  const formatFrom = (iso: string) => `с ${iso}`;

  it('без даты — «с момента сохранения», с датой — её подпись', () => {
    expect(describeApplyFrom(undefined, formatFrom)).toBe('с момента сохранения');
    expect(describeApplyFrom('2026-12-20', formatFrom)).toBe('с 2026-12-20');
  });
});
