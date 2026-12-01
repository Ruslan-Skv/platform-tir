/**
 * Общие признаки способа оплаты для распознавания банковских выписок.
 *
 * Способ зачисления в выписке напрямую не указан, поэтому определяется по
 * косвенным признакам — ошибочное определение ломает сверку с ДП (оплаты
 * другого способа не предлагаются). Потому приоритет у надёжных признаков
 * (кто платит), а ключевые слова назначения платежа — запасной вариант:
 * назначение плательщик пишет произвольно («ОПЛАТА ПО СЧ.18,19 ОТ 11.11.2026Г.
 * ЗА МОНТАЖНЫЕ РАБОТЫ», «Оплата за монтажные работы»).
 */

import { BankEntryType } from '@prisma/client';

/** Эквайринг и СБП (терминал, QR, банк. приложение) приходят от самого банка. */
export function isAcquiringOrSbp(purpose: string): boolean {
  return /эквайринг/i.test(purpose) || /по принятым платежам/i.test(purpose);
}

/**
 * Назначение платежа похоже на оплату счёта или договора: «оплата по счёту
 * № 18», «ОПЛАТА ПО СЧ.18,19», «по договору № 12». Левая граница отсекает
 * «расчёт» и «перерасчёт».
 */
export function hasInvoiceEvidence(purpose: string): boolean {
  return (
    /(?<![а-яё])сч[её]т/i.test(purpose) ||
    /(?<![а-яё])сч\.?\s*№?\s*\d/i.test(purpose) ||
    /договор[а-яё]*(?=\s*№|\s+\d)/i.test(purpose)
  );
}

/**
 * Способ зачисления по кредитовой операции выписки.
 *
 * @param purpose назначение платежа
 * @param bankPayer платит сам банк со своего транзитного счёта (эквайринг, СБП)
 * @param payerName распознанный плательщик — организация или физлицо; null, если не распознан
 * @param isInvoicePayer считается ли такой плательщик оплатой по счёту
 */
export function detectEntryType(params: {
  purpose: string;
  bankPayer: boolean;
  payerName: string | null;
  isInvoicePayer: (payerName: string) => boolean;
}): BankEntryType {
  const { purpose, bankPayer, payerName, isInvoicePayer } = params;
  if (/перевод\s+(на\s+)?(личн|карт)/i.test(purpose)) return 'LC_TRANSFER';
  if (isAcquiringOrSbp(purpose) || bankPayer) return 'TERMINAL_QR';
  if (hasInvoiceEvidence(purpose)) return 'INVOICE_PAYMENT';
  if (payerName != null && isInvoicePayer(payerName)) return 'INVOICE_PAYMENT';
  return 'TERMINAL_QR';
}
