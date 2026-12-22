'use client';

import { useCallback, useEffect, useMemo, useState } from 'react';

import {
  type ClientDirectoryRow,
  type CrmCustomerDetail,
  type CrmCustomerMergeResult,
  getClientDirectory,
  getCrmCustomer,
  mergeCrmCustomer,
} from '@/shared/api/admin-crm';
import confirmModalStyles from '@/shared/ui/ConfirmModal/ConfirmModal.module.css';
import { Modal } from '@/shared/ui/Modal';

import { extProfileString, formatCrmDateTime } from '../shared/crmCustomerDisplay';
import { parseObjectAddresses } from '../shared/crmCustomerExtendedProfile';
import {
  type CrmMergeSearchStatus,
  crmCustomerPhones,
  crmCustomersSharePhone,
  crmMergeAddedPreview,
  crmMergeSearchSeed,
  defaultMergeTargetId,
  formatCrmMergeSearchStatus,
} from '../shared/crmCustomerMerge';
import { personDisplayNameFromCrmDetail } from '../shared/crmCustomerName';
import { formatCrmPhoneDisplay, formatCrmPhoneOrDash } from '../shared/crmCustomerPhone';
import panelStyles from './AddCrmCustomerModal.module.css';
import styles from './CrmCustomerMergeModal.module.css';
import searchStyles from './CrmCustomerSearchPanel.module.css';

interface CrmCustomerMergeModalProps {
  isOpen: boolean;
  /** Карточка, из которой открыли объединение. */
  customer: CrmCustomerDetail;
  onClose: () => void;
  onMerged: (result: CrmCustomerMergeResult) => void;
}

function cardName(card: CrmCustomerDetail): string {
  return personDisplayNameFromCrmDetail(card) || card.email?.trim() || '—';
}

function MergeCardSummary({ card, role }: { card: CrmCustomerDetail; role: string }) {
  const ext = card.extendedProfile as Record<string, unknown> | null | undefined;
  const phones = crmCustomerPhones(card);
  const addresses = parseObjectAddresses(ext);
  return (
    <div className={styles.card}>
      <h4 className={styles.cardTitle}>
        {role}: {cardName(card)}
      </h4>
      <dl data-modal-detail className={styles.cardFields}>
        <div data-modal-field>
          <dt>Телефон</dt>
          <dd>{phones.length > 0 ? phones.map(formatCrmPhoneOrDash).join(', ') : '—'}</dd>
        </div>
        <div data-modal-field>
          <dt>E-mail</dt>
          <dd>{card.email?.trim() || '—'}</dd>
        </div>
        <div data-modal-field>
          <dt>Адрес проживания</dt>
          <dd>{extProfileString(ext, 'address')}</dd>
        </div>
        <div data-modal-field>
          <dt>Адреса объектов</dt>
          <dd>{addresses.length > 0 ? addresses.join('; ') : '—'}</dd>
        </div>
        <div data-modal-field>
          <dt>Создана</dt>
          <dd>{formatCrmDateTime(card.createdAt)}</dd>
        </div>
        <div data-modal-field>
          <dt>Связано</dt>
          <dd>
            договоров: {(card.contracts ?? []).length} · замеров: {(card.measurements ?? []).length}
          </dd>
        </div>
      </dl>
    </div>
  );
}

/**
 * Объединение карточек-дублей (только суперадмин): поиск второй карточки, выбор главной
 * и подтверждение. Сам перенос делает бэкенд; результат отдаётся в `onMerged`.
 */
