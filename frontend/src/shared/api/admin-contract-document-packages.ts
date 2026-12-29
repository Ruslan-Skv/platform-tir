import { apiFetch } from '@/shared/lib/api-fetch';

/** Загрузка файлов идёт дольше обычного JSON-запроса — даём ей увеличенный таймаут. */
const FILE_UPLOAD_TIMEOUT_MS = 120_000;

const API_FALLBACK = 'http://localhost:3001/api/v1';

/**
 * В проде NEXT_PUBLIC_API_URL часто задают как `/api/v1` или `host` без схемы.
 * Одноаргументный `new URL('/path')` в браузере падает — нужна абсолютная база.
 */
function getApiBaseUrl(): string {
  const raw = (process.env.NEXT_PUBLIC_API_URL ?? '').trim();
  if (!raw) return API_FALLBACK;
  if (raw.startsWith('/')) {
    if (typeof window !== 'undefined') {
      return `${window.location.origin}${raw.replace(/\/$/, '')}`;
    }
    return API_FALLBACK;
  }
  if (!/^https?:\/\//i.test(raw)) {
    return `https://${raw.replace(/\/$/, '')}`;
  }
  return raw.replace(/\/$/, '');
}

function getAdminAuthHeaders(): HeadersInit {
  if (typeof window === 'undefined') return { 'Content-Type': 'application/json' };
  const token = localStorage.getItem('admin_token') || localStorage.getItem('user_token');
  const headers: HeadersInit = { 'Content-Type': 'application/json' };
  if (token) {
    (headers as Record<string, string>)['Authorization'] = `Bearer ${token}`;
  }
  return headers;
}

async function readAdminContractPackagesError(res: Response): Promise<string> {
  try {
    const j = (await res.json()) as { message?: string | string[] };
    if (Array.isArray(j.message)) return j.message.join('; ');
    if (typeof j.message === 'string') return j.message;
  } catch {
    /* ignore */
  }
  return `Запрос не выполнен (HTTP ${res.status})`;
}

export type ContractDocumentPackageKind =
  | 'REPAIR'
  | 'WINDOWS'
  | 'DOORS'
  | 'CEILINGS'
  | 'BLINDS'
  | 'FURNITURE';

/** Стадия пакета: «в работе», договор подписан или отказ (фиксирует менеджер). */
export type ContractDocumentPackageStatus = 'IN_PROGRESS' | 'CONTRACT_CONCLUDED' | 'REFUSED';

/** Акт договора, прикрепляемый вручную: начала работ (только «Ремонт») и сдачи-приёмки. */
export type ContractActKind = 'workStart' | 'contractClose';

/** Открытое супер-админом разрешение на замену акта — израсходуется после замены. */
export interface ContractActReplacementGrant {
  grantedById: string | null;
  grantedAt: string;
}

export type ContractActReplacementGrants = Partial<
  Record<ContractActKind, ContractActReplacementGrant>
>;

export interface ContractDocumentPackageUserRef {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

export interface ContractEstimatePresetsHistoryEntry {
  id: string;
  kind: ContractDocumentPackageKind;
  changedFields: string[];
  action: 'CREATE' | 'UPDATE' | 'ROLLBACK';
  changedAt: string;
  changedBy?: ContractDocumentPackageUserRef | null;
}

export interface ContractDocumentObjectRef {
  id: string;
  name: string;
  address: string | null;
  customerName: string | null;
}

export interface ContractDocumentPackage {
  id: string;
  kind: ContractDocumentPackageKind;
  title: string | null;
  /** По умолчанию на старых ответах API — «в работе». */
  status?: ContractDocumentPackageStatus;
  formData: Record<string, unknown>;
  documentObjectId?: string | null;
  documentObject?: ContractDocumentObjectRef | null;
  createdById: string | null;
  responsibleManagerId?: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy?: ContractDocumentPackageUserRef | null;
  responsibleManager?: ContractDocumentPackageUserRef | null;
  /** При `include` в списке пакетов — строки журнала оплат (только `amount`). */
  payments?: Array<{ amount: string | number }>;
  /** Число записей в журнале версий (для списка). Создание пакета всегда добавляет версию 1. */
  _count?: { versions: number };
  /** В списке пакетов: есть подписанные (SIGNED) сессии дистанционного подписания ЭП. */
  hasSignedSigningSessions?: boolean;
  /**
   * В списке пакетов: порог оплаты Акта начала работ этого договора, % — на момент подписания
   * (у черновика — действующий сейчас). Статус в интерфейсе считается по нему же.
   */
  workStartMinPayPct?: number;
  /** Открытые супер-админом разрешения на замену актов — по одному на каждый акт. */
  actReplacementGrants?: ContractActReplacementGrants | null;
}

export type ContractDocumentPackagePaymentForm =
  | 'CASH'
  | 'TERMINAL'
  | 'QR'
  | 'INVOICE'
  | 'LC_TRANSFER'
  | 'BANK_APP';

export type ContractDocumentPackagePaymentKind =
  | 'PREPAYMENT'
  | 'ADVANCE'
  | 'FINAL'
  | 'AMENDMENT'
  | 'REFUND';

export interface ContractDocumentPackagePaymentUserRef {
  id: string;
  email: string;
  firstName: string | null;
  lastName: string | null;
}

/** Журнал оплат по пакету документов (вкладка «Оплаты» в редакторе ремонта). */
export interface ContractDocumentPackagePayment {
  id: string;
  packageId: string;
  paymentDate: string;
  amount: string;
  paymentForm: ContractDocumentPackagePaymentForm;
  paymentType: ContractDocumentPackagePaymentKind;
  addendumNumber: number | null;
  basis: string | null;
  notes: string | null;
  recordedById: string | null;
  createdAt: string;
  updatedAt: string;
  recordedBy: ContractDocumentPackagePaymentUserRef | null;
}

export interface ContractDocumentPackagePaymentInput {
  paymentDate: string;
  amount: number;
  paymentForm: ContractDocumentPackagePaymentForm;
  paymentType: ContractDocumentPackagePaymentKind;
  addendumNumber?: number;
  basis?: string;
  notes?: string;
  /** Сотрудник, фактически принявший оплату (по умолчанию — текущий пользователь):
   *  касса ДП и колонка «Принял оплату» следуют за ним. */
  acceptedByUserId?: string;
}

/** PATCH оплаты: допускаются null для сброса текстов и номера Д/с. */
export type ContractDocumentPackagePaymentPatch = Partial<{
  paymentDate: string;
  amount: number;
  paymentForm: ContractDocumentPackagePaymentForm;
  paymentType: ContractDocumentPackagePaymentKind;
  addendumNumber: number | null;
  basis: string | null;
  notes: string | null;
  acceptedByUserId: string | null;
}>;

/** Запись журнала авансов мастеров по договору (вкладка «Авансы» в заказ-нарядах). */
export interface ContractDocumentPackageInstallerAdvance {
  id: string;
  packageId: string;
  installerId: string | null;
  /** Живое имя из справочника либо снимок, если мастер удалён. */
  installerName: string | null;
  installerGrade: string | null;
  paidAt: string;
  amount: string;
  /** Способ оплаты: CASH — наличные, BANK — банк; null — не указан (старые записи). */
  paymentMethod: ContractDocumentPackageInstallerAdvancePaymentMethod | null;
  note: string | null;
  createdById: string | null;
  createdAt: string;
  updatedAt: string;
  createdBy: ContractDocumentPackagePaymentUserRef | null;
}

/** Способ выдачи аванса мастеру: наличные или банк. */
export type ContractDocumentPackageInstallerAdvancePaymentMethod = 'CASH' | 'BANK';

export interface ContractDocumentPackageInstallerAdvanceInput {
  installerId: string;
  paidAt: string;
  /** Сумма со знаком, не ноль: аванс > 0, удержание < 0. */
  amount: number;
  paymentMethod?: ContractDocumentPackageInstallerAdvancePaymentMethod;
  note?: string;
}

/** PATCH аванса: допускается null для сброса комментария и способа оплаты. */
export type ContractDocumentPackageInstallerAdvancePatch = Partial<{
  installerId: string;
  paidAt: string;
  /** Сумма со знаком, не ноль: аванс > 0, удержание < 0. */
  amount: number;
  paymentMethod: ContractDocumentPackageInstallerAdvancePaymentMethod | null;
  note: string | null;
}>;

/** Запись журнала событий пакета (снимок метаданных без тела formData в списке). */
export interface ContractDocumentPackageVersionListItem {
  id: string;
  packageId: string;
  versionNumber: number;
  title: string | null;
  status: ContractDocumentPackageStatus;
  action?: 'CREATE' | 'UPDATE' | 'ROLLBACK';
  keyMoments?: string[];
  createdAt: string;
  savedBy?: ContractDocumentPackageUserRef | null;
}

export type ExecutorRequisiteKind = 'COMPANY' | 'ENTREPRENEUR';

/** Вариант банковских реквизитов исполнителя: основной или дополнительный. */
export type ExecutorBankVariant = 'PRIMARY' | 'SECONDARY';

/** QR-код для оплаты: картинка + заголовок блока для заказчика. */
export interface ExecutorPaymentQr {
  /** Картинка QR-кода (относительная ссылка `/uploads/...`). */
  url: string;
  /** Заголовок на странице подписания; пустой — «Оплата по QR-коду». */
  title?: string;
}

export interface ExecutorRequisiteProfile {
  title: string;
  /** Показывать исполнителя у оплат «Мебели» в сверке с банком (по умолчанию — да). */
  showInReconciliation?: boolean;
  /** ЮЛ — ОГРН и КПП; ИП — ОГРНИП, КПП обычно не применяется */
  kind?: ExecutorRequisiteKind;
  companyName?: string;
  inn?: string;
  kpp?: string;
  ogrn?: string;
  ogrnip?: string;
  legalAddress?: string;
  actualAddress?: string;
  /** Сводная строка для договоров (собирается из полей ниже при сохранении). */
  bankDetails?: string;
  bankName?: string;
  bankBik?: string;
  bankCorrAccount?: string;
  bankSettlementAccount?: string;
  /** Вариант 2 банковских реквизитов (дополнительный, можно не заполнять). */
  bankName2?: string;
  bankBik2?: string;
  bankCorrAccount2?: string;
  bankSettlementAccount2?: string;
  /** Какой вариант банковских реквизитов используется в договорах и счетах по умолчанию. */
  defaultBankVariant?: ExecutorBankVariant;
  email?: string;
  /** PDF-файл с реквизитами (относительная ссылка `/uploads/...`). */
  requisitesPdfUrl?: string;
  /** Исходное имя PDF-файла (для подписи ссылки). */
  requisitesPdfName?: string;
  /** QR-коды для оплаты (до двух), каждый со своим заголовком. */
  paymentQrs?: ExecutorPaymentQr[];
}

/** Реквизиты исполнителя в PDF; файл сохраняется на сервере, в ответе — относительный `fileUrl`. */
export async function uploadExecutorRequisitesPdf(
  file: File
): Promise<{ fileUrl: string; fileName: string }> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/executor-profiles/upload-requisites-pdf`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{ fileUrl: string; fileName: string }>;
}

/** QR-код для оплаты исполнителя (картинка); файл сохраняется на сервере, в ответе — относительный `fileUrl`. */
export async function uploadExecutorPaymentQr(
  file: File
): Promise<{ fileUrl: string; fileName: string }> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/executor-profiles/upload-payment-qr`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{ fileUrl: string; fileName: string }>;
}

