'use client';

import { useCallback, useEffect, useState } from 'react';

import {
  type PaymentLinkAdminItem,
  cancelPaymentLink,
  confirmPaymentLink,
  createPaymentLink,
  dismissPaymentLinkNotification,
  formatPaymentLinkAmount,
  listPaymentLinks,
} from '@/shared/api/contract-documents/payment-links';
import { CopyIcon } from '@/shared/ui/icons';
import type { MessengerShareChannel } from '@/views/admin/CRM/InstallationSchedules/shared/installationScheduleShare';
import hubStyles from '@/views/admin/ContractDocuments/packages/platform/hub/workOrders/PackageWorkOrdersHubModal.module.css';

import { openPackageCustomerMessenger } from './packageCustomerDocumentShare';
import {
  PAYMENT_LINK_FORM_OPTIONS,
  buildPaymentLinkMessage,
  paymentLinkViewState,
} from './packageInvoicePaymentLinkState';

type Props = {
  invoiceId: string;
  /** Название счёта для заголовка (№ 12 от 01.01.2027). */
  invoiceLabel: string;
  customerName: string | null;
  /** Телефон заказчика для кнопок мессенджеров. */
  phone: string;
  /** Ссылка изменилась (создана/проведена) — внешняя форма может перечитать журнал оплат. */
  onChanged?: () => void;
};

