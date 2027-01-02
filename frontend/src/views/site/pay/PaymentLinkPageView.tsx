'use client';

import { useCallback, useEffect, useState } from 'react';

import Link from 'next/link';
import { useParams } from 'next/navigation';

import {
  type PublicPaymentLink,
  formatPaymentLinkAmount,
  getPublicPaymentLink,
  notifyPaymentLink,
  startPaymentLinkOnline,
} from '@/shared/api/contract-documents/payment-links';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import styles from './PaymentLinkPage.module.css';
import { buildRequisiteLines, hasBankDetails, requisiteLinesToText } from './paymentLinkRequisites';
import { redirectTo } from './redirectTo';

const EMPTY_EXECUTOR: PublicPaymentLink['executor'] = {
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

function formatWhen(iso: string | null): string {
  if (!iso) return '';
  try {
    return new Date(iso).toLocaleString('ru-RU', {
      day: '2-digit',
      month: 'long',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
    });
  } catch {
    return iso;
  }
}

export function PaymentLinkPageView() {
  const params = useParams();
  const token = typeof params?.token === 'string' ? params.token : '';

  const [link, setLink] = useState<PublicPaymentLink | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [name, setName] = useState('');
  const [comment, setComment] = useState('');
  const [busy, setBusy] = useState(false);
  const [formError, setFormError] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);

  const load = useCallback(async () => {
    if (!token) {
      setError('Ссылка недействительна');
      setLoading(false);
      return;
    }
    setLoading(true);
    setError(null);
    try {
      const data = await getPublicPaymentLink(token);
      setLink(data);
      setName((prev) => (prev.trim() ? prev : (data.customerName ?? '')));
    } catch (err) {
      setLink(null);
      setError(err instanceof Error ? err.message : 'Не удалось открыть страницу оплаты');
    } finally {
      setLoading(false);
    }
  }, [token]);

  useEffect(() => {
    void load();
  }, [load]);

  const executor = link?.executor ?? EMPTY_EXECUTOR;
  const requisites = buildRequisiteLines(executor);
  const awaiting = link?.status === 'ACTIVE' || link?.status === 'NOTIFIED';

  const onNotify = async () => {
    if (!token || !link?.canNotify) return;
    setBusy(true);
    setFormError(null);
    try {
      setLink(
        await notifyPaymentLink(token, {
          confirmed: true,
          name: name.trim(),
          comment: comment.trim(),
        })
      );
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Не удалось отправить');
    } finally {
      setBusy(false);
    }
  };

  const onPayOnline = async () => {
    if (!token || !link?.onlinePayment) return;
    setBusy(true);
    setFormError(null);
    try {
      const result = await startPaymentLinkOnline(token);
      if (result.confirmationUrl) {
        redirectTo(result.confirmationUrl);
        return;
      }
      setFormError('Провайдер оплаты не вернул страницу оплаты — оплатите по реквизитам или QR.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Не удалось начать оплату');
    } finally {
      setBusy(false);
    }
  };

  const copyRequisites = async () => {
    try {
      await navigator.clipboard.writeText(
        `${requisiteLinesToText(requisites)}\nНазначение: ${link?.purpose ?? ''}\nСумма: ${formatPaymentLinkAmount(link?.amount ?? 0)}`
      );
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  if (loading) {
    return (
      <div className={styles.container}>
        <div className={styles.loading}>Загрузка…</div>
      </div>
    );
  }

  if (error || !link) {
    return (
      <div className={styles.container}>
        <div className={styles.error}>
          <h1 className={styles.title}>Оплата</h1>
          <p>{error ?? 'Ссылка не найдена'}</p>
          <p className={styles.hint}>
            Ссылка могла истечь, быть отозвана или указана неверно. Обратитесь к менеджеру.
          </p>
          <Link href="/" className={styles.link}>
            На главную
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className={styles.container}>
      <h1 className={styles.title}>Оплата</h1>
      <p className={styles.subtitle}>
        {link.purpose}
        {link.customerName ? ` · ${link.customerName}` : ''}
      </p>

      <p className={styles.amount}>
        Сумма к оплате: <strong>{formatPaymentLinkAmount(link.amount)}</strong>
      </p>

      {link.status === 'PAID' ? (
        <div className={styles.successBox} role="status">
          Оплата получена{link.paidAt ? ` · ${formatWhen(link.paidAt)}` : ''}. Спасибо!
        </div>
      ) : null}

      {link.status === 'NOTIFIED' ? (
        <div className={styles.statusBadge} role="status">
          Вы сообщили об оплате — менеджер проверит поступление и свяжется с вами.
        </div>
      ) : null}

      {link.status === 'EXPIRED' ? (
        <div className={`${styles.statusBadge} ${styles.statusRejected}`} role="status">
          Срок действия ссылки истёк — запросите новую у менеджера.
        </div>
      ) : null}

      {link.expiresAt && link.status === 'ACTIVE' ? (
        <p className={styles.hint}>Ссылка действительна до {formatWhen(link.expiresAt)}</p>
      ) : null}

      {link.onlinePayment && awaiting ? (
        <div className={styles.onlineBox}>
          <button
            type="button"
            className={styles.primaryBtn}
            disabled={busy}
            onClick={() => void onPayOnline()}
          >
            {busy ? 'Перенаправляем…' : 'Оплатить онлайн'}
          </button>
          <p className={styles.hint}>Банковской картой или через СБП на стороне банка.</p>
        </div>
      ) : null}

      {link.paymentQrs.length > 0 && awaiting ? (
        <div className={styles.paymentQrList} aria-label="Оплата по QR-коду">
          {link.paymentQrs.map((qr, index) => (
            <div className={styles.paymentQrBox} key={`${qr.url}-${index}`}>
              <a
                className={styles.paymentQrLink}
                href={publicUploadUrl(qr.url)}
                target="_blank"
                rel="noopener noreferrer"
                title="Открыть картинку с QR-кодом"
              >
                <img
                  className={styles.paymentQrImg}
                  src={publicUploadUrl(qr.url)}
                  alt={qr.title || 'QR-код для оплаты'}
                />
              </a>
              <div className={styles.paymentQrText}>
                <strong>{qr.title || 'Оплата по QR-коду'}</strong>
                <p>Наведите камеру телефона на QR-код — откроется оплата в приложении банка.</p>
              </div>
            </div>
          ))}
        </div>
      ) : null}

      {requisites.length > 0 && awaiting ? (
        <section className={styles.requisites} aria-label="Реквизиты для оплаты">
          <h2 className={styles.sectionTitle}>Реквизиты для перевода</h2>
          <dl className={styles.requisiteList}>
            {requisites.map((line) => (
              <div className={styles.requisiteRow} key={line.label}>
                <dt>{line.label}</dt>
                <dd>{line.value}</dd>
              </div>
            ))}
          </dl>
          <button
            type="button"
            className={styles.secondaryBtn}
            onClick={() => void copyRequisites()}
          >
            {copied ? 'Скопировано' : 'Скопировать реквизиты'}
          </button>
        </section>
      ) : null}

      {link.canNotify ? (
        <div className={styles.form}>
          <h2 className={styles.sectionTitle}>Уже оплатили?</h2>
          <p className={styles.hint}>
            Сообщите об оплате — менеджер увидит это сразу и подтвердит поступление.
          </p>
          <div className={styles.field}>
            <label htmlFor="pay-name">Ваше имя</label>
            <input
              id="pay-name"
              type="text"
              autoComplete="name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Как в переводе"
            />
          </div>
          <div className={styles.field}>
            <label htmlFor="pay-comment">Комментарий (необязательно)</label>
            <textarea
              id="pay-comment"
              rows={3}
              maxLength={1000}
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Например: перевёл(а) сегодня из Сбербанка, дата, сумма"
            />
          </div>
          {formError ? <p className={styles.formError}>{formError}</p> : null}
          <div className={styles.actions}>
            <button
              type="button"
              className={styles.primaryBtn}
              disabled={busy || name.trim().length < 2}
              onClick={() => void onNotify()}
            >
              {busy ? 'Отправляем…' : 'Я оплатил(а)'}
            </button>
          </div>
        </div>
      ) : null}

      {!hasBankDetails(executor) &&
      link.paymentQrs.length === 0 &&
      !link.onlinePayment &&
      awaiting ? (
        <p className={styles.hint}>
          Не получается оплатить? Позвоните нам — менеджер подскажет способ оплаты.
        </p>
      ) : null}
    </div>
  );
}
