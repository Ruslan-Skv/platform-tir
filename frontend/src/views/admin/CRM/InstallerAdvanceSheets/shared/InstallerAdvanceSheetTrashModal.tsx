'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  type InstallerAdvanceSheetSummary,
  getInstallerAdvanceSheetTrash,
  restoreInstallerAdvanceSheet,
} from '@/shared/api/crm/admin-installer-advance-sheets';
import { Modal } from '@/shared/ui/Modal';
import panelStyles from '@/views/admin/CRM/Customers/modals/AddCrmCustomerModal.module.css';
import trashStyles from '@/views/admin/CRM/Customers/modals/CrmCustomerTrashModal.module.css';
import { formatCrmDateTimeLocale } from '@/views/admin/CRM/Customers/shared/crmCustomerDisplay';

import {
  formatIasDate,
  formatIasGradeShort,
  formatIasMoney,
} from './installer-advance-sheets-page.constants';

const PAGE_SIZE = 15;

/** «1 строка / 2 строки / 5 строк». */
function linesLabel(count: number): string {
  const mod10 = count % 10;
  const mod100 = count % 100;
  if (mod10 === 1 && mod100 !== 11) return 'строка';
  if (mod10 >= 2 && mod10 <= 4 && (mod100 < 12 || mod100 > 14)) return 'строки';
  return 'строк';
}

export type InstallerAdvanceSheetTrashModalProps = {
  isOpen: boolean;
  onClose: () => void;
  onRestored?: (sheet: InstallerAdvanceSheetSummary) => void;
};

/**
 * Корзина ведомостей авансов — как корзина план-графика ремонта: поиск, карточки
 * удалённых ведомостей и «Восстановить». Безвозвратного удаления нет.
 */
export function InstallerAdvanceSheetTrashModal({
  isOpen,
  onClose,
  onRestored,
}: InstallerAdvanceSheetTrashModalProps) {
  const [searchInput, setSearchInput] = useState('');
  const [searchQuery, setSearchQuery] = useState('');
  const [page, setPage] = useState(1);
  const [rows, setRows] = useState<InstallerAdvanceSheetSummary[]>([]);
  const [total, setTotal] = useState(0);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [restoringId, setRestoringId] = useState<string | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setSearchInput('');
      setSearchQuery('');
      setPage(1);
      setError(null);
      return;
    }
    const timer = window.setTimeout(() => setSearchQuery(searchInput.trim()), 380);
    return () => window.clearTimeout(timer);
  }, [searchInput, isOpen]);

  useEffect(() => {
    if (isOpen) setPage(1);
  }, [searchQuery, isOpen]);

  const loadTrash = useCallback(async () => {
    if (!isOpen) return;
    setLoading(true);
    setError(null);
    try {
      const res = await getInstallerAdvanceSheetTrash({
        search: searchQuery || undefined,
        page,
        limit: PAGE_SIZE,
      });
      setRows(res.data ?? []);
      setTotal(res.total ?? 0);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка загрузки корзины');
    } finally {
      setLoading(false);
    }
  }, [isOpen, page, searchQuery]);

  useEffect(() => {
    void loadTrash();
  }, [loadTrash]);

  const handleRestore = async (sheet: InstallerAdvanceSheetSummary) => {
    setRestoringId(sheet.id);
    setError(null);
    try {
      const restored = await restoreInstallerAdvanceSheet(sheet.id);
      onRestored?.(restored);
      await loadTrash();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка восстановления');
    } finally {
      setRestoringId(null);
    }
  };

  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE));

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Корзина ведомостей"
      size="lg"
      className={`${panelStyles.modalPanel} ${trashStyles.trashPanel}`}
      showCloseButton
    >
      <form
        className={`${panelStyles.formShell} ${trashStyles.shell}`}
        data-modal-form
        data-modal-density="compact"
        onSubmit={(e) => {
          e.preventDefault();
          setSearchQuery(searchInput.trim());
        }}
      >
        <div className={trashStyles.searchRow} data-modal-form-grid>
          <div data-modal-form-group data-modal-span>
            <label htmlFor="installer-advance-sheet-trash-search">Поиск в корзине</label>
            <input
              id="installer-advance-sheet-trash-search"
              type="search"
              placeholder="№ ведомости, мастер, № договора, заказчик…"
              value={searchInput}
              onChange={(e) => setSearchInput(e.target.value)}
            />
          </div>
          <div data-modal-form-group className={trashStyles.searchBtnWrap}>
            <span className={trashStyles.searchBtnLabel} aria-hidden>
              &nbsp;
            </span>
            <button type="submit" data-modal-btn="primary" className={trashStyles.searchBtn}>
              Найти
            </button>
          </div>
        </div>

        {error ? <p data-modal-form-error>{error}</p> : null}
        {loading ? <p data-modal-form-hint>Загрузка…</p> : null}
        {!loading && rows.length === 0 ? <p data-modal-form-hint>Корзина пуста</p> : null}

        {!loading && rows.length > 0 ? (
          <div className={trashStyles.list} data-modal-readonly-panel data-modal-density="compact">
            {rows.map((sheet) => {
              const grade = formatIasGradeShort(sheet.installer.grade);
              return (
                <article key={sheet.id} className={trashStyles.entry}>
                  <div className={trashStyles.entryMain}>
                    <div className={trashStyles.entryMeta}>
                      <span className={trashStyles.entryName}>
                        Ведомость № {sheet.number} от {formatIasDate(sheet.createdAt)} ·{' '}
                        {sheet.installer.name}
                        {grade ? ` (${grade})` : ''}
                      </span>
                      <span className={trashStyles.entrySub}>
                        {sheet.itemsCount} {linesLabel(sheet.itemsCount)} ·{' '}
                        {formatIasMoney(sheet.totalAmount)} · Создал: {sheet.createdBy?.name || '—'}
                      </span>
                      {sheet.note?.trim() ? (
                        <span className={trashStyles.entrySub}>{sheet.note.trim()}</span>
                      ) : null}
                      <span className={trashStyles.entryDeleted}>
                        Удалена {formatCrmDateTimeLocale(sheet.deletedAt)} ·{' '}
                        {sheet.deletedBy?.name || '—'}
                      </span>
                    </div>
                    <button
                      data-admin-mutation
                      type="button"
                      className={trashStyles.restoreBtn}
                      disabled={restoringId === sheet.id}
                      onClick={() => void handleRestore(sheet)}
                    >
                      {restoringId === sheet.id ? '…' : 'Восстановить'}
                    </button>
                  </div>
                </article>
              );
            })}
          </div>
        ) : null}

        {!loading && totalPages > 1 ? (
          <div className={trashStyles.pagination}>
            <button
              type="button"
              data-modal-btn="secondary"
              disabled={page <= 1}
              onClick={() => setPage((current) => Math.max(1, current - 1))}
            >
              Назад
            </button>
            <span className={trashStyles.pageInfo}>
              {page} / {totalPages}
            </span>
            <button
              type="button"
              data-modal-btn="secondary"
              disabled={page >= totalPages}
              onClick={() => setPage((current) => Math.min(totalPages, current + 1))}
            >
              Вперёд
            </button>
          </div>
        ) : null}

        <div data-modal-footer-info data-modal-tone="info" role="status">
          <span data-modal-footer-info-icon aria-hidden="true" />
          <span data-modal-footer-info-text>
            Удалённые ведомости скрыты из списка расчётников и не ждут выплаты — в том числе среди
            ведомостей план-графика ремонта. Восстановление вернёт ведомость в список с прежними
            строками. Ведомости хранятся в корзине бессрочно.
          </span>
        </div>
      </form>
    </Modal>
  );
}
