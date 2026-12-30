'use client';

import { useEffect, useMemo, useState } from 'react';

import type { InstallerMaster } from '@/shared/api/admin-crm';
import {
  type InstallerAdvancePackageBalance,
  type InstallerAdvanceSheetDetail,
  type InstallerAdvanceSheetItemParams,
  getInstallerAdvancePackageBalance,
} from '@/shared/api/crm/admin-installer-advance-sheets';
import modalStyles from '@/shared/ui/Modal/Modal.module.css';
import {
  PackageOrderSearch,
  packageSearchLabel,
} from '@/views/admin/CRM/shared/PackageOrderSearch';

import styles from './InstallerAdvanceSheets.module.css';
import {
  formatIasGradeShort,
  formatIasMoney,
  isIasDeduction,
} from './installer-advance-sheets-page.constants';

type FormRow = {
  key: string;
  /** Выбранный договор; undefined — строка с ручным назначением выдачи. */
  packageId?: string;
  /** Подпись договора (№ + заказчик) в таблице строк. */
  label: string;
  /** Назначение строки без договора. */
  purpose: string;
  /** Сумма со знаком: аванс > 0, удержание (со знаком минус) < 0. */
  amount: string;
};

type FormValues = {
  installerId: string;
  note?: string;
  items: InstallerAdvanceSheetItemParams[];
};

/** Сумма из поля строки (запятая → точка); NaN — не заполнена. */
function parseRowAmount(value: string): number {
  return Number(value.trim().replace(',', '.'));
}

/**
 * Остаток з/п мастера по выбранному договору: «начислено − выдано» как в
 * «Расчёте мастеров». После ввода суммы строки показывает остаток после
 * аванса либо после удержания (отрицательная сумма); переплату — красным.
 */
function RowBalanceHint({
  installerId,
  packageId,
  amount,
}: {
  installerId: string;
  packageId: string;
  amount: string;
}) {
  const [balance, setBalance] = useState<InstallerAdvancePackageBalance | null>(null);
  const [loading, setLoading] = useState(false);
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!installerId || !packageId) {
      setBalance(null);
      setFailed(false);
      return;
    }
    let cancelled = false;
    setLoading(true);
    getInstallerAdvancePackageBalance(packageId, installerId)
      .then((data) => {
        if (!cancelled) {
          setBalance(data);
          setFailed(false);
        }
      })
      .catch(() => {
        if (!cancelled) setFailed(true);
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [installerId, packageId]);

  if (!installerId || !packageId) return null;
  if (loading && !balance) {
    return (
      <span className={`${styles.rowBalance} ${styles.rowBalanceMuted}`}>остаток: загрузка…</span>
    );
  }
  if (failed) {
    return (
      <span className={`${styles.rowBalance} ${styles.rowBalanceMuted}`}>остаток недоступен</span>
    );
  }
  if (!balance) return null;

  if (!balance.hasAccruals) {
    return (
      <span
        className={`${styles.rowBalance} ${styles.rowBalanceMuted}`}
        title="Назначьте мастера на строки итоговой сметы в модалке «Заказ-наряды» договора"
      >
        мастер не назначен в заказ-наряде — остаток неизвестен
      </span>
    );
  }

  const amountNumber = parseRowAmount(amount);
  const amountEntered = amount.trim() !== '' && Number.isFinite(amountNumber);
  const remaining =
    balance.balance != null && amountEntered ? balance.balance - amountNumber : null;
  const isDeduction = amountEntered && amountNumber < 0;

  if (remaining != null && remaining < 0) {
    return (
      <span className={`${styles.rowBalance} ${styles.rowBalanceOver}`}>
        переплата после {isDeduction ? 'удержания' : 'аванса'}:{' '}
        {formatIasMoney(Math.abs(remaining))}
      </span>
    );
  }

  return (
    <span className={styles.rowBalance}>
      {remaining != null ? (
        <>
          <strong>
            {isDeduction ? 'после удержания' : 'после аванса'}: {formatIasMoney(remaining)}
          </strong>
          <span className={styles.rowBalanceDetails}>
            {' '}
            (сейчас {formatIasMoney(balance.balance)})
          </span>
        </>
      ) : (
        <>
          <strong>остаток: {formatIasMoney(balance.balance)}</strong>
          <span className={styles.rowBalanceDetails}>
            {' '}
            начислено {formatIasMoney(balance.accrued)} · выдано {formatIasMoney(balance.paid)}
          </span>
        </>
      )}
    </span>
  );
}