/** Профиль менеджера (справочник). */
export interface ContractSignatoryProfile {
  title: string;
  crmUserId?: string;
  /** Ссылка на Office — подставляет название и телефон в бланк. */
  officeId?: string;
  directorNameNominative?: string;
  directorNameGenitive?: string;
  basis?: string;
  salesOffice?: string;
  officePhone?: string;
}

export interface ContractTemplatePreset {
  id: string;
  title: string;
  /** Вкладка документа (contract, actStart, ...). Для старых записей может отсутствовать (=contract). */
  tabId?: string;
  html: string;
  isDefault?: boolean;
  /** Архив (скрыт из выбора; восстанавливается из библиотеки). */
  archived?: boolean;
  /** Корзина (ISO); через 30 дней удаляется безвозвратно. */
  deletedAt?: string;
  deletedById?: string;
}

/** Только поля, допустимые в PUT /admin/contract-document-packages/contract-templates. */
export function sanitizeContractTemplatePresetForApi(
  item: ContractTemplatePreset
): ContractTemplatePreset {
  const tabId = item.tabId?.trim();
  const deletedAt = item.deletedAt?.trim();
  const deletedById = item.deletedById?.trim();
  return {
    id: item.id,
    title: item.title,
    html: item.html,
    ...(tabId ? { tabId } : {}),
    ...(item.isDefault != null ? { isDefault: Boolean(item.isDefault) } : {}),
    ...(item.archived != null ? { archived: Boolean(item.archived) } : {}),
    ...(deletedAt ? { deletedAt } : {}),
    ...(deletedById ? { deletedById } : {}),
  };
}

/** Объект (здание / проект): группа расчётов в списке команды. */
export interface ContractEstimateGroup {
  id: string;
  title: string;
  updatedAt?: string;
  /** Доп. наценка на все расчёты объекта, % к цене каждой позиции (0 — без наценки). */
  additionalMarkupPercent?: number;
  /** Объект в архиве: скрыт в основном списке и в выборе при оформлении договоров. */
  archived?: boolean;
  /** Вкладка списка расчётов: `deferred` — «Отложены» (ручная пауза заказчика); иначе «В работе». Прикрепление и подписание вычисляются по привязкам к договорам. */
  pipelineStage?: 'active' | 'prospect' | 'contract' | 'deferred';
  /**
   * Порядок блока объекта в общей ленте (вместе с расчётами вне объекта): меньше — выше.
   * Если не задан — позиция по дате (режим сортировки на странице).
   */
  mergeListOrder?: number;
}

