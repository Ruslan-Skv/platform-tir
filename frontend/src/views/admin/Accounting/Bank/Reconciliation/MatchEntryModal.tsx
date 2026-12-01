'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import type {
  ReconciliationEntry,
  ReconciliationMovement,
  ReconciliationSuggestion,
} from '@/shared/api/accounting/admin-bank-reconciliation';
import { Modal } from '@/shared/ui/Modal';
import { DP_PAYMENT_FORM_LABELS } from '@/views/admin/CRM/MoneyMovements/money-movements-page.constants';

import { formatDateRu, formatMoneyRub } from '../../accounting-invoices-page.utils';
import { BANK_ENTRY_TYPE_LABELS, BANK_LABELS } from '../bank-page.constants';
import styles from './Reconciliation.module.css';

type MatchEntryModalProps = {
  isOpen: boolean;
  onClose: () => void;
  entry: ReconciliationEntry | null;
  /** Непокрытые оплаты того же способа, что и зачисление (кандидаты на привязку). */
  candidates: ReconciliationMovement[];
  /** Непокрытые оплаты других способов — способ зачисления в записи банка мог
   *  определиться при импорте неверно (например, оплата по счёту от организации
   *  отмечена как «Терминал + QR»). */
  otherCandidates: ReconciliationMovement[];
  busy: boolean;
  canEdit: boolean;
  canDelete: boolean;
  onLink: (bankEntryId: string, movementIds: string[]) => void;
  onUnlink: (linkId: string) => void;
  onUnlinkAll: (bankEntryId: string) => void;
};

const SUGGESTION_REASON_LABELS: Record<ReconciliationSuggestion['reason'], string> = {
  exact: 'точное совпадение суммы',
  day: 'все оплаты одного дня',
  window: 'все оплаты за окно зачисления',
  counterparty: 'оплаты контрагента за окно зачисления',
  subset: 'часть оплат одного дня',
};

function paymentFormLabel(paymentForm: string): string {
  return DP_PAYMENT_FORM_LABELS[paymentForm] ?? paymentForm;
}

/** Строка оплаты-кандидата: чекбокс, дата, менеджер, договор, заказчик, сумма. */
function CandidateRow({
  movement,
  checked,
  counterpartyMatch,
  showPaymentForm,
  disabled,
  onToggle,
}: {
  movement: ReconciliationMovement;
  checked: boolean;
  /** Заказчик оплаты совпадает с контрагентом зачисления. */
  counterpartyMatch: boolean;
  /** Показывать способ оплаты — в списке оплат других способов. */
  showPaymentForm: boolean;
  disabled: boolean;
  onToggle: () => void;
}) {
  return (
    <li className={styles.movementRow}>
      <label className={styles.candidateLabel}>
        <input type="checkbox" checked={checked} onChange={onToggle} disabled={disabled} />
        <span className={styles.movementDate}>{formatDateRu(movement.paymentDate)}</span>
        <span className={styles.movementTitle}>
          {movement.managerName || '—'}
          {movement.contractNumber ? ` · №${movement.contractNumber}` : ''}
          {movement.customerName ? ` · ${movement.customerName}` : ''}
        </span>
        {showPaymentForm ? (
          <span className={styles.movementForm}>{paymentFormLabel(movement.paymentForm)}</span>
        ) : null}
        {counterpartyMatch ? (
          <span
            className={styles.partyMatch}
            title="Заказчик оплаты совпадает с контрагентом зачисления"
          >
            контрагент
          </span>
        ) : null}
        {movement.executorName ? (
          <span className={styles.movementExecutor}>{movement.executorName}</span>
        ) : null}
        <span className={styles.movementAmount}>
          {formatMoneyRub(String(Math.min(Number(movement.amount), Number(movement.remainder))))}
        </span>
      </label>
    </li>
  );
}

/**
 * Модалка сопоставления поступления: зафиксированные оплаты (с возможностью
 * отвязки), предложение автоматики и ручной выбор кандидатов-оплат — того же
 * способа и (когда способ зачисления определён неверно) других способов.
 */
