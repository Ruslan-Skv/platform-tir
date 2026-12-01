'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import { useAdminSectionCanEdit } from '@/features/admin/contexts/AdminSectionPermissionContext';
import { useAuth } from '@/features/auth';
import {
  type ReconciliationEntry,
  type ReconciliationHistoryItem,
  type ReconciliationMovement,
  type ReconciliationPreview,
  type UnmatchedPayment,
  createReconciliationLinks,
  getReconciliationPreview,
  listReconciliationLinks,
  removeAllEntryLinks,
  removeReconciliationLink,
} from '@/shared/api/accounting/admin-bank-reconciliation';

import { currentMonthStartIso, todayIso } from '../../bank-page.constants';

export const RECONCILIATION_LAG_OPTIONS = [0, 1, 2, 3, 5, 7] as const;

/** Ключ localStorage для сохранения параметров и настроек страницы сверки банка. */
const RECONCILIATION_PAGE_FILTERS_STORAGE_KEY = 'admin_bank_reconciliation_filters_v1';

type ReconciliationPagePersistedFilters = {
  dateFrom: string;
  dateTo: string;
  lagDays: number;
  filtersCollapsed: boolean;
};

function readPersistedFilters(): Partial<ReconciliationPagePersistedFilters> | null {
  try {
    const raw = window.localStorage.getItem(RECONCILIATION_PAGE_FILTERS_STORAGE_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<ReconciliationPagePersistedFilters>;
    return typeof parsed === 'object' && parsed !== null ? parsed : null;
  } catch {
    return null;
  }
}

function writePersistedFilters(filters: ReconciliationPagePersistedFilters): void {
  try {
    window.localStorage.setItem(RECONCILIATION_PAGE_FILTERS_STORAGE_KEY, JSON.stringify(filters));
  } catch {
    /* localStorage недоступен — настройки просто не сохранятся */
  }
}

function isReconciliationLag(value: unknown): value is number {
  return (
    typeof value === 'number' && (RECONCILIATION_LAG_OPTIONS as readonly number[]).includes(value)
  );
}

export function useBankReconciliationPage() {
  const { canEdit } = useAdminSectionCanEdit();
  const { user } = useAuth();
  /** Снятие фиксации — только супер-админ. */
  const canDelete = user?.role === 'SUPER_ADMIN';

  const [preview, setPreview] = useState<ReconciliationPreview | null>(null);
  const [history, setHistory] = useState<ReconciliationHistoryItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  const [dateFrom, setDateFrom] = useState(currentMonthStartIso);
  const [dateTo, setDateTo] = useState(todayIso);
  const [lagDays, setLagDays] = useState(3);
  /** Свёрнутость панели параметров — хранится здесь, чтобы сохраняться вместе с фильтрами. */
  const [filtersCollapsed, setFiltersCollapsed] = useState(true);
  const toggleFiltersCollapsed = useCallback(() => setFiltersCollapsed((value) => !value), []);
  /** Фильтры восстановлены из localStorage (false до гидрации и при первом рендере на сервере). */
  const [filtersRestored, setFiltersRestored] = useState(false);

  // Восстановление сохранённых параметров после монтирования (SSR-безопасно).
  useEffect(() => {
    const persisted = readPersistedFilters();
    if (persisted) {
      if (typeof persisted.dateFrom === 'string') setDateFrom(persisted.dateFrom);
      if (typeof persisted.dateTo === 'string') setDateTo(persisted.dateTo);
      if (isReconciliationLag(persisted.lagDays)) setLagDays(persisted.lagDays);
      if (typeof persisted.filtersCollapsed === 'boolean')
        setFiltersCollapsed(persisted.filtersCollapsed);
    }
    setFiltersRestored(true);
  }, []);

  // Сохранение параметров и настроек при каждом их изменении.
  useEffect(() => {
    if (!filtersRestored) return;
    writePersistedFilters({ dateFrom, dateTo, lagDays, filtersCollapsed });
  }, [filtersRestored, dateFrom, dateTo, lagDays, filtersCollapsed]);

  const load = useCallback(async () => {
    // Поле «Дата от» могут очистить: без начала периода сверка не строится,
    // запрос с пустой датой не отправляем.
    if (!dateFrom) {
      setPreview(null);
      setError('Укажите дату начала периода сверки');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const [previewRes, historyRes] = await Promise.all([
        getReconciliationPreview({ dateFrom, dateTo, lagDays }),
        listReconciliationLinks({ limit: 30 }),
      ]);
      setPreview(previewRes);
      setHistory(historyRes.items);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось выполнить сверку');
      setPreview(null);
    } finally {
      setLoading(false);
    }
  }, [dateFrom, dateTo, lagDays]);

  useEffect(() => {
    void load();
  }, [load]);

  const [matchEntry, setMatchEntry] = useState<ReconciliationEntry | null>(null);
  const [choosePayment, setChoosePayment] = useState<UnmatchedPayment | null>(null);
  const [acting, setActing] = useState(false);
  /** Предупреждения о расхождении сумм после фиксации сверки. */
  const [warning, setWarning] = useState<string | null>(null);

  /** Зафиксировать сопоставление банк-записи с выбранными оплатами ДП. */
  const applyLink = async (bankEntryId: string, movementIds: string[]) => {
    if (!canEdit || movementIds.length === 0) return;
    setActing(true);
    try {
      const res = await createReconciliationLinks(
        bankEntryId,
        movementIds.map((id) => ({ moneyMovementId: id }))
      );
      setWarning(res.warnings.join(' ') || null);
      setMatchEntry(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось зафиксировать сверку');
    } finally {
      setActing(false);
    }
  };

  /**
   * Привязать оплату к одному или нескольким поступлениям (из карточки оплаты):
   * оплата могла прийти на счёт частями — по связи на каждое поступление.
   */
  const linkPaymentToEntries = async (
    links: { bankEntryId: string; amount: number }[],
    movementId: string
  ) => {
    if (!canEdit || links.length === 0) return;
    setActing(true);
    try {
      let warning: string | null = null;
      for (const link of links) {
        const res = await createReconciliationLinks(link.bankEntryId, [
          { moneyMovementId: movementId, amount: link.amount },
        ]);
        warning ??= res.warnings.join(' ') || null;
      }
      setWarning(warning);
      setChoosePayment(null);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось зафиксировать сверку');
      await load();
    } finally {
      setActing(false);
    }
  };

  const unlink = async (linkId: string) => {
    if (!canDelete) return;
    setActing(true);
    try {
      await removeReconciliationLink(linkId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось снять фиксацию');
    } finally {
      setActing(false);
    }
  };

  const unlinkAll = async (bankEntryId: string) => {
    if (!canDelete) return;
    setActing(true);
    try {
      await removeAllEntryLinks(bankEntryId);
      await load();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось снять фиксацию');
    } finally {
      setActing(false);
    }
  };

  const resetFilters = () => {
    setDateFrom(currentMonthStartIso());
    setDateTo(todayIso());
    setLagDays(3);
  };

  /** Кандидаты для ручной привязки: все непокрытые оплаты в окне сверки — любого
   *  способа, включая предложенные автоматикой другим записям и датированные до
   *  начала периода в пределах лага. Отбор по способу делает модалка сопоставления. */
  const candidates = useMemo<ReconciliationMovement[]>(() => {
    if (!preview) return [];
    // Старый бэкенд не присылает candidates — собираем из «без поступления» и предложений.
    if (!preview.candidates) {
      const list: ReconciliationMovement[] = [];
      const add = (item: ReconciliationMovement) => {
        if (!list.some((x) => x.id === item.id)) list.push(item);
      };
      for (const payment of preview.unmatchedPayments) add(payment);
      for (const entry of preview.entries) {
        for (const movement of entry.suggestion?.movements ?? []) add(movement);
      }
      return list;
    }
    return preview.candidates;
  }, [preview]);

  return {
    preview,
    history,
    loading,
    error,
    setError,
    warning,
    setWarning,
    load,
    dateFrom,
    setDateFrom,
    dateTo,
    setDateTo,
    lagDays,
    setLagDays,
    resetFilters,
    filtersCollapsed,
    toggleFiltersCollapsed,
    matchEntry,
    setMatchEntry,
    choosePayment,
    setChoosePayment,
    acting,
    applyLink,
    linkPaymentToEntries,
    unlink,
    unlinkAll,
    candidates,
    canEdit,
    canDelete,
  };
}

/** Соответствие способов оплаты ДП типам зачислений банка (зеркально бэкенду). */
export function paymentFormToEntryType(
  paymentForm: string
): 'TERMINAL_QR' | 'INVOICE_PAYMENT' | 'LC_TRANSFER' | null {
  if (paymentForm === 'TERMINAL' || paymentForm === 'QR' || paymentForm === 'BANK_APP') {
    return 'TERMINAL_QR';
  }
  if (paymentForm === 'INVOICE') return 'INVOICE_PAYMENT';
  if (paymentForm === 'LC_TRANSFER') return 'LC_TRANSFER';
  return null;
}

export type BankReconciliationPageModel = ReturnType<typeof useBankReconciliationPage>;