export interface ContractEstimatePreset {
  id: string;
  title: string;
  categorySlug: string;
  categoryName: string;
  calculatorDraft: string;
  /** Для общего расчёта в админке: черновики по нескольким выбранным категориям. */
  calculatorDraftByCategory?: Record<string, string>;
  /** Для общего расчёта в админке: список категорий, вошедших в расчёт. */
  multiCategorySlugs?: string[];
  /** Ссылка на `ContractEstimateGroup.id`, если расчёт входит в объект. */
  groupId?: string;
  /**
   * Доп. наценка только на этот расчёт, % к цене каждой позиции.
   * Если не задано — для расчёта в объекте действует наценка объекта (`ContractEstimateGroup.additionalMarkupPercent`).
   */
  additionalMarkupPercent?: number;
  /** Замер-источник, если расчёт был создан из выполненного замера. */
  sourceMeasurementId?: string;
  /** Кто создал расчёт (User.id) — для области «Мои» в списке. */
  createdById?: string;
  /** Имя автора расчёта для колонки «Автор» (вычисляется на бэке при чтении). */
  createdByName?: string;
  /** Карточка заказчика в CRM (`Customer.id`). */
  crmCustomerId?: string;
  /** Имя заказчика для списков и подписей (из карточки CRM). */
  customerName?: string;
  /** Адрес объекта, к которому относится расчёт. */
  objectAddress?: string;
  snapshot?: {
    total: number;
    rooms: Array<{
      name: string;
      total: number;
      lines: Array<{
        name: string;
        unit: string;
        quantity: number;
        price: number;
        amount: number;
        /** Id позиции каталога; нужен для группировки по подкатегориям в модалке разделения сметы. */
        itemId?: string;
      }>;
    }>;
  } | null;
  /** Дата создания расчёта (ISO). Для старых записей может отсутствовать — тогда на списке используется эвристика по id или updatedAt. */
  createdAt?: string;
  updatedAt?: string;
  /**
   * Порядок в общей ленте для расчёта вне объекта: меньше — выше.
   * У расчётов внутри объекта не используется (см. `inGroupListOrder`).
   */
  mergeListOrder?: number;
  /** Порядок расчёта внутри объекта: меньше — выше. */
  inGroupListOrder?: number;
  /** Расчёт в архиве (отдельно от объекта): скрыт в основном списке и в выборе при оформлении договоров. */
  archived?: boolean;
  /** Вкладка списка расчётов: `deferred` — «Отложены» (ручная пауза заказчика); иначе «В работе». Прикрепление и подписание вычисляются по привязкам к договорам. */
  pipelineStage?: 'active' | 'prospect' | 'contract' | 'deferred';
  /** Направление расчёта — как при создании договора; у старых расчётов нет (трактуется как REPAIR). */
  direction?: ContractDocumentPackageKind;
  /**
   * Расчёт создан из модалки «Новый расчёт» в договоре и живёт только в нём:
   * скрыт из раздела «Расчёты» (список, фильтры, счётчики). Привязка к договору
   * и правка из договора работают как у обычных расчётов.
   */
  embeddedInPackage?: boolean;
  /**
   * Связка экземпляров одной «семьи» при разделении сметы по договорам.
   * У копий после первого сохранения границ работ совпадает с исходным расчётом.
   */
  splitBundleId?: string;
  /** ISO — расчёт в корзине (не возвращается в основном списке). */
  deletedAt?: string;
  deletedById?: string;
  /**
   * Id позиций (`wsl:<индекс помещения>:<индекс строки>`), включаемых в этот экземпляр для договора.
   * Если не задано — в договор попадает весь снимок сметы (как раньше). Пустой массив — ничего не включено (ожидается выбор в модалке).
   */
  estimateWorkScopeKeys?: string[];
}

export type ContractDocumentPackageListPipelineStatus =
  | 'IN_PROJECT'
  | 'SIGNED'
  | 'WORK_IN_PROGRESS'
  | 'CLOSED'
  | 'REFUSED';

export type GetContractDocumentPackagesParams = {
  kind?: ContractDocumentPackageKind;
  kinds?: ContractDocumentPackageKind[];
  responsibleManagerId?: string;
  /** DB-статусы пакета: IN_PROGRESS | CONTRACT_CONCLUDED | REFUSED */
  statuses?: ContractDocumentPackageStatus[];
  search?: string;
  /** Точные pipeline-статусы списка. */
  pipelineStatuses?: ContractDocumentPackageListPipelineStatus[];
  managerId?: string;
  dateFrom?: string;
  dateTo?: string;
  directionIds?: string[];
  sortBy?: 'date' | 'contractNumber' | 'status' | 'customer' | 'manager' | 'updatedAt';
  sortOrder?: 'asc' | 'desc';
  page?: number;
  limit?: number;
  includeCounts?: boolean;
  countsUserId?: string;
  countsMyDirectionIds?: string[];
  /** Явно запросить paginated-ответ (также включается при page). */
  paginated?: boolean;
  /** Только пакеты с подписанными (SIGNED) сессиями ЭП. */
  epSigned?: boolean;
};

export type ContractDocumentPackagesListCounts = {
  scope: { mine: number; my_directions: number; all: number };
  queue: Partial<Record<string, number>>;
  directions: Record<string, number>;
};

