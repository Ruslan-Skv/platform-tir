'use client';

import { TrashIcon } from '@heroicons/react/24/outline';

import Link from 'next/link';

import type {
  InstallerAdvanceSheetItem,
  InstallerAdvanceSheetStatus,
} from '@/shared/api/crm/admin-installer-advance-sheets';
import { formatInstallerAdvancePaymentMethod } from '@/shared/constants/installerAdvancePaymentMethod';
import { ConfirmModal } from '@/shared/ui/ConfirmModal';
import { Modal } from '@/shared/ui/Modal';
import { AdminListRefreshButton } from '@/shared/ui/admin/AdminToolbarIconButton';
import isStyles from '@/views/admin/CRM/InstallerSettlements/InstallerSettlements.module.css';
import cdBase from '@/views/admin/ContractDocuments/styles/base.module.css';
import cdHub from '@/views/admin/ContractDocuments/styles/contracts-list-hub.module.css';
import cdChrome from '@/views/admin/ContractDocuments/styles/editor-chrome.module.css';
import cdWorkspace from '@/views/admin/ContractDocuments/styles/estimates-workspace.module.css';

import type { InstallerAdvanceSheetDetailPageModel } from '../hooks/useInstallerAdvanceSheetDetailPage';
import {
  downloadInstallerAdvanceSheetPdf,
  printInstallerAdvanceSheet,
} from '../print/installerAdvanceSheetPrint';
import { InstallerAdvanceSheetForm } from '../shared/InstallerAdvanceSheetForm';
import styles from '../shared/InstallerAdvanceSheets.module.css';
import {
  IAS_DEDUCTION_ITEM_STATUS_LABELS,
  IAS_DELETED_SHEET_ITEM_STATUS_LABEL,
  IAS_ITEM_STATUS_LABELS,
  formatIasContractStatus,
  formatIasDate,
  formatIasDateTime,
  formatIasGradeShort,
  formatIasMoney,
  getIasSheetStatusBadge,
  isIasDeduction,
} from '../shared/installer-advance-sheets-page.constants';

function itemStatusTone(status: InstallerAdvanceSheetItem['status']): string {
  if (status === 'PAID') return 'paid';
  if (status === 'QUESTION') return 'question';
  return 'pending';
}

/** Бейдж статуса ведомости — в заголовке страницы и в titleAside модалки. */
export function SheetStatusBadge({
  status,
  paidCount,
}: {
  status: InstallerAdvanceSheetStatus;
  paidCount: number;
}) {
  const badge = getIasSheetStatusBadge(status, paidCount);
  return (
    <span className={`${styles.statusBadge} ${styles[`status_${badge.tone}`]}`}>{badge.label}</span>
  );
}

