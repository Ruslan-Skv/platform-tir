import { normalizePaymentQrs } from '../../contract-document-signing/signing-session-dto';

/** Реквизиты исполнителя для оплаты по ссылке: то, что нужно для перевода (или QR). */
export type PaymentExecutorSnapshot = {
  title: string;
  kind: 'COMPANY' | 'ENTREPRENEUR' | null;
  companyName: string;
  inn: string;
  kpp: string;
  ogrn: string;
  ogrnip: string;
  legalAddress: string;
  bankName: string;
  bik: string;
  corrAccount: string;
  settlementAccount: string;
  email: string;
};

export type PaymentQr = { url: string; title: string };

type Dict = Record<string, unknown>;

function str(source: Dict | null | undefined, key: string): string {
  const value = source?.[key];
  return typeof value === 'string' || typeof value === 'number' ? String(value).trim() : '';
}

/** Карточка справочника «Реквизиты»: по названию, иначе по организации/ИНН (старые пакеты). */
export function findExecutorProfile(
  profiles: Dict[],
  picked: { title?: string; companyName?: string; inn?: string },
): Dict | null {
  const title = (picked.title ?? '').trim();
  const byTitle = title ? profiles.find((p) => str(p, 'title') === title) : undefined;
  if (byTitle) return byTitle;
  const company = (picked.companyName ?? '').trim();
  const inn = (picked.inn ?? '').trim();
  return (
    profiles.find(
      (p) => (company && str(p, 'companyName') === company) || (inn && str(p, 'inn') === inn),
    ) ?? null
  );
}

/** Банковские реквизиты карточки с учётом варианта по умолчанию (2 — дополнительный). */
function bankOf(
  profile: Dict,
): Pick<PaymentExecutorSnapshot, 'bankName' | 'bik' | 'corrAccount' | 'settlementAccount'> {
  const second =
    str(profile, 'defaultBankVariant') === '2' && str(profile, 'bankSettlementAccount2');
  const suffix = second ? '2' : '';
  return {
    bankName: str(profile, `bankName${suffix}`),
    bik: str(profile, `bankBik${suffix}`),
    corrAccount: str(profile, `bankCorrAccount${suffix}`),
    settlementAccount: str(profile, `bankSettlementAccount${suffix}`),
  };
}

/**
 * Снимок реквизитов исполнителя: карточка справочника (по выбранному профилю пакета
 * или снимку счёта) → поля формы пакета → снимок профиля из счёта.
 * Поля формы заполняют пробелы карточки (например, банк ввели вручную).
 */
export function buildExecutorSnapshot(input: {
  formExecutor?: Dict | null;
  invoiceExecutorProfile?: Dict | null;
  profiles: Dict[];
}): PaymentExecutorSnapshot {
  const form = input.formExecutor ?? {};
  const fromInvoice = input.invoiceExecutorProfile ?? null;
  const profile =
    findExecutorProfile(input.profiles, {
      title: str(form, 'selectedProfileTitle') || str(fromInvoice, 'title'),
      companyName: str(form, 'companyName') || str(fromInvoice, 'companyName'),
      inn: str(form, 'inn') || str(fromInvoice, 'inn'),
    }) ?? (input.profiles.length === 1 ? input.profiles[0]! : null);

  const primary: Dict = profile ?? fromInvoice ?? {};
  const bank = profile
    ? bankOf(profile)
    : {
        bankName: str(form, 'bankName') || str(fromInvoice, 'bankName'),
        bik: str(form, 'bankBik') || str(fromInvoice, 'bankBik'),
        corrAccount: str(form, 'bankCorrAccount') || str(fromInvoice, 'bankCorrAccount'),
        settlementAccount:
          str(form, 'bankSettlementAccount') || str(fromInvoice, 'bankSettlementAccount'),
      };
  const kind = str(primary, 'kind') || str(form, 'executorKind');

  return {
    title: str(primary, 'title') || str(form, 'selectedProfileTitle'),
    kind: kind === 'COMPANY' || kind === 'ENTREPRENEUR' ? kind : null,
    companyName: str(primary, 'companyName') || str(form, 'companyName'),
    inn: str(primary, 'inn') || str(form, 'inn'),
    kpp: str(primary, 'kpp') || str(form, 'kpp'),
    ogrn: str(primary, 'ogrn') || str(form, 'ogrn'),
    ogrnip: str(primary, 'ogrnip') || str(form, 'ogrnip'),
    legalAddress: str(primary, 'legalAddress') || str(form, 'legalAddress'),
    ...bank,
    email: str(primary, 'email') || str(form, 'email'),
  };
}

/** QR-коды карточки профиля (до двух) для страницы оплаты. */
export function paymentQrsOfProfile(profile: Dict | null): PaymentQr[] {
  const raw = profile?.paymentQrs;
  return normalizePaymentQrs(
    Array.isArray(raw) ? (raw as Array<{ url: string; title?: string }>) : [],
  );
}

/** Снимок из JSON ссылки: битые значения → пустые строки. */
export function normalizeExecutorSnapshot(value: unknown): PaymentExecutorSnapshot {
  const empty: PaymentExecutorSnapshot = {
    title: '',
    kind: null,
    companyName: '',
    inn: '',
    kpp: '',
    ogrn: '',
    ogrnip: '',
    legalAddress: '',
    bankName: '',
    bik: '',
    corrAccount: '',
    settlementAccount: '',
    email: '',
  };
  if (!value || typeof value !== 'object' || Array.isArray(value)) return empty;
  const src = value as Dict;
  const kind = str(src, 'kind');
  return {
    title: str(src, 'title').slice(0, 160),
    kind: kind === 'COMPANY' || kind === 'ENTREPRENEUR' ? kind : null,
    companyName: str(src, 'companyName').slice(0, 160),
    inn: str(src, 'inn').slice(0, 20),
    kpp: str(src, 'kpp').slice(0, 20),
    ogrn: str(src, 'ogrn').slice(0, 20),
    ogrnip: str(src, 'ogrnip').slice(0, 20),
    legalAddress: str(src, 'legalAddress').slice(0, 300),
    bankName: str(src, 'bankName').slice(0, 240),
    bik: str(src, 'bik').slice(0, 20),
    corrAccount: str(src, 'corrAccount').slice(0, 40),
    settlementAccount: str(src, 'settlementAccount').slice(0, 40),
    email: str(src, 'email').slice(0, 120),
  };
}

/** Есть ли чем платить переводом (счёт + БИК) — иначе заказчику показываем только QR. */
export function snapshotHasBankDetails(snapshot: PaymentExecutorSnapshot): boolean {
  return snapshot.settlementAccount !== '' && snapshot.bik !== '';
}