export type ContractDocumentPackagesListResponse = {
  data: ContractDocumentPackage[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
  counts?: ContractDocumentPackagesListCounts;
};

/** @param kindOrParams — kind (строка) или объект фильтров. Без page → массив (legacy). */
export async function getContractDocumentPackages(
  kindOrParams?: ContractDocumentPackageKind | GetContractDocumentPackagesParams
): Promise<ContractDocumentPackage[]> {
  const params: GetContractDocumentPackagesParams =
    typeof kindOrParams === 'string' ? { kind: kindOrParams } : (kindOrParams ?? {});
  const res = await getContractDocumentPackagesPage({ ...params, paginated: false });
  return Array.isArray(res) ? res : res.data;
}

/** Paginated list hub: всегда `{ data, total, ... }`. */
export async function getContractDocumentPackagesPage(
  params: GetContractDocumentPackagesParams = {}
): Promise<ContractDocumentPackage[] | ContractDocumentPackagesListResponse> {
  const base = getApiBaseUrl();
  const qs = new URLSearchParams();
  if (params.kind) qs.set('kind', params.kind);
  if (params.kinds && params.kinds.length > 0) {
    qs.set('kinds', [...new Set(params.kinds)].join(','));
  }
  if (params.responsibleManagerId?.trim()) {
    qs.set('responsibleManagerId', params.responsibleManagerId.trim());
  }
  if (params.statuses && params.statuses.length > 0) {
    qs.set('statuses', [...new Set(params.statuses)].join(','));
  }
  if (params.search?.trim()) {
    qs.set('search', params.search.trim());
  }
  if (params.pipelineStatuses && params.pipelineStatuses.length > 0) {
    qs.set('pipelineStatuses', [...new Set(params.pipelineStatuses)].join(','));
  }
  if (params.managerId?.trim()) {
    qs.set('managerId', params.managerId.trim());
  }
  if (params.dateFrom?.trim()) qs.set('dateFrom', params.dateFrom.trim());
  if (params.dateTo?.trim()) qs.set('dateTo', params.dateTo.trim());
  if (params.directionIds && params.directionIds.length > 0) {
    qs.set('directionIds', [...new Set(params.directionIds)].join(','));
  }
  if (params.sortBy) qs.set('sortBy', params.sortBy);
  if (params.sortOrder) qs.set('sortOrder', params.sortOrder);
  if (params.page != null) qs.set('page', String(params.page));
  if (params.limit != null) qs.set('limit', String(params.limit));
  if (params.includeCounts) qs.set('includeCounts', '1');
  if (params.countsUserId?.trim()) qs.set('countsUserId', params.countsUserId.trim());
  if (params.countsMyDirectionIds && params.countsMyDirectionIds.length > 0) {
    qs.set('countsMyDirectionIds', [...new Set(params.countsMyDirectionIds)].join(','));
  }
  if (params.paginated || params.page != null) qs.set('paginated', '1');
  if (params.epSigned) qs.set('epSigned', '1');
  const query = qs.toString();
  const url = `${base}/admin/contract-document-packages${query ? `?${query}` : ''}`;
  const res = await apiFetch(url, { headers: getAdminAuthHeaders() });
  if (!res.ok) throw new Error('Не удалось загрузить список пакетов документов');
  return res.json();
}

export async function getContractDocumentPackage(id: string): Promise<ContractDocumentPackage> {
  const res = await apiFetch(`${getApiBaseUrl()}/admin/contract-document-packages/${id}`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить пакет документов');
  return res.json();
}

export async function getContractDocumentPackagePayments(
  packageId: string
): Promise<ContractDocumentPackagePayment[]> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/payments`,
    {
      headers: getAdminAuthHeaders(),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

export async function createContractDocumentPackagePayment(
  packageId: string,
  body: ContractDocumentPackagePaymentInput
): Promise<ContractDocumentPackagePayment> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/payments`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

export async function updateContractDocumentPackagePayment(
  packageId: string,
  paymentId: string,
  body: ContractDocumentPackagePaymentPatch
): Promise<ContractDocumentPackagePayment> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/payments/${paymentId}`,
    {
      method: 'PATCH',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

export async function deleteContractDocumentPackagePayment(
  packageId: string,
  paymentId: string
): Promise<void> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/payments/${paymentId}`,
    { method: 'DELETE', headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
}

export async function getContractDocumentPackageInstallerAdvances(
  packageId: string
): Promise<ContractDocumentPackageInstallerAdvance[]> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/installer-advances`,
    {
      headers: getAdminAuthHeaders(),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/**
 * Даты создания самых ранних ведомостей мастеров по договору (id мастера → «ГГГГ-ММ-ДД») —
 * запасная дата разряда для назначений без записанной даты прикрепления к заказ-наряду.
 */
export async function getContractDocumentPackageInstallerSheetDates(
  packageId: string
): Promise<Record<string, string>> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/installer-advance-sheet-dates`,
    {
      headers: getAdminAuthHeaders(),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  const data = (await res.json()) as { dates?: Record<string, string> };
  return data.dates ?? {};
}

export async function createContractDocumentPackageInstallerAdvance(
  packageId: string,
  body: ContractDocumentPackageInstallerAdvanceInput
): Promise<ContractDocumentPackageInstallerAdvance> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/installer-advances`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

export async function updateContractDocumentPackageInstallerAdvance(
  packageId: string,
  advanceId: string,
  body: ContractDocumentPackageInstallerAdvancePatch
): Promise<ContractDocumentPackageInstallerAdvance> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/installer-advances/${advanceId}`,
    {
      method: 'PATCH',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

export async function deleteContractDocumentPackageInstallerAdvance(
  packageId: string,
  advanceId: string
): Promise<void> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/installer-advances/${advanceId}`,
    { method: 'DELETE', headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
}

export async function getContractDocumentPackageVersions(
  packageId: string
): Promise<ContractDocumentPackageVersionListItem[]> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/versions`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error('Не удалось загрузить журнал событий');
  return res.json();
}

export async function createContractDocumentPackage(body: {
  kind: ContractDocumentPackageKind;
  title?: string;
  formData?: Record<string, unknown>;
  responsibleManagerId?: string | null;
}): Promise<ContractDocumentPackage> {
  const res = await apiFetch(`${getApiBaseUrl()}/admin/contract-document-packages`, {
    method: 'POST',
    headers: getAdminAuthHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error('Не удалось создать пакет документов');
  return res.json();
}

export async function updateContractDocumentPackage(
  id: string,
  body: {
    title?: string | null;
    formData?: Record<string, unknown>;
    responsibleManagerId?: string | null;
    status?: ContractDocumentPackageStatus;
    /** Сохранить снимок в историю версий после успешного PATCH. */
    recordVersion?: boolean;
  }
): Promise<ContractDocumentPackage> {
  const res = await apiFetch(`${getApiBaseUrl()}/admin/contract-document-packages/${id}`, {
    method: 'PATCH',
    headers: getAdminAuthHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/**
 * Супер-админ: отмена подписания договора вне 5-секундного окна хаба.
 * FormData и статус пересчитываются на сервере из хранимых данных.
 */
export async function revertContractDocumentPackageSigning(
  id: string
): Promise<ContractDocumentPackage> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${id}/revert-signing`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/**
 * Супер-админ: повторное подписание после отмены — договор снова «Подписан» с прежними
 * датой заключения, суммами и подписанными Д/с. Правки после отмены сохраняются;
 * FormData пересчитывается на сервере из хранимой формы и снимка подписанного состояния.
 */
export async function reSignContractDocumentPackage(id: string): Promise<ContractDocumentPackage> {
  const res = await apiFetch(`${getApiBaseUrl()}/admin/contract-document-packages/${id}/re-sign`, {
    method: 'POST',
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/**
 * Супер-админ: отмена подписания доп. соглашения №ordinal вне 5-секундного
 * окна хаба. FormData пересчитывается на сервере из хранимых данных.
 */
export async function revertContractDocumentPackageAddendumSigning(
  id: string,
  ordinal: number
): Promise<ContractDocumentPackage> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${id}/revert-addendum-signing`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify({ ordinal }),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/** Фото акта начала работ для пакета «Ремонт»; файл сохраняется на сервере, в ответе — относительный `imageUrl`. */
export async function uploadRepairPackageWorkStartActPhoto(
  packageId: string,
  file: File
): Promise<{ imageUrl: string }> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/upload-work-start-act-photo`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{ imageUrl: string }>;
}

/** Фото акта сдачи-приёмки при закрытии договора «Ремонт»; в ответе — относительный `imageUrl`. */
export async function uploadRepairPackageContractCloseActPhoto(
  packageId: string,
  file: File
): Promise<{ imageUrl: string }> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/upload-contract-close-act-photo`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{ imageUrl: string }>;
}

/**
 * Супер-админ: открыть замену актов договора — по просьбе менеджера. После этого
 * каждый из указанных актов можно один раз заменить (новая дата и файл).
 */
export async function unlockContractDocumentPackageActReplacement(
  packageId: string,
  acts: ContractActKind[]
): Promise<ContractDocumentPackage> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/act-replacement/unlock`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify({ acts }),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/** Супер-админ: закрыть ещё не использованное разрешение на замену актов. */
export async function lockContractDocumentPackageActReplacement(
  packageId: string,
  acts: ContractActKind[]
): Promise<ContractDocumentPackage> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/act-replacement/lock`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify({ acts }),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/**
 * Замена прикреплённого акта — только при открытом супер-админом разрешении.
 * Дата акта и файл уходят одним запросом; сервер сам записывает их в хранимую форму.
 */
export async function replaceContractDocumentPackageAct(
  packageId: string,
  act: ContractActKind,
  input: { signedAt: string; file: File }
): Promise<ContractDocumentPackage> {
  const body = new FormData();
  body.append('signedAt', input.signedAt);
  body.append('file', input.file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const segment = act === 'workStart' ? 'work-start' : 'contract-close';
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/act-replacement/${segment}`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json();
}

/** Фото результатов замера (вкладка «Замер», любое направление пакета); в ответе — относительный `imageUrl`. */
export async function uploadPackageMeasurementPhoto(
  packageId: string,
  file: File
): Promise<{ imageUrl: string }> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/upload-measurement-photo`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{ imageUrl: string }>;
}

/** Скрин чека об оплате от клиента (QR/банковский перевод); в ответе — относительный `imageUrl`. */
export async function uploadPackagePaymentProofPhoto(
  packageId: string,
  file: File
): Promise<{ imageUrl: string }> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/upload-payment-proof-photo`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{ imageUrl: string }>;
}

/** Картинка с чертежом (вкладка «Чертежи», пакет «Потолки»); в ответе — относительный `imageUrl`. */
export async function uploadPackageDrawingPhoto(
  packageId: string,
  file: File
): Promise<{ imageUrl: string }> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/upload-drawing-photo`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{ imageUrl: string }>;
}

/** Файл спецификации ПВХ для пакета «Окна» (широкий набор форматов, до 50 МБ). */
export async function uploadWindowsSpecificationFile(
  packageId: string,
  file: File
): Promise<{
  fileUrl: string;
  fileName: string;
  mimeType: string | null;
  size: number | null;
}> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/upload-windows-specification-file`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{
    fileUrl: string;
    fileName: string;
    mimeType: string | null;
    size: number | null;
  }>;
}

/**
 * Дополнительный файл пакета «Окна» (вкладка «Файлы»): КП и другие исходники,
 * до 50 МБ, в исходном виде (без конвертаций).
 */
export async function uploadWindowsAdditionalFile(
  packageId: string,
  file: File
): Promise<{
  fileUrl: string;
  fileName: string;
  mimeType: string | null;
  size: number | null;
}> {
  const body = new FormData();
  body.append('file', file);
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${packageId}/upload-windows-additional-file`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json() as Promise<{
    fileUrl: string;
    fileName: string;
    mimeType: string | null;
    size: number | null;
  }>;
}

export interface RepairContractPackageTrashRow {
  id: string;
  contractNumber: string;
  customerName: string;
  title: string | null;
  deletedAt: string;
  deletedBy: ContractDocumentPackageUserRef | null;
}

/** Переместить пакет документов в корзину (мягкое удаление). */
export async function trashContractDocumentPackage(id: string): Promise<void> {
  const res = await apiFetch(`${getApiBaseUrl()}/admin/contract-document-packages/${id}`, {
    method: 'DELETE',
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
}

/** @deprecated Используйте trashContractDocumentPackage */
export async function deleteContractDocumentPackage(id: string): Promise<void> {
  return trashContractDocumentPackage(id);
}

export async function getRepairContractPackageTrash(params?: {
  search?: string;
  page?: number;
  limit?: number;
}): Promise<{
  data: RepairContractPackageTrashRow[];
  total: number;
  page: number;
  limit: number;
  totalPages: number;
}> {
  const search = new URLSearchParams({ kind: 'REPAIR' });
  if (params?.search?.trim()) search.set('search', params.search.trim());
  search.set('page', String(params?.page ?? 1));
  search.set('limit', String(Math.min(params?.limit ?? 25, 100)));
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/trash?${search}`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

export async function restoreRepairContractPackage(id: string): Promise<void> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${encodeURIComponent(id)}/restore`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
}

/** Общий шаблон договора для направления (подставляется, если у пакета нет своего HTML). */
export async function getContractDocumentGlobalTemplate(
  kind: ContractDocumentPackageKind,
  tab: string
): Promise<{ html: string | null; updatedAt: string | null }> {
  const qs = new URLSearchParams({ kind, tab });
  const url = `${getApiBaseUrl()}/admin/contract-document-packages/global-templates?${qs}`;
  const res = await apiFetch(url, { headers: getAdminAuthHeaders() });
  if (!res.ok) throw new Error('Не удалось загрузить общий шаблон');
  return res.json();
}

export async function putContractDocumentGlobalTemplate(body: {
  kind: ContractDocumentPackageKind;
  tab: string;
  html: string;
}): Promise<{ id: string; kind: string; tab: string; updatedAt: string }> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/global-templates`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить общий шаблон');
  }
  return res.json();
}

export async function getContractDocumentExecutorProfiles(
  kind: ContractDocumentPackageKind
): Promise<{ items: ExecutorRequisiteProfile[]; updatedAt: string | null }> {
  const qs = new URLSearchParams({ kind });
  const url = `${getApiBaseUrl()}/admin/contract-document-packages/executor-profiles?${qs}`;
  const res = await apiFetch(url, { headers: getAdminAuthHeaders() });
  if (!res.ok) throw new Error('Не удалось загрузить наши реквизиты');
  return res.json();
}

export async function putContractDocumentExecutorProfiles(body: {
  kind: ContractDocumentPackageKind;
  items: ExecutorRequisiteProfile[];
}): Promise<{ id: string; kind: string; tab: string; updatedAt: string }> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/executor-profiles`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить наши реквизиты');
  }
  return res.json();
}

export async function getContractDocumentSignatoryProfiles(
  kind: ContractDocumentPackageKind
): Promise<{ items: ContractSignatoryProfile[]; updatedAt: string | null }> {
  const qs = new URLSearchParams({ kind });
  const url = `${getApiBaseUrl()}/admin/contract-document-packages/signatory-profiles?${qs}`;
  const res = await apiFetch(url, { headers: getAdminAuthHeaders() });
  if (!res.ok) throw new Error('Не удалось загрузить менеджеров');
  return res.json();
}

export async function putContractDocumentSignatoryProfiles(body: {
  kind: ContractDocumentPackageKind;
  items: ContractSignatoryProfile[];
}): Promise<{ id: string; kind: string; tab: string; updatedAt: string }> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/signatory-profiles`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить менеджеров');
  }
  return res.json();
}

export type ContractNumberPreview = {
  ok: boolean;
  recommendedNumber: string | null;
  nextSequence: number | null;
  error: string | null;
  officePrefix: string | null;
  managerCode: string | null;
  surveyorCode: string | null;
  directionLetter: string | null;
  directionId: string | null;
  directionName: string | null;
  officeName: string | null;
  managerName: string | null;
  surveyorName: string | null;
};

export async function previewContractDocumentNumber(params: {
  managerUserId: string;
  surveyorUserId: string;
  officeId: string;
  kind: ContractDocumentPackageKind;
  /** Переопределение буквы направления (мебель: м / с / т). */
  numberLetterOverride?: string;
  /** Пакет, для которого открыто поле номера: его номер/резерв не «занят» для себя. */
  packageId?: string | null;
}): Promise<ContractNumberPreview> {
  const qs = new URLSearchParams({
    managerUserId: params.managerUserId,
    surveyorUserId: params.surveyorUserId,
    officeId: params.officeId,
    kind: params.kind,
  });
  if (params.numberLetterOverride?.trim()) {
    qs.set('numberLetterOverride', params.numberLetterOverride.trim());
  }
  if (params.packageId?.trim()) {
    qs.set('packageId', params.packageId.trim());
  }
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/contract-number/preview?${qs}`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json();
}

export type ContractNumberHold = {
  number: string;
  expiresAt: string;
  source: 'manual' | 'signing';
};

/** Ручная бронь выбранных в форме номеров за пакетом — на 5 суток. */
export async function reserveContractDocumentNumbers(params: {
  packageId: string;
  managerUserId: string;
  surveyorUserId: string;
  officeId: string;
  numbers: string[];
}): Promise<{ holds: ContractNumberHold[] }> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/contract-number/hold`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(params),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/** Активные резервы номеров пакета (ручная бронь и бронь сессий ЭП). */
export async function getContractDocumentNumberHolds(
  packageId: string
): Promise<{ holds: ContractNumberHold[] }> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/contract-number/hold?packageId=${encodeURIComponent(packageId)}`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/** Супер-админ: снять бронь — освобождает резервы и номера пакета в реестре. */
export async function releaseContractDocumentNumberHolds(
  packageId: string
): Promise<{ holds: ContractNumberHold[] }> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/contract-number/hold/release`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify({ packageId }),
    }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

export async function allocateContractDocumentNumber(body: {
  managerUserId: string;
  surveyorUserId: string;
  officeId: string;
  kind: ContractDocumentPackageKind;
  numberLetterOverride?: string;
}): Promise<ContractNumberPreview> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/contract-number/allocate`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json();
}

/**
 * Настройки расчётов по договорам (влияют на заказ-наряды, оплаты и зарплаты): действуют
 * с момента времени. Подписанный договор берёт значения на момент подписания, черновик —
 * действующие сейчас, поэтому смена настроек не меняет заключённые договоры.
 */
export type ContractCalcSettings = {
  /** Наценка заказ-наряда товарного направления (Окна/Двери/Жалюзи/Потолки), %. */
  windowsWorkOrderMarkupPercent: number;
  /** Стоимость одного угла в заказ-наряде потолков, ₽; null — строка «Углы» не добавляется. */
  ceilingsWorkOrderCornerPrice: number | null;
  /** Наценка заказ-наряда по ремонту, %; null — берётся из данных пакета. */
  repairWorkOrderMarkupPercent: number | null;
  /** Налог заказ-наряда по ремонту, %; null — берётся из данных пакета. */
  repairWorkOrderTaxPercent: number | null;
  /** Минимальная оплата для Акта начала работ по ремонту, % (1–100). */
  repairWorkStartMinPayPercent: number;
};

/** Строка истории настроек расчётов направления. */
export type ContractCalcSettingsHistoryItem = {
  id: string;
  /** Момент начала действия, ISO. */
  dateFrom: string;
  /** PAST — уже заменён следующим; ACTIVE — действует сейчас; FUTURE — запланирован и ещё не начался. */
  status: 'PAST' | 'ACTIVE' | 'FUTURE';
  /** Когда и кто сохранил период. */
  createdAt: string | null;
  changedByName: string | null;
} & ContractCalcSettings;

/** Настройки расчётов конкретного договора: подписанный — на момент подписания, черновик — сейчас. */
export type ContractDocumentPackageEffectiveSettings = ContractCalcSettings & {
  packageId: string;
  kind: ContractDocumentPackageKind;
  /** Момент, на который взяты значения: подписание договора или сейчас. */
  anchor: string;
};

export type RepairContractSettings = {
  defaultWorkPeriodDays: number;
  updatedAt: string | null;
  /** Глобальная наценка заказ-наряда по ремонту (null — не задана, берётся из данных пакета). */
  workOrderMarkupPercent?: number | null;
  /** Глобальный налог заказ-наряда по ремонту (null — не задан, берётся из данных пакета). */
  workOrderTaxPercent?: number | null;
  /** Минимальная оплата для Акта начала работ по ремонту, % (1–100). */
  workStartMinPayPercent?: number | null;
  /** История порога оплаты, налога и наценки заказ-наряда — от новых к старым. */
  history?: ContractCalcSettingsHistoryItem[];
};

export type WindowsContractSettings = RepairContractSettings & {
  windowsWorkOrderMarkupPercent: number;
};

export type WorkPeriodSettingsByKind = RepairContractSettings & {
  kind: ContractDocumentPackageKind;
  windowsWorkOrderMarkupPercent?: number;
  /** Стоимость одного угла в заказ-наряде потолков, ₽ (только CEILINGS); null — не задана. */
  ceilingsWorkOrderCornerPrice?: number | null;
};

export type ApplyWorkPeriodToAllPackagesResult = {
  updated: number;
  workPeriodDays: number;
  skippedSigned?: number;
  skippedManual?: number;
  kind?: ContractDocumentPackageKind;
};

export async function getContractDocumentWorkPeriodSettings(
  kind: ContractDocumentPackageKind
): Promise<WorkPeriodSettingsByKind> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/work-period-settings?kind=${encodeURIComponent(kind)}`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error('Не удалось загрузить настройки срока договора');
  return res.json();
}

export async function putContractDocumentWorkPeriodSettings(body: {
  kind: ContractDocumentPackageKind;
  defaultWorkPeriodDays: number;
}): Promise<WorkPeriodSettingsByKind> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/work-period-settings`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить настройки срока');
  }
  return res.json();
}

export async function applyWorkPeriodToAllPackagesByKind(body: {
  kind: ContractDocumentPackageKind;
  workPeriodDays: number;
}): Promise<ApplyWorkPeriodToAllPackagesResult> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/work-period-settings/apply-to-all`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось обновить срок во всех договорах');
  }
  return res.json();
}

export async function getContractDocumentRepairSettings(): Promise<RepairContractSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/repair-settings`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error('Не удалось загрузить настройки договоров ремонта');
  return res.json();
}