export function InstallerAdvanceSheetDetailPageView({
  model,
  inModal = false,
}: {
  model: InstallerAdvanceSheetDetailPageModel;
  /** Модальный режим (напр., из чипов план-графика): без обёртки страницы и ссылки назад. */
  inModal?: boolean;
}) {
  const {
    sheet,
    loading,
    message,
    setMessage,
    notice,
    canManagePayments,
    canEditSheets,
    canComment,
    refresh,
    editMode,
    setEditMode,
    saving,
    submitEdit,
    payTarget,
    payAt,
    setPayAt,
    payMethod,
    setPayMethod,
    payMethodLabels,
    paySubmitting,
    openPayModal,
    closePayModal,
    submitPay,
    unpayTarget,
    setUnpayTarget,
    unpaySubmitting,
    submitUnpay,
    removeTarget,
    setRemoveTarget,
    removeSubmitting,
    submitRemove,
    deleteOpen,
    setDeleteOpen,
    deleteSubmitting,
    submitDelete,
    openCommentsItemId,
    toggleComments,
    commentDrafts,
    setCommentDraft,
    commentBusyItemId,
    submitComment,
    resolveQuestion,
  } = model;

  const backLink = inModal ? null : (
    <Link href="/admin/installer-advance-sheets" className={styles.detailBackLink}>
      ← Расчётники мастеров
    </Link>
  );
  const shellClass = inModal
    ? styles.detailModalShell
    : `${cdBase.page} ${cdWorkspace.pageWide} ${isStyles.pageFull} ${cdHub.contractsListPage}`;

  if (loading && !sheet) {
    return (
      <div className={shellClass}>
        <p className={styles.detailNote}>Загрузка…</p>
      </div>
    );
  }

  if (!sheet) {
    return (
      <div className={shellClass}>
        {message ? (
          <div className={isStyles.pageMessage}>
            <span>{message}</span>
            <button type="button" onClick={() => setMessage(null)} aria-label="Закрыть">
              ×
            </button>
          </div>
        ) : null}
        {backLink}
      </div>
    );
  }

  const pendingCount = sheet.itemsCount - sheet.paidCount;
  /** Ведомость в корзине — «замороженный» документ: только просмотр, печать и PDF. */
  const isDeleted = sheet.status === 'DELETED';
  /** В корзину убирает только супер-админ, и только ведомость без выданных строк. */
  const canDelete = canManagePayments && sheet.paidCount === 0 && !isDeleted;
  /** Строка выплаты в модалке — подсказка зависит от наличия договора и знака суммы. */
  const payTargetItem =
    payTarget?.kind === 'item' ? sheet.items.find((item) => item.id === payTarget.itemId) : null;
  const payTargetIsDeduction = Boolean(payTargetItem && isIasDeduction(payTargetItem.amount));
  /** Отменяемая строка — удержание (отрицательная сумма) или выдача. */
  const unpayItem = unpayTarget ? sheet.items.find((item) => item.id === unpayTarget) : undefined;
  /**
   * «Корзинка» в строке (супер-админ): для невылаченных строк действующей ведомости.
   * Единственную строку ведомости без выплат не убирают — для этого есть корзина
   * для всей ведомости.
   */
  const canRemoveItems =
    canManagePayments && !isDeleted && !(sheet.paidCount === 0 && sheet.items.length === 1);
  /** Строка, которую убирают «корзинкой», — для текста подтверждения. */
  const removeItem = removeTarget
    ? sheet.items.find((item) => item.id === removeTarget)
    : undefined;
  const unpayIsDeduction = Boolean(unpayItem && isIasDeduction(unpayItem.amount));

  /** Строка метаданных (дата, мастер, автор, прогресс выплат) — общая для страницы и модалки. */
  const metaRow = (
    <p className={styles.detailMetaRow}>
      <span>от {formatIasDate(sheet.createdAt)}</span>
      <span>
        Мастер:{' '}
        <strong>
          {sheet.installer.name}
          {formatIasGradeShort(sheet.installer.grade)
            ? ` (${formatIasGradeShort(sheet.installer.grade)})`
            : ''}
        </strong>
      </span>
      <span>Создал: {sheet.createdBy?.name || '—'}</span>
      <span>
        Выдано: {sheet.paidCount} из {sheet.itemsCount} на {formatIasMoney(sheet.paidAmount)} из{' '}
        {formatIasMoney(sheet.totalAmount)}
      </span>
    </p>
  );
  const noteBlock = sheet.note?.trim() ? (
    <p className={styles.detailNote}>Примечание: {sheet.note}</p>
  ) : null;
  /** Ведомость в корзине: когда и кто её туда убрал. */
  const deletedBlock = sheet.deletedAt ? (
    <p className={styles.deletedNotice} role="status">
      Ведомость в корзине с {formatIasDateTime(sheet.deletedAt)}
      {sheet.deletedBy ? ` — убрал ${sheet.deletedBy.name}` : ''}. Она не ждёт выплаты и скрыта из
      списка расчётников и план-графика; строки и переписка сохранены. Вернуть её можно из корзины
      раздела «Расчётники мастеров».
    </p>
  ) : null;
  const alerts = (
    <>
      {message ? (
        <div className={isStyles.pageMessage}>
          <span>{message}</span>
          <button type="button" onClick={() => setMessage(null)} aria-label="Закрыть">
            ×
          </button>
        </div>
      ) : null}
      {notice ? (
        <div className={isStyles.pageMessage} role="status">
          <span>{notice}</span>
        </div>
      ) : null}
    </>
  );

  /** Режим правки — форма со своими кнопками (сама рисует бланк data-modal-form). */
  const editForm =
    editMode && canEditSheets && !isDeleted ? (
      <InstallerAdvanceSheetForm
        mode="edit"
        installers={model.installers}
        sheet={sheet}
        submitting={saving}
        onSubmit={submitEdit}
        onCancel={() => setEditMode(false)}
      />
    ) : null;

  /** Таблица строк — белая карточка (на странице и на голубом бланке модалки). */
  const itemsSection = (
    <section className={styles.itemsCard} aria-label="Строки ведомости">
      <h2 className={styles.itemsTitle}>
        Авансы по договорам{' '}
        {sheet.questionCount > 0 ? (
          <span className={styles.questionCountSubline}>
            вопросов открыто: {sheet.questionCount}
          </span>
        ) : null}
      </h2>
      <div className={styles.itemsTableWrap}>
        <table className={styles.itemsTable}>
          <thead>
            <tr>
              <th className={styles.colIndex}>№</th>
              <th>Договор</th>
              <th>Заказчик, адрес</th>
              <th className={styles.colAmount}>Сумма</th>
              <th className={styles.colStatus}>Статус</th>
              <th className={styles.colActions}>Действия</th>
            </tr>
          </thead>
          <tbody>
            {sheet.items.map((item, index) => (
              <ItemRow
                key={item.id}
                item={item}
                index={index}
                sheetDeleted={isDeleted}
                canManagePayments={canManagePayments}
                canComment={canComment && !isDeleted}
                commentsOpen={openCommentsItemId === item.id}
                commentDraft={commentDrafts[item.id] ?? ''}
                commentBusy={commentBusyItemId === item.id}
                onToggleComments={() => toggleComments(item.id)}
                onCommentDraft={(value) => setCommentDraft(item.id, value)}
                onCommentSubmit={() => void submitComment(item.id)}
                onPay={() => openPayModal({ kind: 'item', itemId: item.id })}
                onUnpay={() => setUnpayTarget(item.id)}
                onRemove={
                  canRemoveItems && item.status !== 'PAID'
                    ? () => setRemoveTarget(item.id)
                    : undefined
                }
                onResolveQuestion={() => void resolveQuestion(item.id)}
              />
            ))}
          </tbody>
        </table>
      </div>
      <p className={styles.detailNote}>
        Отметка «Выплачено» создаёт запись в журнале авансов договора — она же появляется в разделе
        «Расчёт мастеров». Строки без привязки к договору в журнал не попадают. Отрицательная строка
        — удержание: запись журнала создаётся с минусом. Выплаты отмечает только супер-админ.
      </p>
    </section>
  );

  const editOrItems = editForm ?? itemsSection;

  /** Вложенные модалки: выплата, отмена выплаты, удаление. */
  const nestedDialogs = (
    <>
      {payTarget ? (
        <Modal
          isOpen
          onClose={closePayModal}
          title={
            payTarget.kind === 'all'
              ? `Выплатить всю ведомость (${pendingCount})`
              : payTargetIsDeduction
                ? 'Провести удержание'
                : 'Отметить аванс выплаченным'
          }
          size="sm"
          showCloseButton
          compactOnMobile
        >
          <form
            data-modal-form
            onSubmit={(e) => {
              e.preventDefault();
              void submitPay();
            }}
          >
            <div data-modal-form-grid>
              <div data-modal-form-group>
                <label htmlFor="ias-pay-at">Дата выдачи *</label>
                <input
                  id="ias-pay-at"
                  type="date"
                  value={payAt}
                  onChange={(e) => setPayAt(e.target.value)}
                  disabled={paySubmitting}
                  required
                />
              </div>
              <div data-modal-form-group>
                <label htmlFor="ias-pay-method">Способ оплаты</label>
                <select
                  id="ias-pay-method"
                  value={payMethod}
                  onChange={(e) => setPayMethod(e.target.value as 'CASH' | 'BANK')}
                  disabled={paySubmitting}
                >
                  {Object.entries(payMethodLabels).map(([value, label]) => (
                    <option key={value} value={value}>
                      {label}
                    </option>
                  ))}
                </select>
              </div>
            </div>
            <p data-modal-form-hint>
              {payTargetItem && !payTargetItem.packageId ? (
                <>
                  Строка без привязки к договору — запись в журнале авансов и «Расчёте мастеров» не
                  создаётся, отметка о выдаче остаётся только в ведомости.
                </>
              ) : payTargetIsDeduction ? (
                <>
                  Удержание: в журнале авансов появится запись с минусом — выданные авансы мастера
                  по договору в «Расчёте мастеров» уменьшатся.
                </>
              ) : (
                <>
                  Будет создана запись журнала авансов по договору — она же появится в разделе
                  «Расчёт мастеров».
                </>
              )}
            </p>
            <div data-modal-form-actions>
              <button
                type="button"
                data-modal-btn="secondary"
                onClick={closePayModal}
                disabled={paySubmitting}
              >
                Отмена
              </button>
              <button
                type="submit"
                data-admin-mutation
                data-modal-btn="primary"
                disabled={paySubmitting || !payAt}
              >
                {paySubmitting
                  ? 'Сохранение…'
                  : payTargetIsDeduction
                    ? 'Провести удержание'
                    : 'Отметить выплаченным'}
              </button>
            </div>
          </form>
        </Modal>
      ) : null}

      {unpayTarget ? (
        <ConfirmModal
          isOpen
          onClose={() => setUnpayTarget(null)}
          onConfirm={() => void submitUnpay()}
          title={unpayIsDeduction ? 'Отмена удержания' : 'Отмена выплаты'}
          message={
            unpayIsDeduction
              ? 'Запись уйдёт из журнала авансов и «Расчёта мастеров», строка снова будет ожидать проведения. Продолжить?'
              : 'Запись уйдёт из журнала авансов и «Расчёта мастеров», строка снова будет ожидать выдачи. Продолжить?'
          }
          confirmText={unpayIsDeduction ? 'Отменить удержание' : 'Отменить выплату'}
          variant="danger"
          closeOnConfirm={false}
          confirmLoading={unpaySubmitting}
        />
      ) : null}

      {removeItem ? (
        <ConfirmModal
          isOpen
          onClose={() => setRemoveTarget(null)}
          onConfirm={() => void submitRemove()}
          title="Отправить расчёт в корзину?"
          message={`Расчёт по ${
            removeItem.packageId
              ? `договору «${removeItem.contractNumber || '—'}»`
              : `строке «${removeItem.purpose || 'Выдача без договора'}»`
          } (${removeItem.customerName || 'без заказчика'}) на ${formatIasMoney(
            removeItem.amount
          )} будет убран из ведомости № ${sheet.number}. Переписка по строке удалится вместе с ней. ${
            sheet.paidCount > 0 && sheet.paidCount === sheet.items.length - 1
              ? 'Это последняя невылаченная строка — ведомость станет полностью выплаченной.'
              : ''
          }`}
          confirmText="В корзину"
          variant="danger"
          closeOnConfirm={false}
          confirmLoading={removeSubmitting}
        />
      ) : null}

      {deleteOpen ? (
        <ConfirmModal
          isOpen
          onClose={() => setDeleteOpen(false)}
          onConfirm={() => void submitDelete()}
          title="Убрать ведомость в корзину?"
          message={`Ведомость № ${sheet.number} уйдёт в корзину: она пропадёт из списка расчётников и из невыплаченных (в том числе из чипов план-графика ремонта), строки и переписка сохранятся. Вернуть её можно будет из корзины. Выданных строк в ведомости нет — журнал авансов не изменится.`}
          confirmText="Удалить"
          variant="danger"
          closeOnConfirm={false}
          confirmLoading={deleteSubmitting}
        />
      ) : null}
    </>
  );

  /**
   * Модальный вид — как у новых модалок админки (напр., «Добавить клиента в базу»):
   * заголовок, статус и сервисные кнопки («Печать»/«PDF»/«Обновить») даёт Modal
   * (title/titleAside), контент — на голубом бланке data-modal-form: подсказка,
   * компактные реквизиты, таблица строк; внизу — основные действия.
   */
  if (inModal) {
    if (editForm) {
      return (
        <div className={shellClass}>
          {alerts}
          {editForm}
          {nestedDialogs}
        </div>
      );
    }

    return (
      <div className={shellClass}>
        {alerts}
        <div className={styles.detailFormShell} data-modal-form data-modal-density="compact">
          <p data-modal-form-hint>
            Ведомость авансов одного мастера по нескольким договорам. Отметка «Выплачено» создаёт
            запись в журнале авансов договора — она же видна в разделе «Расчёт мастеров». Выплаты
            отмечает только супер-админ.
          </p>

          {metaRow}
          {noteBlock}
          {deletedBlock}

          {itemsSection}

          {pendingCount > 0 && !isDeleted ? (
            <div data-modal-form-actions>
              <button
                type="button"
                data-admin-mutation
                data-modal-btn="primary"
                className={styles.payAllBtn}
                disabled={!canManagePayments}
                title={
                  canManagePayments
                    ? `Выплатить все невыданные строки (${pendingCount})`
                    : 'Отметить выплату может только супер-админ'
                }
                onClick={() => openPayModal({ kind: 'all' })}
              >
                Выплатить все ({pendingCount})
              </button>
            </div>
          ) : null}
        </div>
        {nestedDialogs}
      </div>
    );
  }

  return (
    <div className={shellClass}>
      {backLink}

      <div className={cdHub.editorHeader}>
        <div className={cdHub.contractsListHeaderLeft}>
          <div className={cdHub.contractsHeaderTitleRow}>
            <div className={cdHub.contractsHeaderTitleCluster}>
              <h1 className={cdHub.title}>Ведомость № {sheet.number}</h1>
              <SheetStatusBadge status={sheet.status} paidCount={sheet.paidCount} />
            </div>
          </div>
          {metaRow}
          {noteBlock}
          {deletedBlock}
        </div>
        <div className={`${cdChrome.headerButtonsRow} ${cdHub.contractsListHeaderActions}`}>
          <button
            type="button"
            className={styles.itemActionBtn}
            onClick={() => printInstallerAdvanceSheet(sheet)}
          >
            Печать
          </button>
          <button
            type="button"
            className={styles.itemActionBtn}
            onClick={() => void downloadInstallerAdvanceSheetPdf(sheet)}
          >
            PDF
          </button>
          {canManagePayments && pendingCount > 0 && !isDeleted ? (
            <button
              type="button"
              data-admin-mutation
              className={`${styles.itemActionBtn} ${styles.itemActionPrimary}`}
              onClick={() => openPayModal({ kind: 'all' })}
            >
              Выплатить все ({pendingCount})
            </button>
          ) : null}
          {canEditSheets && !editMode && !isDeleted ? (
            <button
              type="button"
              data-admin-mutation
              className={styles.itemActionBtn}
              disabled={sheet.status === 'PAID' && !canManagePayments}
              title={
                sheet.status === 'PAID'
                  ? canManagePayments
                    ? 'Ведомость выплачена — редактирование доступно только супер-админу'
                    : 'Ведомость выплачена — редактировать может только супер-админ'
                  : undefined
              }
              onClick={() => setEditMode(true)}
            >
              Редактировать
            </button>
          ) : null}
          {canDelete ? (
            <button
              type="button"
              data-admin-mutation
              className={`${styles.itemActionBtn} ${styles.itemActionDanger}`}
              onClick={() => setDeleteOpen(true)}
            >
              Удалить
            </button>
          ) : null}
          <AdminListRefreshButton
            disabled={loading}
            busy={loading}
            title="Обновить ведомость"
            aria-label="Обновить ведомость"
            onClick={() => void refresh()}
          />
        </div>
      </div>

      {alerts}
      {editOrItems}
      {nestedDialogs}
    </div>
  );
}

