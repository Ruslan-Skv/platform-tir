import type { PaymentExecutorSnapshot } from '@/shared/api/contract-documents/payment-links';

export type RequisiteLine = { label: string; value: string };

/** Есть ли чем платить переводом (счёт + БИК) — иначе показываем только QR. */
export function hasBankDetails(executor: PaymentExecutorSnapshot): boolean {
  return executor.settlementAccount !== '' && executor.bik !== '';
}

/** Реквизиты для перевода: только заполненные поля, ИП — без КПП и ОГРН. */
export function buildRequisiteLines(executor: PaymentExecutorSnapshot): RequisiteLine[] {
  const lines: RequisiteLine[] = [];
  const push = (label: string, value: string) => {
    if (value.trim()) lines.push({ label, value: value.trim() });
  };
  push('Получатель', executor.companyName || executor.title);
  push('ИНН', executor.inn);
  if (executor.kind !== 'ENTREPRENEUR') {
    push('КПП', executor.kpp);
    push('ОГРН', executor.ogrn);
  }
  push('ОГРНИП', executor.ogrnip);
  push('Банк получателя', executor.bankName);
  push('БИК', executor.bik);
  push('Счёт получателя', executor.settlementAccount);
  push('Корр. счёт', executor.corrAccount);
  return lines;
}

export function requisiteLinesToText(lines: RequisiteLine[]): string {
  return lines.map((line) => `${line.label}: ${line.value}`).join('\n');
}
