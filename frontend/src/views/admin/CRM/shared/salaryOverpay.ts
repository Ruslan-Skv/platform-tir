import type { RepairScheduleSalarySummary } from '@/shared/api/crm/admin-repair-schedules';

/** Переплата по з/п: выдано авансов больше полной з/п (процент выдачи > 100%). */
export function isSalaryOverpaid(salary: RepairScheduleSalarySummary | null | undefined): boolean {
  return (salary?.paidPercent ?? 0) > 100;
}

/**
 * Фамилия мастера для подписи переплаты: первое слово имени («Изместьев В.» → «Изместьев»).
 * Мастер удалён из справочника — имя целиком (это не ФИО, а подпись-замещение).
 */
export function formatInstallerSurname(
  installerName: string | null | undefined,
  installerId: string | null | undefined
): string {
  const name = (installerName ?? '').trim();
  if (!name) return 'Мастер';
  if (installerId == null) return name;
  return name.split(/\s+/)[0] ?? name;
}

/** Сумма переплаты в рублях целыми; меньше рубля — с копейками (чтобы не показать «0 ₽»). */
export function formatSalaryOverpayAmount(amount: number): string {
  const whole = Math.abs(amount) >= 0.5;
  return new Intl.NumberFormat('ru-RU', {
    style: 'currency',
    currency: 'RUB',
    minimumFractionDigits: whole ? 0 : 2,
    maximumFractionDigits: whole ? 0 : 2,
  }).format(amount);
}