export function MatchEntryModal({
  isOpen,
  onClose,
  entry,
  candidates,
  otherCandidates,
  busy,
  canEdit,
  canDelete,
  onLink,
  onUnlink,
  onUnlinkAll,
}: MatchEntryModalProps) {
  const [search, setSearch] = useState('');
  const [selected, setSelected] = useState<Set<string>>(new Set());

  // Предложение автоматики выбрано по умолчанию при открытии.
  useEffect(() => {
    if (!isOpen || !entry) return;
    setSearch('');
    setSelected(new Set(entry.suggestion ? entry.suggestion.movements.map((m) => m.id) : []));
  }, [isOpen, entry]);

  const remaining = entry ? Number(entry.remainingAmount) : 0;
  const counterpartyMatchIds = useMemo(() => new Set(entry?.counterpartyMatchIds ?? []), [entry]);

  /** Совпавший контрагент — первым: с него начинается ручная привязка. */
  const visibleCandidates = useCallback(
    (list: ReconciliationMovement[]) => {
      const q = search.trim().toLowerCase();
      return list
        .filter((m) => {
          if (!q) return true;
          return [m.paymentDate, m.customerName, m.managerName, m.contractNumber]
            .filter(Boolean)
            .some((value) => String(value).toLowerCase().includes(q));
        })
        .sort(
          (a, b) => Number(counterpartyMatchIds.has(b.id)) - Number(counterpartyMatchIds.has(a.id))
        );
    },
    [search, counterpartyMatchIds]
  );

  const sameTypeCandidates = useMemo(
    () => visibleCandidates(candidates),
    [candidates, visibleCandidates]
  );
  const otherTypeCandidates = useMemo(
    () => visibleCandidates(otherCandidates),
    [otherCandidates, visibleCandidates]
  );

  const selectedSum = useMemo(
    () =>
      [...candidates, ...otherCandidates]
        .filter((m) => selected.has(m.id))
        .reduce((acc, m) => acc + Math.min(Number(m.amount), Number(m.remainder)), 0),
    [candidates, otherCandidates, selected]
  );
  const crossTypeSelected = otherCandidates.some((m) => selected.has(m.id));

  const over = selectedSum > remaining + 0.005;
  // Расхождение (например, из-за округления) не блокирует сверку: зафиксируется
  // доступный остаток зачисления, а разница сохранится пометкой в связи.
  const overAmount = over ? selectedSum - remaining : 0;
  const cappedSum = over ? remaining : selectedSum;

  const toggle = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  if (!entry) return null;

  const suggestion = entry.suggestion;
  const suggestionForms = [
    ...new Set((suggestion?.movements ?? []).map((m) => paymentFormLabel(m.paymentForm))),
  ];

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title={`Сопоставление поступления — ${formatDateRu(entry.entryDate)}, ${BANK_LABELS[entry.bank]}, ${formatMoneyRub(entry.total)}`}
      size="lg"
      showCloseButton
      compactOnMobile
    >
      <div data-modal-form>
        <p data-modal-form-hint>
          {BANK_ENTRY_TYPE_LABELS[entry.entryType]} · Зачислено {formatMoneyRub(entry.amount)}
          {Number(entry.fee) > 0 ? ` · комиссия ${formatMoneyRub(entry.fee)}` : ''}
          {Number(entry.refund) > 0 ? ` · возврат ${formatMoneyRub(entry.refund)}` : ''}
          {entry.counterparty ? ` · Контрагент: ${entry.counterparty}` : ''}. Зафиксированные суммы
          не участвуют в дальнейших сверках.
        </p>

        {entry.links.length > 0 ? (
          <div className={styles.section}>
            <div className={styles.sectionTitle}>
              Зафиксировано ({formatMoneyRub(entry.coveredAmount)} из {formatMoneyRub(entry.total)})
              {canDelete ? (
                <button
                  type="button"
                  className={styles.dangerLinkBtn}
                  disabled={busy}
                  onClick={() => onUnlinkAll(entry.id)}
                >
                  Снять всю фиксацию
                </button>
              ) : null}
            </div>
            <ul className={styles.movementList}>
              {entry.links.map((link) => (
                <li key={link.id} className={styles.movementRow}>
                  <span className={styles.movementDate}>
                    {formatDateRu(link.moneyMovement.paymentDate)}
                  </span>
                  <span className={styles.movementTitle}>
                    {link.moneyMovement.managerName || '—'}
                    {link.moneyMovement.contractNumber
                      ? ` · №${link.moneyMovement.contractNumber}`
                      : ''}
                    {link.moneyMovement.customerName ? ` · ${link.moneyMovement.customerName}` : ''}
                  </span>
                  {link.moneyMovement.executorName ? (
                    <span className={styles.movementExecutor}>
                      {link.moneyMovement.executorName}
                    </span>
                  ) : null}
                  <span className={styles.movementAmount}>{formatMoneyRub(link.amount)}</span>
                  {link.note ? <span className={styles.linkNote}>{link.note}</span> : null}
                  {canDelete ? (
                    <button
                      type="button"
                      className={styles.unLinkBtn}
                      disabled={busy}
                      onClick={() => onUnlink(link.id)}
                      title="Снять фиксацию этой оплаты (супер-админ)"
                      aria-label="Снять фиксацию оплаты"
                    >
                      ×
                    </button>
                  ) : null}
                </li>
              ))}
            </ul>
          </div>
        ) : null}

        {remaining > 0.005 && canEdit ? (
          <div className={styles.section}>
            <div className={styles.sectionTitle}>
              Непокрытые оплаты для привязки
              <span className={styles.sectionHint}>
                Остаток зачисления: <strong>{formatMoneyRub(entry.remainingAmount)}</strong>
              </span>
            </div>
            {suggestion ? (
              <p className={styles.suggestionHint}>
                Автоматика предлагает ({SUGGESTION_REASON_LABELS[suggestion.reason]}):{' '}
                {formatMoneyRub(suggestion.amount)} — выбраны по умолчанию.
                {suggestion.mismatchAmount && Number(suggestion.mismatchAmount) > 0 ? (
                  <span className={styles.overWarn}>
                    {' '}
                    Расхождение {formatMoneyRub(suggestion.mismatchAmount)} (округление):
                    зафиксируется {formatMoneyRub(entry.remainingAmount)} с пометкой о разнице.
                  </span>
                ) : null}
              </p>
            ) : null}
            {suggestion?.crossType ? (
              <p className={styles.crossTypeHint}>
                Способ оплат в ДП — {suggestionForms.join(', ')}, а зачисление отмечено как «
                {BANK_ENTRY_TYPE_LABELS[entry.entryType]}»: похоже, способ зачисления определился
                неверно при импорте. Проверьте состав, а после фиксации исправьте способ записи в
                разделе «Банк».
              </p>
            ) : null}
            <input
              type="search"
              className={styles.candidateSearch}
              placeholder="Поиск: дата, заказчик, менеджер, № договора…"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              disabled={busy}
              aria-label="Поиск оплат для привязки"
            />
            {sameTypeCandidates.length === 0 && otherTypeCandidates.length === 0 ? (
              <p className={styles.emptyHint}>
                Непокрытых оплат за период не найдено — расхождение требует проверки вручную.
              </p>
            ) : (
              <>
                {otherTypeCandidates.length > 0 ? (
                  <p className={styles.subsectionTitle}>
                    Тот же способ, что и зачисление
                    {sameTypeCandidates.length === 0 ? ' — таких оплат не найдено' : ''}
                  </p>
                ) : null}
                {sameTypeCandidates.length > 0 ? (
                  <ul className={styles.movementList}>
                    {sameTypeCandidates.map((movement) => (
                      <CandidateRow
                        key={movement.id}
                        movement={movement}
                        checked={selected.has(movement.id)}
                        counterpartyMatch={counterpartyMatchIds.has(movement.id)}
                        showPaymentForm={false}
                        disabled={busy}
                        onToggle={() => toggle(movement.id)}
                      />
                    ))}
                  </ul>
                ) : null}
                {otherTypeCandidates.length > 0 ? (
                  <>
                    <p className={styles.subsectionTitle}>
                      Другие способы оплаты
                      <span className={styles.sectionHint}>
                        способ зачисления в записи банка мог определиться неверно
                      </span>
                    </p>
                    <ul className={styles.movementList}>
                      {otherTypeCandidates.map((movement) => (
                        <CandidateRow
                          key={movement.id}
                          movement={movement}
                          checked={selected.has(movement.id)}
                          counterpartyMatch={counterpartyMatchIds.has(movement.id)}
                          showPaymentForm
                          disabled={busy}
                          onToggle={() => toggle(movement.id)}
                        />
                      ))}
                    </ul>
                  </>
                ) : null}
              </>
            )}
            <div className={styles.selectionRow}>
              <span>
                Выбрано: <strong>{formatMoneyRub(String(selectedSum))}</strong>
                {over ? (
                  <span className={styles.overWarn}>
                    {' '}
                    — расхождение {formatMoneyRub(String(overAmount))}: будет зафиксировано{' '}
                    {formatMoneyRub(String(cappedSum))} с пометкой о разнице
                  </span>
                ) : null}
                {crossTypeSelected ? (
                  <span className={styles.overWarn}>
                    {' '}
                    — способ оплаты отличается от зачисления: после фиксации проверьте способ записи
                    в разделе «Банк»
                  </span>
                ) : null}
              </span>
              <button
                type="button"
                data-admin-mutation
                data-modal-btn="primary"
                disabled={busy || selected.size === 0}
                onClick={() => onLink(entry.id, [...selected])}
              >
                {busy ? 'Фиксация…' : 'Зафиксировать сверку'}
              </button>
            </div>
          </div>
        ) : null}
      </div>
    </Modal>
  );
}
