import { BankEntryType, PaymentForm, Prisma } from '@prisma/client';

/** Сопоставление способов оплаты ДП с типами зачислений банка. Наличные и
 *  переводы на ЛК не сверяются: они не приходят на расчётный счёт как оплаты
 *  договоров — их сверяет вручную супер-админ (золотая галочка в журнале ДП). */
export const PAYMENT_FORM_TO_ENTRY_TYPE: Partial<Record<PaymentForm, BankEntryType>> = {
  TERMINAL: 'TERMINAL_QR',
  QR: 'TERMINAL_QR',
  INVOICE: 'INVOICE_PAYMENT',
  BANK_APP: 'TERMINAL_QR',
};

export const RECONCILABLE_FORMS = Object.keys(PAYMENT_FORM_TO_ENTRY_TYPE) as PaymentForm[];

/** Названия способов — для сообщений сверки. */
export const PAYMENT_FORM_LABELS: Record<PaymentForm, string> = {
  CASH: 'Наличные',
  TERMINAL: 'Терминал',
  QR: 'QR-код',
  INVOICE: 'По счёту',
  LC_TRANSFER: 'Перевод на ЛК',
  BANK_APP: 'Банк. прилож',
};

export const ENTRY_TYPE_LABELS: Record<BankEntryType, string> = {
  TERMINAL_QR: 'Терминал + QR + банк прил.',
  INVOICE_PAYMENT: 'По счёту',
  LC_TRANSFER: 'Перевод на ЛК',
};

/** Допуск сравнения сумм (половина копейки). */
export const AMOUNT_EPS = 0.005;

export const MANAGER_SELECT = { id: true, email: true, firstName: true, lastName: true } as const;

export const MOVEMENT_INCLUDE = {
  manager: { select: MANAGER_SELECT },
} as const;

export const ENTRY_INCLUDE = {
  createdBy: { select: MANAGER_SELECT },
  bankReconciliationLinks: { include: { moneyMovement: { include: MOVEMENT_INCLUDE } } },
} as const;

/** Оплата ДП с менеджером — как её грузит сверка. */
export type MovementRow = Prisma.MoneyMovementGetPayload<{ include: typeof MOVEMENT_INCLUDE }>;

/** Зачисление банка со связями и оплатами по ним. */
export type EntryRow = Prisma.BankEntryGetPayload<{ include: typeof ENTRY_INCLUDE }>;

export function movementName(
  user: { email: string; firstName: string | null; lastName: string | null } | null,
) {
  return user
    ? [user.lastName, user.firstName].filter(Boolean).join(' ').trim() || user.email
    : null;
}

export function isoDate(date: Date): string {
  return date.toISOString().slice(0, 10);
}

export function addDays(iso: string, days: number): string {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export function toNumber(value: Prisma.Decimal | null | undefined): number {
  return value ? value.toNumber() : 0;
}

/** Валовая сумма зачисления: поступление + комиссия + возврат. */
export function entryTotal(entry: {
  amount: Prisma.Decimal;
  fee: Prisma.Decimal;
  refund: Prisma.Decimal;
}): number {
  return toNumber(entry.amount) + toNumber(entry.fee) + toNumber(entry.refund);
}

export function linksCovered(links: { amount: Prisma.Decimal }[]): number {
  return links.reduce((acc, link) => acc + link.amount.toNumber(), 0);
}

/** Краткая форма оплаты ДП для экрана сверки. */
export function serializeMovement(
  row: MovementRow,
  linkedAmount: number,
  hiddenExecutors: Set<string>,
) {
  const amount = row.amount.toNumber();
  // Исполнитель («Мебель»): в справочнике реквизитов можно скрыть исполнителя
  // из сверки (showInReconciliation = false).
  const executorName =
    row.executorName && !hiddenExecutors.has(row.executorName) ? row.executorName : null;
  return {
    id: row.id,
    paymentDate: isoDate(row.paymentDate),
    amount: row.amount.toString(),
    paymentForm: row.paymentForm,
    /** Исполнитель ручной записи «Мебели», если он не скрыт из сверки. */
    executorName,
    contractNumber: row.contractNumber,
    customerName: row.customerName,
    managerName: movementName(row.manager),
    /** Сколько суммы оплаты уже зафиксировано связями. */
    linkedAmount: linkedAmount.toFixed(2),
    /** Остаток оплаты, не покрытый поступлениями. */
    remainder: Math.max(0, amount - linkedAmount).toFixed(2),
  };
}