export async function putContractDocumentRepairSettings(body: {
  defaultWorkPeriodDays?: number;
  /** Минимальная оплата для Акта начала работ по ремонту, % (1–100). */
  workStartMinPayPercent?: number;
  /** С какого дня действует порог оплаты: «ГГГГ-ММ-ДД», сегодняшний или будущий; нет — с момента сохранения. */
  applyFromDate?: string;
}): Promise<RepairContractSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/repair-settings`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить настройки');
  }
  return res.json();
}

export async function applyRepairWorkPeriodToAllPackages(body: {
  workPeriodDays: number;
}): Promise<ApplyWorkPeriodToAllPackagesResult> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/repair-settings/apply-work-period-to-all`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось обновить срок во всех договорах');
  }
  return res.json();
}

export async function getContractDocumentWindowsSettings(): Promise<WindowsContractSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/windows-settings`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error('Не удалось загрузить настройки договоров «Окна»');
  return res.json();
}

export async function putContractDocumentWindowsSettings(body: {
  defaultWorkPeriodDays?: number;
  windowsWorkOrderMarkupPercent?: number;
  /** С какого дня действует наценка: «ГГГГ-ММ-ДД», сегодняшний или будущий; нет — с момента сохранения. */
  applyFromDate?: string;
}): Promise<WindowsContractSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/windows-settings`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить настройки');
  }
  return res.json();
}