export function CrmCustomerMergeModal({
  isOpen,
  customer,
  onClose,
  onMerged,
}: CrmCustomerMergeModalProps) {
  const [query, setQuery] = useState('');
  const [debouncedQuery, setDebouncedQuery] = useState('');
  const [results, setResults] = useState<ClientDirectoryRow[]>([]);
  const [searching, setSearching] = useState(false);
  const [searchError, setSearchError] = useState<string | null>(null);
  const [other, setOther] = useState<CrmCustomerDetail | null>(null);
  const [loadingOtherId, setLoadingOtherId] = useState<string | null>(null);
  const [targetId, setTargetId] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** Пользователь ищет вручную (поле поиска показывается только когда нужно). */
  const [manualSearch, setManualSearch] = useState(false);

  // Окно открыто из карточки заказчика — он и есть предмет поиска: кандидаты ищутся
  // автоматически по его телефону (цифрами, находятся все карточки с этим номером).
  const seed = useMemo(() => crmMergeSearchSeed(customer), [customer]);
  const customerPhones = useMemo(() => crmCustomerPhones(customer), [customer]);

  useEffect(() => {
    if (!isOpen) return;
    setQuery('');
    setDebouncedQuery(seed);
    setResults([]);
    setSearchError(null);
    setOther(null);
    setTargetId('');
    setError(null);
    setSubmitting(false);
    setManualSearch(false);
  }, [isOpen, customer, seed]);

  // Пустое поле = автопоиск по телефону заказчика.
  useEffect(() => {
    const t = window.setTimeout(() => setDebouncedQuery(query.trim() || seed), 380);
    return () => window.clearTimeout(t);
  }, [query, seed]);

  useEffect(() => {
    if (!isOpen) return;
    const q = debouncedQuery;
    if (q.length < 2) {
      setResults([]);
      setSearchError(null);
      return;
    }
    let cancelled = false;
    setSearching(true);
    setSearchError(null);
    getClientDirectory({ search: q, limit: 30, page: 1, expandObjectAddresses: true })
      .then((res) => {
        if (cancelled) return;
        // По адресу объекта — отдельная строка; оставляем одну строку на карточку, без себя.
        const seen = new Set<string>();
        setResults(
          (res.data ?? []).filter((row) => {
            if (row.rowSource !== 'customer' || row.id === customer.id || seen.has(row.id)) {
              return false;
            }
            seen.add(row.id);
            return true;
          })
        );
      })
      .catch((e) => {
        if (!cancelled) setSearchError(e instanceof Error ? e.message : 'Ошибка поиска');
      })
      .finally(() => {
        if (!cancelled) setSearching(false);
      });
    return () => {
      cancelled = true;
    };
  }, [isOpen, debouncedQuery, customer.id]);

  const pickOther = useCallback(
    async (row: ClientDirectoryRow) => {
      setLoadingOtherId(row.id);
      setError(null);
      try {
        const detail = await getCrmCustomer(row.id);
        setOther(detail);
        // Главная — старая карточка: в ней обычно больше данных и связей.
        setTargetId(defaultMergeTargetId(customer, detail));
      } catch {
        setError('Не удалось загрузить карточку клиента');
      } finally {
        setLoadingOtherId(null);
      }
    },
    [customer]
  );

  const target = other ? (targetId === customer.id ? customer : other) : null;
  const source = other ? (targetId === customer.id ? other : customer) : null;
  const preview = target && source ? crmMergeAddedPreview(target, source) : null;
  const samePhone = other ? crmCustomersSharePhone(customer, other) : false;

  const handleMerge = async () => {
    if (!target || !source || submitting) return;
    setSubmitting(true);
    setError(null);
    try {
      const result = await mergeCrmCustomer({
        sourceCustomerId: source.id,
        targetCustomerId: target.id,
      });
      onMerged(result);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось объединить карточки');
    } finally {
      setSubmitting(false);
    }
  };

  // Подпись над списком: по чему искали (телефон заказчика или введённый запрос) и что нашли.
  const searchStatus: CrmMergeSearchStatus =
    debouncedQuery.length < 2
      ? { state: 'tooShort' }
      : debouncedQuery === seed
        ? { state: 'byPhone', count: results.length }
        : { state: 'byQuery', query: debouncedQuery, count: results.length };

  // Поле поиска появляется, только когда автопоиску по телефону нечего предложить:
  // у карточки нет телефона, по телефону ничего не найдено или пользователь ищет вручную.
  const phoneSearchExhausted =
    Boolean(seed) && !searching && !searchError && debouncedQuery === seed && results.length === 0;
  const showSearchField = manualSearch || !seed || phoneSearchExhausted;

  // Заказчик, чью карточку объединяем: в заголовке окна сразу за названием, в скобках.
  const customerAside = (
    <span className={styles.customerAside}>
      {/* Неразрывный пробел: прижато к названию, но не слитно с его последней буквой. */}
      {'\u00A0('}
      <span className={styles.customerAsideName}>{cardName(customer)}</span>
      {customerPhones.length > 0 ? (
        <span className={styles.customerAsidePhone}>
          {', '}
          {customerPhones.map((p) => formatCrmPhoneDisplay(p) || p).join(', ')}
        </span>
      ) : null}
      {')'}
    </span>
  );

  const resultsList = (
    <>
      {searchError ? (
        <p className={searchStyles.customerCrmError} role="alert">
          {searchError}
        </p>
      ) : null}
      {!searchError ? (
        <p className={searchStyles.customerCrmMuted} role="status">
          {searching ? 'Поиск…' : formatCrmMergeSearchStatus(searchStatus)}
        </p>
      ) : null}
      {!searching && !searchError && results.length > 0 ? (
        <ul className={`${searchStyles.customerCrmResults} ${styles.resultsList}`} role="listbox">
          {results.map((row) => (
            <li key={row.id} role="option" className={searchStyles.customerCrmResultItem}>
              <button
                type="button"
                className={searchStyles.customerCrmResultButton}
                disabled={loadingOtherId !== null}
                onClick={() => void pickOther(row)}
              >
                <span className={searchStyles.customerCrmResultName}>
                  {loadingOtherId === row.id ? 'Загрузка… ' : ''}
                  {row.displayName}
                </span>
                <span className={searchStyles.customerCrmResultMeta}>
                  {[row.phone ? formatCrmPhoneOrDash(row.phone) : null, row.email]
                    .filter(Boolean)
                    .join(' · ')}
                </span>
                {row.objectAddress ? (
                  <span className={searchStyles.customerCrmResultObjectAddress}>
                    Объект: {row.objectAddress}
                  </span>
                ) : null}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
    </>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Объединение карточек клиента"
      titleAside={customerAside}
      size="lg"
      className={`${panelStyles.modalPanel} ${styles.mergePanel}`}
      showCloseButton
      compactOnMobile
    >
      <div className={styles.shell} data-modal-form data-modal-density="compact">
        {!other ? (
          <>
            <p data-modal-form-hint>
              Выберите карточку-дубль этого заказчика. Одна из карточек останется главной, вторая
              уйдёт в корзину, а её договоры, замеры и расчёты перейдут на главную.
            </p>
            {showSearchField ? (
              <div data-modal-form-group>
                <label htmlFor="crm-customer-merge-search">
                  {seed && !manualSearch
                    ? 'Дубль записан с другим телефоном — найдите его по ФИО или адресу объекта'
                    : 'Поиск карточки-дубля'}
                </label>
                {/* Без классов поля из панели поиска: его `flex-basis` в колонке формы задаёт высоту. */}
                <input
                  id="crm-customer-merge-search"
                  type="search"
                  placeholder="ФИО, телефон или адрес объекта…"
                  value={query}
                  autoComplete="off"
                  onChange={(e) => {
                    setManualSearch(true);
                    setQuery(e.target.value);
                  }}
                />
              </div>
            ) : null}
            {resultsList}
          </>
        ) : (
          <>
            <div className={styles.choiceGroup} role="radiogroup" aria-label="Главная карточка">
              <span className={styles.choiceLabel}>
                Какая карточка остаётся главной (вторая — дубль, уйдёт в корзину):
              </span>
              <label className={styles.choice}>
                <input
                  type="radio"
                  name="crm-customer-merge-target"
                  checked={targetId === customer.id}
                  disabled={submitting}
                  onChange={() => setTargetId(customer.id)}
                />
                <span className={styles.choiceBody}>
                  <span className={styles.choiceTitle}>{cardName(customer)}</span>
                  <span className={styles.choiceMeta}>
                    Карточка, из которой открыто объединение · создана{' '}
                    {formatCrmDateTime(customer.createdAt)}
                  </span>
                </span>
              </label>
              <label className={styles.choice}>
                <input
                  type="radio"
                  name="crm-customer-merge-target"
                  checked={targetId === other.id}
                  disabled={submitting}
                  onChange={() => setTargetId(other.id)}
                />
                <span className={styles.choiceBody}>
                  <span className={styles.choiceTitle}>{cardName(other)}</span>
                  <span className={styles.choiceMeta}>
                    Создана {formatCrmDateTime(other.createdAt)}
                  </span>
                </span>
              </label>
            </div>

            {target && source ? (
              <div className={styles.cards}>
                <MergeCardSummary card={target} role="Главная" />
                <MergeCardSummary card={source} role="Дубль" />
              </div>
            ) : null}

            <ul className={styles.outcome}>
              {preview ? (
                <li>
                  {preview.phones.length > 0 || preview.objectAddresses.length > 0 ? (
                    <>
                      В главную добавятся из дубля
                      {preview.phones.length > 0
                        ? ` телефоны: ${preview.phones.map(formatCrmPhoneOrDash).join(', ')}`
                        : ''}
                      {preview.phones.length > 0 && preview.objectAddresses.length > 0 ? '; ' : ''}
                      {preview.objectAddresses.length > 0
                        ? ` адреса объектов: ${preview.objectAddresses.join('; ')}`
                        : ''}
                      .
                    </>
                  ) : (
                    'Все телефоны и адреса объектов дубля уже есть в главной карточке.'
                  )}
                </li>
              ) : null}
              {source ? (
                <li>
                  На главную перейдут все связи дубля: договоров: {(source.contracts ?? []).length},
                  замеров: {(source.measurements ?? []).length}, а также расчёты, счета, сделки,
                  взаимодействия и задачи.
                </li>
              ) : null}
              <li>
                Подписанные договоры не изменятся — блок «Заказчик» обновится только у договоров в
                работе.
              </li>
              <li>
                Дубль уйдёт в корзину с отметкой «объединена в …» и не будет восстанавливаться.
              </li>
            </ul>

            {!samePhone ? (
              <p className={styles.warning} role="alert">
                У карточек нет общего телефона — убедитесь, что это один и тот же заказчик.
              </p>
            ) : null}
            {error ? <p data-modal-form-error>{error}</p> : null}

            <div className={confirmModalStyles.actions}>
              <button
                type="button"
                className={confirmModalStyles.cancelButton}
                disabled={submitting}
                onClick={() => setOther(null)}
              >
                Назад
              </button>
              <button
                data-admin-mutation
                type="button"
                className={`${confirmModalStyles.confirmButton} ${confirmModalStyles.danger}`}
                disabled={submitting}
                onClick={() => void handleMerge()}
              >
                {submitting ? 'Объединение…' : 'Объединить карточки'}
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