function ItemRow({
  item,
  index,
  sheetDeleted,
  canManagePayments,
  canComment,
  commentsOpen,
  commentDraft,
  commentBusy,
  onToggleComments,
  onCommentDraft,
  onCommentSubmit,
  onPay,
  onRemove,
  onUnpay,
  onResolveQuestion,
}: {
  item: InstallerAdvanceSheetItem;
  index: number;
  /** Ведомость удалена: строки «Отменено», действий по ним нет. */
  sheetDeleted: boolean;
  canManagePayments: boolean;
  canComment: boolean;
  commentsOpen: boolean;
  commentDraft: string;
  commentBusy: boolean;
  onToggleComments: () => void;
  onCommentDraft: (value: string) => void;
  onCommentSubmit: () => void;
  onPay: () => void;
  /** «Корзинка»: убрать невылаченный расчёт из ведомости; undefined — кнопки нет. */
  onRemove?: () => void;
  onUnpay: () => void;
  onResolveQuestion: () => void;
}) {
  /** Отрицательная сумма — удержание: не выдаём, а проводим (кнопки и статус — свои). */
  const deduction = isIasDeduction(item.amount);
  /** Под номером договора — направление и статус: договор «Ремонта» по план-графику. */
  const contractStatus = item.packageId ? formatIasContractStatus(item) : null;
  /** В удалённой ведомости невыплаченные строки не «ждут», а отменены вместе с ней. */
  const statusLabel = sheetDeleted
    ? IAS_DELETED_SHEET_ITEM_STATUS_LABEL
    : (deduction ? IAS_DEDUCTION_ITEM_STATUS_LABELS : IAS_ITEM_STATUS_LABELS)[item.status];
  return (
    <>
      <tr>
        <td>{index + 1}</td>
        <td>
          {item.packageId ? (
            <>
              <strong>{item.contractNumber || '—'}</strong>
              <span
                className={isStyles.cellSubline}
                title={item.repairStatus ? 'Статус договора в план-графике ремонта' : undefined}
              >
                {contractStatus ? `${item.direction} · ${contractStatus}` : item.direction}
              </span>
            </>
          ) : (
            <>
              <strong>{item.purpose || 'Выдача без договора'}</strong>
              <span className={isStyles.cellSubline}>Без привязки к договору</span>
            </>
          )}
        </td>
        <td>
          <div className={isStyles.customerCell}>
            {item.customerName || '—'}
            {item.objectAddress ? (
              <span className={isStyles.cellSubline}>{item.objectAddress}</span>
            ) : null}
          </div>
        </td>
        <td className={`num${deduction ? ` ${styles.amountDeduction}` : ''}`}>
          {formatIasMoney(item.amount)}
          {deduction ? <span className={isStyles.cellSubline}>удержание</span> : null}
        </td>
        <td>
          <span
            className={`${styles.statusBadge} ${
              styles[`status_${sheetDeleted ? 'deleted' : itemStatusTone(item.status)}`]
            }`}
          >
            {statusLabel}
          </span>
          {item.status === 'PAID' ? (
            <span className={isStyles.cellSubline}>
              {formatIasDate(item.paidAt)} ·{' '}
              {formatInstallerAdvancePaymentMethod(item.paymentMethod)}
              {item.paidBy ? ` · ${item.paidBy.name}` : ''}
            </span>
          ) : null}
        </td>
        <td>
          <div className={styles.itemActions}>
            {!sheetDeleted && canManagePayments && item.status !== 'PAID' ? (
              <button
                type="button"
                data-admin-mutation
                className={`${styles.itemActionBtn} ${styles.itemActionPrimary}`}
                onClick={onPay}
              >
                {deduction ? 'Удержать' : 'Выдать'}
              </button>
            ) : null}
            {onRemove ? (
              <button
                type="button"
                data-admin-mutation
                className={`${styles.itemActionBtn} ${styles.itemActionDanger} ${styles.itemActionIcon}`}
                title="Отправить расчёт в корзину"
                aria-label="Отправить расчёт в корзину"
                onClick={onRemove}
              >
                <TrashIcon width={15} height={15} aria-hidden />
              </button>
            ) : null}
            {!sheetDeleted && canManagePayments && item.status === 'PAID' ? (
              <button
                type="button"
                data-admin-mutation
                className={`${styles.itemActionBtn} ${styles.itemActionDanger}`}
                onClick={onUnpay}
              >
                {deduction ? 'Отменить удержание' : 'Отменить выплату'}
              </button>
            ) : null}
            {!sheetDeleted && canManagePayments && item.status === 'QUESTION' ? (
              <button type="button" className={styles.itemActionBtn} onClick={onResolveQuestion}>
                Снять вопрос
              </button>
            ) : null}
            {/* Переписку в удалённой ведомости можно читать — отвечать нельзя (canComment = false). */}
            <button
              type="button"
              className={styles.itemActionBtn}
              onClick={onToggleComments}
              aria-expanded={commentsOpen}
            >
              💬 Переписка{item.comments.length > 0 ? ` (${item.comments.length})` : ''}
            </button>
          </div>
        </td>
      </tr>
      {commentsOpen ? (
        <tr>
          <td colSpan={6}>
            <div className={styles.commentsBlock}>
              {item.comments.length === 0 ? (
                <p className={styles.commentsEmpty}>
                  {sheetDeleted
                    ? 'Сообщений нет.'
                    : 'Сообщений пока нет. Супер-админ может задать вопрос по авансу, ведущий специалист — ответить.'}
                </p>
              ) : (
                <div className={styles.commentsList}>
                  {item.comments.map((comment) => (
                    <div key={comment.id} className={styles.commentRow}>
                      <div className={styles.commentMeta}>
                        <span
                          className={`${styles.commentMetaStrong} ${
                            comment.author?.role === 'SUPER_ADMIN' ? styles.commentAuthorSuper : ''
                          }`}
                        >
                          {comment.author?.name ?? '—'}
                          {comment.author?.role === 'SUPER_ADMIN' ? ' (супер-админ)' : ''}
                        </span>{' '}
                        · {formatIasDateTime(comment.createdAt)}
                      </div>
                      <p className={styles.commentBody}>{comment.body}</p>
                    </div>
                  ))}
                </div>
              )}
              {canComment ? (
                <div className={styles.commentForm}>
                  <textarea
                    value={commentDraft}
                    onChange={(e) => onCommentDraft(e.target.value)}
                    placeholder={
                      canManagePayments
                        ? 'Вопрос по авансу (переведёт строку в статус «Есть вопрос»)…'
                        : 'Ответ ведущего специалиста…'
                    }
                    disabled={commentBusy}
                    maxLength={2000}
                  />
                  <button
                    type="button"
                    data-admin-mutation
                    className={`${styles.itemActionBtn} ${styles.itemActionPrimary}`}
                    onClick={onCommentSubmit}
                    disabled={commentBusy || !commentDraft.trim()}
                  >
                    {commentBusy ? 'Отправка…' : 'Отправить'}
                  </button>
                </div>
              ) : null}
            </div>
          </td>
        </tr>
      ) : null}
    </>
  );
}