export type DoorsContractSettings = {
  kind: 'DOORS';
  /** Id поставщиков, доступных в колонке «Поставщик» спецификации договоров «Двери». */
  specificationSupplierIds: string[];
  updatedAt: string | null;
};

/** Поставщик справочника для выбора в настройках (весь список — только супер-админ). */
export type DoorsSupplierOption = {
  id: string;
  /** Коммерческое название, иначе юридическое — как в разделе «Поставщики». */
  title: string;
  legalName: string;
  /** false — неактивен: в спецификации не показывается, пока его не включат обратно. */
  isActive: boolean;
};

export async function getContractDocumentDoorsSettings(): Promise<DoorsContractSettings> {
  const res = await apiFetch(`${getApiBaseUrl()}/admin/contract-document-packages/doors-settings`, {
    headers: getAdminAuthHeaders(),
  });
  if (!res.ok) throw new Error('Не удалось загрузить настройки договоров «Двери»');
  return res.json();
}

export async function putContractDocumentDoorsSettings(body: {
  specificationSupplierIds: string[];
}): Promise<DoorsContractSettings> {
  const res = await apiFetch(`${getApiBaseUrl()}/admin/contract-document-packages/doors-settings`, {
    method: 'PUT',
    headers: getAdminAuthHeaders(),
    body: JSON.stringify(body),
  });
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

/** Весь справочник поставщиков (кроме корзины) для выбора в настройках — только супер-админ. */
export async function getContractDocumentDoorsSupplierOptions(): Promise<DoorsSupplierOption[]> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/doors-settings/supplier-options`,
    { headers: getAdminAuthHeaders(), cache: 'no-store' }
  );
  if (!res.ok) throw new Error('Не удалось загрузить поставщиков');
  return ((await res.json()) as { data: DoorsSupplierOption[] }).data;
}

/**
 * Поставщики колонки «Поставщик» спецификации «Дверей» — только выбранные
 * супер-админом в «Настройках договоров». Доступ по правам на договоры:
 * доступ к разделу «Поставщики» для этого не нужен.
 */
export async function getContractDocumentDoorsSpecificationSuppliers(): Promise<
  { id: string; title: string }[]
> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/doors-settings/specification-suppliers`,
    { headers: getAdminAuthHeaders(), cache: 'no-store' }
  );
  if (!res.ok) throw new Error('Не удалось загрузить поставщиков');
  return ((await res.json()) as { data: { id: string; title: string }[] }).data;
}