let rowKeySeq = 0;
function nextRowKey() {
  rowKeySeq += 1;
  return `row-${rowKeySeq}`;
}

/**
 * Форма ведомости: мастер + единая панель «Поиск заказа», добавляющая выбранного
 * договор строкой в таблицу (договор → сумма → остаток з/п после аванса).
 * В режиме редактирования выплаченные строки показаны замороженными и не
 * отправляются на бэкенд.
 */
export function InstallerAdvanceSheetForm({
  mode,
  installers,
  sheet,
  initialInstallerId,
  initialItems,
  submitting,
  onSubmit,
  onCancel,
  cancelHref,
}: {
  /** Режим редактирования показывает выплаченные строки замороженными. */
  mode: 'create' | 'edit';
  installers: InstallerMaster[];
  /** Ведомость для редактирования; null/undefined — создание. */
  sheet?: InstallerAdvanceSheetDetail | null;
  /** Предзаполнение мастера при создании (напр. из строки план-графика). */
  initialInstallerId?: string;
  /** Предзаполненные строки договоров при создании; суммы вводит пользователь. */
  initialItems?: Array<{ packageId: string; label: string }>;
  submitting: boolean;
  onSubmit: (values: FormValues) => Promise<void>;
  onCancel?: () => void;
  cancelHref?: string;
}) {
  const [installerId, setInstallerId] = useState(sheet?.installer.id ?? initialInstallerId ?? '');
  const [note, setNote] = useState(sheet?.note ?? '');
  const [rows, setRows] = useState<FormRow[]>(() => {
    if (!sheet && initialItems && initialItems.length > 0) {
      return initialItems.map((item) => ({
        key: nextRowKey(),
        packageId: item.packageId,
        label: item.label,
        purpose: '',
        amount: '',
      }));
    }
    if (!sheet) return [];
    // Редактирование: невыплатенные строки — в таблицу, выплаченные — замороженными.
    return sheet.items
      .filter((item) => item.status !== 'PAID')
      .map((item) => ({
        key: nextRowKey(),
        packageId: item.packageId ?? undefined,
        label: item.packageId
          ? [item.contractNumber, item.customerName].filter(Boolean).join(' — ') ||
            'Договор без номера'
          : '',
        purpose: item.purpose ?? '',
        amount: item.amount,
      }));
  });
  const [error, setError] = useState<string | null>(null);
  /** Ошибка добавления договора панелью поиска (дубликат в таблице). */
  const [panelError, setPanelError] = useState<string | null>(null);
  /** Текст единой панели поиска; после выбора договора сбрасывается. */
  const [panelSearchValue, setPanelSearchValue] = useState('');

  /** Мастера нельзя менять, пока в ведомости есть выданные строки. */
  const hasPaidItems = (sheet?.items ?? []).some((item) => item.status === 'PAID');
  const paidRows = useMemo(
    () => (sheet?.items ?? []).filter((item) => item.status === 'PAID'),
    [sheet]
  );

  /** Итог со знаком: удержания (отрицательные строки) вычитаются из авансов. */
  const totalAmount = useMemo(
    () =>
      Math.round(
        rows.reduce((sum, row) => {
          const value = parseRowAmount(row.amount);
          return sum + (Number.isFinite(value) ? value : 0);
        }, 0) * 100
      ) / 100,
    [rows]
  );

  /** Выбранный в панели договор становится строкой таблицы; панель освобождается. */
  const handlePanelSelect = (pkg: { id: string }, label: string) => {
    const exists =
      rows.some((row) => row.packageId === pkg.id) ||
      paidRows.some((row) => row.packageId === pkg.id);
    if (exists) {
      setPanelError('Этот договор уже есть в ведомости');
      return;
    }
    setPanelError(null);
    setRows((current) => [
      ...current,
      { key: nextRowKey(), packageId: pkg.id, label, purpose: '', amount: '' },
    ]);
    setPanelSearchValue('');
  };

  /** Строка без договора: назначение вводится вручную (выдача или удержание), остаток не считается. */
  const addManualRow = () => {
    setRows((current) => [
      ...current,
      { key: nextRowKey(), packageId: undefined, label: '', purpose: '', amount: '' },
    ]);
  };

  const updateRow = (key: string, patch: Partial<FormRow>) => {
    setRows((current) => current.map((row) => (row.key === key ? { ...row, ...patch } : row)));
  };

  const removeRow = (key: string) => {
    setRows((current) => current.filter((row) => row.key !== key));
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (!installerId) {
      setError('Выберите мастера');
      return;
    }
    const seenPackages = new Set<string>(
      paidRows.flatMap((item) => (item.packageId ? [item.packageId] : []))
    );
    const items: InstallerAdvanceSheetItemParams[] = [];
    for (const row of rows) {
      const amount = parseRowAmount(row.amount);
      const amountRounded = Math.round(amount * 100) / 100;
      const rowLabel = row.packageId ? row.label : 'строки без договора';
      // Сумма не может быть нулевой: аванс — положительная, удержание — отрицательная.
      if (!Number.isFinite(amount) || amountRounded === 0) {
        setError(
          `Укажите сумму для «${rowLabel}» — аванс положительным числом, удержание со знаком минус`
        );
        return;
      }
      if (!row.packageId && !row.purpose.trim()) {
        setError('Укажите назначение выдачи для строки без договора');
        return;
      }
      if (row.packageId) {
        if (seenPackages.has(row.packageId)) {
          setError('В ведомости не может быть двух строк по одному договору');
          return;
        }
        seenPackages.add(row.packageId);
        items.push({ packageId: row.packageId, amount: amountRounded });
      } else {
        items.push({ purpose: row.purpose.trim(), amount: amountRounded });
      }
    }
    // Последнюю невыплаченную строку можно убрать, только если есть выплаченные:
    // частично выплаченная ведомость закрывается. Иначе ведомость стала бы пустой.
    if (items.length === 0 && !(mode === 'edit' && paidRows.length > 0)) {
      setError('Добавьте хотя бы одну строку — договор или выдачу без договора');
      return;
    }
    setError(null);
    try {
      await onSubmit({
        installerId,
        note: note.trim() ? note.trim() : undefined,
        items,
      });
    } catch (submitError) {
      setError(
        submitError instanceof Error ? submitError.message : 'Не удалось сохранить ведомость'
      );
    }
  };

  return (
    <div className={`${modalStyles.content} ${styles.formShell} ${styles.formPage}`}>
      <form data-modal-form onSubmit={(e) => void handleSubmit(e)}>
        {mode === 'create' ? (
          <p data-modal-form-hint>
            Ведомость — еженедельный список авансов одного мастера по нескольким договорам. Найдите
            заказ панелью поиска — он добавится строкой в таблицу; после ввода суммы рядом виден
            остаток з/п по договору. Можно добавить и строку без привязки к договору — укажите
            назначение вручную. Для удержания (например, мастер переполучил авансы по договору)
            укажите отрицательную сумму — со знаком минус. Если у мастера уже есть созданная сегодня
            невыплаченная ведомость, строки автоматически добавятся в неё. Выплаты отмечает
            супер-админ.
          </p>
        ) : null}

        <div data-modal-form-grid>
          <div data-modal-form-group>
            <label htmlFor="ias-installer">Мастер *</label>
            <select
              id="ias-installer"
              value={installerId}
              onChange={(e) => setInstallerId(e.target.value)}
              disabled={submitting || (mode === 'edit' && hasPaidItems)}
              required
            >
              <option value="">— выбрать мастера —</option>
              {installers.map((master) => (
                <option key={master.id} value={master.id}>
                  {formatIasGradeShort(master.grade)
                    ? `${master.fullName} (${formatIasGradeShort(master.grade)})`
                    : master.fullName}
                </option>
              ))}
            </select>
            {mode === 'edit' && hasPaidItems ? (
              <p className={styles.fieldHint}>
                Мастера нельзя сменить: в ведомости уже есть выданные строки.
              </p>
            ) : null}
          </div>
        </div>

        <div className={styles.rowsCard}>
          <span className={styles.rowsCardLabel}>
            Строки ведомости (договор или назначение выдачи → сумма) *
          </span>

          <div className={styles.searchPanelWrap}>
            <PackageOrderSearch
              id="ias-package-search"
              searchValue={panelSearchValue}
              selectedPackageId=""
              onSearchChange={(value) => {
                setPanelSearchValue(value);
                setPanelError(null);
              }}
              onSelect={(pkg) => handlePanelSelect(pkg, packageSearchLabel(pkg))}
              onClear={() => {
                setPanelSearchValue('');
                setPanelError(null);
              }}
            />
            {panelError ? <p className={styles.panelError}>{panelError}</p> : null}
          </div>

          <button
            type="button"
            className={styles.addManualRowBtn}
            onClick={addManualRow}
            disabled={submitting}
            title="Добавить строку о выдаче или удержании без привязки к договору"
          >
            + Выдача без договора
          </button>

          {paidRows.map((item) => (
            <div key={item.id} className={styles.frozenRow}>
              <span>
                {isIasDeduction(item.amount) ? 'Удержано' : 'Выплачено'}{' '}
                {item.paidAt ? `(${item.paidAt.split('-').reverse().join('.')})` : ''}:{' '}
                {item.packageId
                  ? `${item.contractNumber || 'Договор без номера'}${
                      item.customerName ? ` — ${item.customerName}` : ''
                    }`
                  : `${item.purpose || 'Выдача без договора'} (без договора)`}
              </span>
              <strong className={styles.frozenRowAmount}>{formatIasMoney(item.amount)}</strong>
            </div>
          ))}

          {rows.length > 0 ? (
            <div className={styles.rowsTable}>
              <div className={`${styles.rowsTableRow} ${styles.rowsTableHead}`}>
                <span>Договор / Назначение выдачи</span>
                <span>Сумма, ₽</span>
                <span>Остаток з/п</span>
                <span />
              </div>
              {rows.map((row) => (
                <div key={row.key} className={styles.rowsTableRow}>
                  {row.packageId ? (
                    <div className={styles.rowContract}>{row.label}</div>
                  ) : (
                    <input
                      className={styles.rowPurposeInput}
                      placeholder="Напр. Подъём материалов на этаж"
                      value={row.purpose}
                      onChange={(e) => updateRow(row.key, { purpose: e.target.value })}
                      disabled={submitting}
                      autoComplete="off"
                      maxLength={500}
                      aria-label="Назначение выдачи (строка без договора)"
                    />
                  )}
                  {/* Без inputMode="decimal": цифровая клавиатура не даёт ввести минус удержания. */}
                  <input
                    title="Для удержания укажите сумму со знаком минус"
                    placeholder="0"
                    className={isIasDeduction(row.amount) ? styles.rowAmountDeduction : undefined}
                    value={row.amount}
                    onChange={(e) => updateRow(row.key, { amount: e.target.value })}
                    disabled={submitting}
                    autoComplete="off"
                    aria-label={`Сумма: ${row.packageId ? row.label : 'выдача без договора'}`}
                  />
                  <div className={styles.rowBalanceCell}>
                    {row.packageId ? (
                      <RowBalanceHint
                        installerId={installerId}
                        packageId={row.packageId}
                        amount={row.amount}
                      />
                    ) : (
                      <span className={styles.rowBalanceMuted}>без привязки к договору</span>
                    )}
                  </div>
                  <button
                    type="button"
                    className={styles.formRowRemove}
                    onClick={() => removeRow(row.key)}
                    disabled={submitting}
                    title="Убрать строку"
                    aria-label={`Убрать строку: ${
                      row.packageId ? row.label : 'выдача без договора'
                    }`}
                  >
                    ×
                  </button>
                </div>
              ))}
            </div>
          ) : (
            <p className={styles.rowsEmpty}>
              {mode === 'edit' && paidRows.length > 0
                ? 'Невыплаченных строк нет: после сохранения в ведомости останутся только выплаченные строки.'
                : 'Найдите заказ панелью поиска выше — выбранный договор появится здесь строкой. Или добавьте выдачу без договора, указав назначение вручную.'}
            </p>
          )}
        </div>

        <div data-modal-form-group>
          <label htmlFor="ias-note">Примечание</label>
          <textarea
            id="ias-note"
            rows={2}
            value={note}
            onChange={(e) => setNote(e.target.value)}
            disabled={submitting}
            placeholder="Напр. Авансы за неделю 14.10–20.10"
            maxLength={2000}
          />
        </div>

        <div className={styles.formTotalRow}>
          <span>{totalAmount < 0 ? 'Итого к удержанию:' : 'Итого к выдаче:'}</span>
          <span className={styles.formTotalValue}>
            {formatIasMoney(totalAmount < 0 ? Math.abs(totalAmount) : totalAmount)}
          </span>
        </div>

        {error ? <p data-modal-form-error>{error}</p> : null}

        <div data-modal-form-actions>
          {onCancel ? (
            <button
              type="button"
              data-modal-btn="secondary"
              onClick={onCancel}
              disabled={submitting}
            >
              Отмена
            </button>
          ) : null}
          {cancelHref ? (
            <a href={cancelHref} data-modal-btn="secondary">
              Отмена
            </a>
          ) : null}
          <button type="submit" data-admin-mutation data-modal-btn="primary" disabled={submitting}>
            {submitting ? 'Сохранение…' : mode === 'create' ? 'Создать ведомость' : 'Сохранить'}
          </button>
        </div>
      </form>
    </div>
  );
}
