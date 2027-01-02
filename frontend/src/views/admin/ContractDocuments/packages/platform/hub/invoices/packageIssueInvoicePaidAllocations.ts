import type { ContractDocumentPackagePayment } from '@/shared/api/admin-contract-document-packages';

import { computePackagePaymentAllocations } from '../pipeline/packagePipeline';

/**
 * Оплачено по основаниям (договор / Д/с) — тот же расчёт, что в журнале оплат и конвейере:
 * возвраты (REFUND) уменьшают оплаченное, иначе после возврата подсказанная сумма счёта занижена.
 */
export function computePackageIssueInvoicePaidAllocations(
  paymentRows: ContractDocumentPackagePayment[]
) {
  return computePackagePaymentAllocations(paymentRows);
}

/** Итог журнала нетто: возвраты вычитаются. */
export function sumPackageIssueInvoiceJournalPaidRub(
  paymentRows: ContractDocumentPackagePayment[]
): number {
  const { contractPaidRub, byAddendum } = computePackagePaymentAllocations(paymentRows);
  return contractPaidRub + [...byAddendum.values()].reduce((a, b) => a + b, 0);
}