export type WindowsWorkOrderMarkupSettings = {
  kind?: ContractDocumentPackageKind;
  windowsWorkOrderMarkupPercent: number;
  /** Стоимость одного угла в заказ-наряде потолков, ₽ (только CEILINGS); null — не задана. */
  ceilingsWorkOrderCornerPrice?: number | null;
  updatedAt: string | null;
  /** История наценки и цены угла — от новых к старым. */
  history?: ContractCalcSettingsHistoryItem[];
};

export async function getContractDocumentWorkOrderMarkupSettings(
  kind: Extract<ContractDocumentPackageKind, 'WINDOWS' | 'DOORS' | 'BLINDS' | 'CEILINGS'>
): Promise<WindowsWorkOrderMarkupSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/work-order-markup-settings?kind=${encodeURIComponent(kind)}`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error('Не удалось загрузить наценку заказ-наряда');
  return res.json();
}

export async function putContractDocumentWorkOrderMarkupSettings(body: {
  kind: Extract<ContractDocumentPackageKind, 'WINDOWS' | 'DOORS' | 'BLINDS' | 'CEILINGS'>;
  windowsWorkOrderMarkupPercent: number;
  /** Только CEILINGS: стоимость одного угла, ₽; null — сбросить (строка «Углы» не добавляется). */
  ceilingsWorkOrderCornerPrice?: number | null;
  /** С какого дня действуют значения: «ГГГГ-ММ-ДД», сегодняшний или будущий; нет — с момента сохранения. */
  applyFromDate?: string;
}): Promise<WindowsWorkOrderMarkupSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/work-order-markup-settings`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить наценку заказ-наряда');
  }
  return res.json();
}

export async function getContractDocumentWindowsWorkOrderMarkup(): Promise<WindowsWorkOrderMarkupSettings> {
  return getContractDocumentWorkOrderMarkupSettings('WINDOWS');
}

export type RepairWorkOrderSettings = {
  markupPercent: number | null;
  taxPercent: number | null;
  updatedAt: string | null;
  /** История налога и наценки заказ-наряда — от новых к старым. */
  history?: ContractCalcSettingsHistoryItem[];
};

export async function getContractDocumentRepairWorkOrderSettings(): Promise<RepairWorkOrderSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/repair-work-order-settings`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error('Не удалось загрузить налог и наценку заказ-наряда ремонта');
  return res.json();
}

export async function putContractDocumentRepairWorkOrderSettings(body: {
  markupPercent: number;
  taxPercent: number;
  /** С какого дня действуют значения: «ГГГГ-ММ-ДД», сегодняшний или будущий; нет — с момента сохранения. */
  applyFromDate?: string;
}): Promise<RepairWorkOrderSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/repair-work-order-settings`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить налог и наценку заказ-наряда ремонта');
  }
  return res.json();
}

/**
 * Настройки расчётов конкретного договора: подписанный — на момент подписания, черновик —
 * действующие сейчас. По ним строится форма договора и заказ-наряды.
 */
export async function getContractDocumentPackageEffectiveSettings(
  packageId: string
): Promise<ContractDocumentPackageEffectiveSettings> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${encodeURIComponent(packageId)}/effective-settings`,
    { headers: getAdminAuthHeaders(), cache: 'no-store' }
  );
  if (!res.ok) throw new Error('Не удалось загрузить настройки расчётов договора');
  return res.json();
}

/** Отменяет ещё не начавшийся период настроек расчётов (только супер-админ). */
export async function deleteContractDocumentCalcSettingsPeriod(
  periodId: string
): Promise<{ id: string }> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/calc-settings-history/${encodeURIComponent(periodId)}`,
    { method: 'DELETE', headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error(await readAdminContractPackagesError(res));
  return res.json();
}

export async function putContractDocumentWindowsWorkOrderMarkup(body: {
  windowsWorkOrderMarkupPercent: number;
}): Promise<WindowsWorkOrderMarkupSettings> {
  return putContractDocumentWorkOrderMarkupSettings({
    kind: 'WINDOWS',
    windowsWorkOrderMarkupPercent: body.windowsWorkOrderMarkupPercent,
  });
}

export async function applyWindowsWorkPeriodToAllPackages(body: {
  workPeriodDays: number;
}): Promise<ApplyWorkPeriodToAllPackagesResult> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/windows-settings/apply-work-period-to-all`,
    {
      method: 'POST',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось обновить срок во всех договорах');
  }
  return res.json();
}

export async function getContractDocumentTemplatePresets(
  kind: ContractDocumentPackageKind
): Promise<{ items: ContractTemplatePreset[]; updatedAt: string | null }> {
  const qs = new URLSearchParams({ kind });
  const url = `${getApiBaseUrl()}/admin/contract-document-packages/contract-templates?${qs}`;
  const res = await apiFetch(url, { headers: getAdminAuthHeaders() });
  if (!res.ok) throw new Error('Не удалось загрузить шаблоны договора');
  return res.json();
}

export async function putContractDocumentTemplatePresets(body: {
  kind: ContractDocumentPackageKind;
  items: ContractTemplatePreset[];
}): Promise<{ id: string; kind: string; tab: string; updatedAt: string }> {
  const payload = {
    kind: body.kind,
    items: body.items.map(sanitizeContractTemplatePresetForApi),
  };
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/contract-templates`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(payload),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось сохранить шаблоны договора');
  }
  return res.json();
}

export async function getContractDocumentEstimatePresets(
  kind: ContractDocumentPackageKind
): Promise<{
  items: ContractEstimatePreset[];
  groups: ContractEstimateGroup[];
  updatedAt: string | null;
}> {
  const qs = new URLSearchParams({ kind });
  const url = `${getApiBaseUrl()}/admin/contract-document-packages/estimate-presets?${qs}`;
  const res = await apiFetch(url, { headers: getAdminAuthHeaders() });
  if (!res.ok) throw new Error('Не удалось загрузить расчёты');
  const data = (await res.json()) as {
    items?: ContractEstimatePreset[];
    groups?: ContractEstimateGroup[];
    updatedAt?: string | null;
  };
  return {
    items: Array.isArray(data.items) ? data.items : [],
    groups: Array.isArray(data.groups) ? data.groups : [],
    updatedAt: data.updatedAt ?? null,
  };
}