function formatWhen(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: '2-digit',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

/** Блок «Ссылка на оплату» в модалке счёта: создать, отправить, провести оплату. */
export function PackageInvoicePaymentLink({
  invoiceId,
  invoiceLabel,
  customerName,
  phone,
  onChanged,
}: Props) {
  const [link, setLink] = useState<PaymentLinkAdminItem | null>(null);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [paymentForm, setPaymentForm] = useState('INVOICE');

  const load = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      const rows = await listPaymentLinks({ invoiceId });
      setLink(rows[0] ?? null);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось загрузить ссылки на оплату');
    } finally {
      setLoading(false);
    }
  }, [invoiceId]);

  useEffect(() => {
    void load();
  }, [load]);

  const run = async (task: () => Promise<PaymentLinkAdminItem>, fallback: string) => {
    setBusy(true);
    setError(null);
    try {
      setLink(await task());
      onChanged?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : fallback);
    } finally {
      setBusy(false);
    }
  };

  const copyUrl = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  const openChannel = (channel: MessengerShareChannel) => {
    if (!link) return;
    openPackageCustomerMessenger(channel, buildPaymentLinkMessage(link, customerName), phone);
  };

  const state = paymentLinkViewState(link);

  return (
    <div data-modal-form-group role="group" aria-label="Ссылка на оплату">
      <label>Ссылка на оплату</label>
      <p data-modal-form-hint style={{ marginTop: 0 }}>
        Заказчик откроет страницу с суммой{invoiceLabel ? ` (${invoiceLabel})` : ''}, реквизитами и
        QR для оплаты, сможет нажать «Я оплатил(а)» — вы увидите это сразу.
      </p>

      {loading ? <p data-modal-form-hint>Загрузка…</p> : null}

      {!loading && state.kind === 'none' ? (
        <button
          type="button"
          data-modal-btn="primary"
          disabled={busy}
          onClick={() =>
            void run(() => createPaymentLink({ invoiceId }), 'Не удалось создать ссылку на оплату')
          }
        >
          {busy ? 'Создаём…' : 'Создать ссылку на оплату'}
        </button>
      ) : null}

      {!loading && (state.kind === 'active' || state.kind === 'notified' || state.kind === 'paid')
        ? (() => {
            const current = state.link;
            return (
              <>
                <div className={hubStyles.shareChannelRow} role="status" aria-label="Статус ссылки">
                  <strong>
                    {state.kind === 'active'
                      ? 'Ссылка активна'
                      : state.kind === 'paid'
                        ? `Оплачена${formatWhen(current.paidAt) ? ` · ${formatWhen(current.paidAt)}` : ''}${
                            current.onlinePaid ? ' (онлайн)' : ''
                          }`
                        : 'Заказчик сообщил об оплате'}
                  </strong>
                  <span>
                    {formatPaymentLinkAmount(current.amount)}
                    {current.expiresAt && state.kind === 'active'
                      ? ` · до ${formatWhen(current.expiresAt)}`
                      : ''}
                  </span>
                </div>
                {state.kind === 'notified' ? (
                  <p data-modal-form-hint>
                    {current.notifiedAt ? formatWhen(current.notifiedAt) : ''}
                    {current.notifierName ? ` · ${current.notifierName}` : ''}
                    {current.notifierComment ? `: ${current.notifierComment}` : ''}
                  </p>
                ) : null}
                {state.kind === 'active' ? (
                  <>
                    <input
                      type="text"
                      readOnly
                      value={current.payUrl}
                      aria-label="Ссылка на оплату для заказчика"
                    />
                    <div
                      className={hubStyles.shareChannelRow}
                      role="group"
                      aria-label="Отправить ссылку"
                    >
                      <button
                        type="button"
                        data-modal-btn="secondary"
                        onClick={() => openChannel('whatsapp')}
                      >
                        WhatsApp
                      </button>
                      <button
                        type="button"
                        data-modal-btn="secondary"
                        onClick={() => openChannel('telegram')}
                      >
                        Telegram
                      </button>
                      <button
                        type="button"
                        data-modal-btn="secondary"
                        onClick={() => openChannel('max')}
                      >
                        MAX
                      </button>
                      <button
                        type="button"
                        data-modal-btn="secondary"
                        onClick={() => void copyUrl(buildPaymentLinkMessage(current, customerName))}
                      >
                        <span className={hubStyles.shareCopyBtnInner}>
                          <CopyIcon tone="inherit" />
                          {copied ? 'Скопировано' : 'Копировать текст'}
                        </span>
                      </button>
                      <button
                        type="button"
                        data-modal-btn="secondary"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => cancelPaymentLink(current.id),
                            'Не удалось отозвать ссылку'
                          )
                        }
                      >
                        Отозвать ссылку
                      </button>
                    </div>
                  </>
                ) : null}
                {state.kind === 'notified' || (state.kind === 'paid' && state.needsJournal) ? (
                  <div
                    className={hubStyles.shareChannelRow}
                    role="group"
                    aria-label="Провести оплату"
                  >
                    <select
                      aria-label="Форма оплаты"
                      value={paymentForm}
                      onChange={(e) => setPaymentForm(e.target.value)}
                    >
                      {PAYMENT_LINK_FORM_OPTIONS.map((option) => (
                        <option key={option.value} value={option.value}>
                          {option.label}
                        </option>
                      ))}
                    </select>
                    <button
                      type="button"
                      data-modal-btn="primary"
                      disabled={busy}
                      onClick={() =>
                        void run(
                          () => confirmPaymentLink(current.id, { paymentForm }),
                          'Не удалось провести оплату'
                        )
                      }
                    >
                      {busy ? 'Проводим…' : 'Провести оплату'}
                    </button>
                    {state.kind === 'notified' ? (
                      <button
                        type="button"
                        data-modal-btn="secondary"
                        disabled={busy}
                        onClick={() =>
                          void run(
                            () => dismissPaymentLinkNotification(current.id),
                            'Не удалось снять отметку об оплате'
                          )
                        }
                      >
                        Снять отметку
                      </button>
                    ) : null}
                  </div>
                ) : null}
                {state.kind === 'paid' && !state.needsJournal ? (
                  <p data-modal-form-hint>
                    {current.paymentId
                      ? 'Запись в журнале оплат договора создана.'
                      : 'Оплата подтверждена. Счёт без договора — запись в журнале не создаётся.'}
                  </p>
                ) : null}
              </>
            );
          })()
        : null}

      {!loading && state.kind === 'closed' ? (
        <div className={hubStyles.shareChannelRow} role="group" aria-label="Ссылка закрыта">
          <span data-modal-form-hint>
            {state.link.status === 'EXPIRED' ? 'Ссылка истекла.' : 'Ссылка отозвана.'}
          </span>
          <button
            type="button"
            data-modal-btn="secondary"
            disabled={busy}
            onClick={() =>
              void run(
                () => createPaymentLink({ invoiceId }),
                'Не удалось создать ссылку на оплату'
              )
            }
          >
            Создать новую
          </button>
        </div>
      ) : null}

      {error ? <p data-modal-form-error>{error}</p> : null}
    </div>
  );
}