export async function getContractDocumentEstimatePresetsHistory(
  kind: ContractDocumentPackageKind
): Promise<ContractEstimatePresetsHistoryEntry[]> {
  const qs = new URLSearchParams({ kind });
  const url = `${getApiBaseUrl()}/admin/contract-document-packages/estimate-presets/history?${qs}`;
  const res = await apiFetch(url, { headers: getAdminAuthHeaders() });
  if (!res.ok) throw new Error('Не удалось загрузить историю изменений расчётов');
  return res.json();
}

export {
  type ContractEstimatePresetTrashRow,
  getContractDocumentEstimatePresetsTrash,
  restoreContractEstimatePreset,
  trashContractEstimatePreset,
} from './contract-documents/admin-contract-document-estimate-presets-trash';

export async function putContractDocumentEstimatePresets(body: {
  kind: ContractDocumentPackageKind;
  items: ContractEstimatePreset[];
  groups?: ContractEstimateGroup[];
}): Promise<{ id: string; kind: string; tab: string; updatedAt: string }> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/estimate-presets`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    const msg = Array.isArray(err.message) ? err.message.join('. ') : err.message;
    throw new Error(msg || 'Не удалось сохранить расчёты');
  }
  return res.json();
}

/** Файл переноса расчёта: сам расчёт, связка, объект и позиции каталога (для суперадмина). */
export type ContractEstimateTransferPayload = {
  format: 'tir-estimate-presets-export';
  version: 1;
  exportedAt: string;
  kind: ContractDocumentPackageKind;
  presets: ContractEstimatePreset[];
  groups: ContractEstimateGroup[];
  catalog: {
    categories: Array<{
      id: string;
      name: string;
      slug: string;
      priceMarkupPercent: number;
      sortOrder: number;
      isActive: boolean;
      parentId?: string | null;
    }>;
    items: Array<{
      id: string;
      categoryId: string;
      name: string;
      price: number;
      unit: string;
      workGroup?: 'DEMOLITION' | 'ROUGH' | 'FINISHING' | null;
      sortOrder: number;
      isActive: boolean;
    }>;
  };
};

export type ContractEstimateTransferImportReport = {
  ok: true;
  kind: ContractDocumentPackageKind;
  presets: Array<{ id: string; title: string }>;
  groupTitles: string[];
  catalogCategoriesCreated: number;
  catalogItemsCreated: number;
  catalogItemsUpdated: number;
  /** Расчёты из корзины источника, пропущенные при импорте. */
  skippedTrashed: number;
};

/** Экспорт реального расчёта в JSON-файл переноса (только суперадмин). */
export async function getContractDocumentEstimatePresetExport(
  kind: ContractDocumentPackageKind,
  presetId: string
): Promise<ContractEstimateTransferPayload> {
  const qs = new URLSearchParams({ kind });
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/estimate-presets/${encodeURIComponent(
      presetId
    )}/export?${qs}`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string };
    throw new Error(err.message || 'Не удалось выгрузить расчёт');
  }
  return res.json();
}

/**
 * Диагностическая выгрузка договора (только суперадмин): сырые formData/оплаты/монтажи
 * плюс расчёт статусов конвейера и план-графика ОДПЖ со всеми промежуточными значениями —
 * для расследования расхождений статусов между разделами.
 */
export type ContractDocumentPackageDiagnosticExport = {
  format: 'tir-contract-package-diagnostic';
  version: number;
  exportedAt: string;
  packageId: string;
  package: Record<string, unknown>;
  formData: Record<string, unknown>;
  payments: Array<Record<string, unknown>>;
  installationSchedules: Array<Record<string, unknown>>;
  listPipeline: {
    status: 'IN_PROJECT' | 'SIGNED' | 'WORK_IN_PROGRESS' | 'CLOSED' | 'REFUSED';
    payable: {
      mainContractRub: number | null;
      addendumTotalsRub: Array<{ slotIndex1: number; totalRub: number | null }>;
      grandTotalRub: number | null;
    };
    allocations: {
      contractPaidRub: number;
      journalTotalRub: number;
      byAddendum: Array<{ slotIndex1: number; paidRub: number }>;
      /** Сумма договора за вычетом уменьшений от отрицательных Д/с. */
      effectiveMainRub: number | null;
      reductionRub: number;
      /** Покрыто оплатами по договору (не больше effectiveMainRub). */
      mainCoveredRub: number;
    };
    addendumCards: Array<Record<string, unknown>>;
    flags: Record<string, unknown>;
  };
  odpzhSchedule: {
    appliesToKind: boolean;
    includedInSchedule: boolean;
    exclusionReason: string | null;
    row: Record<string, unknown> | null;
  };
};

/** Экспорт диагностического JSON договора (только суперадмин). */
export async function getContractDocumentPackageDiagnosticExport(
  packageId: string
): Promise<ContractDocumentPackageDiagnosticExport> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/${encodeURIComponent(
      packageId
    )}/diagnostic-export`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json();
}

/** Импорт файла переноса расчёта в текущую базу (только суперадмин). */
export async function postContractDocumentEstimatePresetImport(
  file: File
): Promise<ContractEstimateTransferImportReport> {
  const body = new FormData();
  body.append('file', file, file.name || 'estimate-transfer.json');
  const headers = getAdminAuthHeaders() as Record<string, string>;
  delete headers['Content-Type'];
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/estimate-presets/import`,
    {
      method: 'POST',
      headers: { ...headers, Accept: 'application/json' },
      body,
    },
    FILE_UPLOAD_TIMEOUT_MS
  );
  if (!res.ok) {
    throw new Error(await readAdminContractPackagesError(res));
  }
  return res.json();
}

export type CeilingsPriceCategory = 'FABRIC' | 'TAPE' | 'PROFILE' | 'FABRIC_EXTRA' | 'GOODS';

export type CeilingsPriceListSettings = {
  fabricMarkup: number;
  profileMarkup: number;
  tapeMarkup: number;
  defaultExtraMarkupPercent: number;
  /** Общая наценка по блокам вкладки «Товар» (ключ = название группы). */
  goodsGroupMarkups: Record<string, number>;
};

export type CeilingsPriceItem = {
  id: string;
  category: CeilingsPriceCategory;
  name: string;
  unit: string;
  purchasePrice: number;
  markup: number | null;
  retailPrice: number;
  attributes: Record<string, unknown>;
  active: boolean;
  sortOrder: number;
};

export type CeilingsPriceListResponse = {
  kind: 'CEILINGS';
  settings: CeilingsPriceListSettings;
  items: CeilingsPriceItem[];
  updatedAt: string | null;
};

export async function getCeilingsPriceList(): Promise<CeilingsPriceListResponse> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/ceilings-price-list`,
    { headers: getAdminAuthHeaders() }
  );
  if (!res.ok) throw new Error('Не удалось загрузить прайс натяжных потолков');
  return res.json();
}

export async function putCeilingsPriceList(body: {
  settings?: Partial<CeilingsPriceListSettings>;
  items: CeilingsPriceItem[];
}): Promise<CeilingsPriceListResponse> {
  const res = await apiFetch(
    `${getApiBaseUrl()}/admin/contract-document-packages/ceilings-price-list`,
    {
      method: 'PUT',
      headers: getAdminAuthHeaders(),
      body: JSON.stringify(body),
    }
  );
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { message?: string | string[] };
    const msg = Array.isArray(err.message) ? err.message.join('. ') : err.message;
    throw new Error(msg || 'Не удалось сохранить прайс натяжных потолков');
  }
  return res.json();
}
