'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { getContractDocumentExecutorProfiles } from '@/shared/api/admin-contract-document-packages';
import {
  type ContractDocumentSigningSessionCreated,
  createPackageSigningSession,
  listPackageSigningSessions,
  remoteSigningStatusLabel,
} from '@/shared/api/contract-documents/admin-contract-document-signing';
import { downscaleImageFile } from '@/shared/lib/images/downscaleImageFile';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';
import { Modal } from '@/shared/ui/Modal';
import { CopyIcon } from '@/shared/ui/icons';
import panelStyles from '@/views/admin/CRM/Customers/modals/AddCrmCustomerModal.module.css';
import { formatCrmPhoneInput } from '@/views/admin/CRM/Customers/shared/crmCustomerPhone';
import type { MessengerShareChannel } from '@/views/admin/CRM/InstallationSchedules/shared/installationScheduleShare';
import { packageExecutorProfilesKind } from '@/views/admin/ContractDocuments/packages/platform/catalogKinds';
import { normalizeExecutorRequisiteProfile } from '@/views/admin/ContractDocuments/packages/platform/form/executorBankFields';
import hubStyles from '@/views/admin/ContractDocuments/packages/platform/hub/workOrders/PackageWorkOrdersHubModal.module.css';
import type { PackageDocumentTabId } from '@/views/admin/ContractDocuments/packages/platform/tabs/packageDocumentTabs';
import cdHubModals from '@/views/admin/ContractDocuments/styles/hub-modals.module.css';

import { buildDocumentPdfBlob } from '../../../core/printDocument';
import { convertRtfSpecificationToPdf } from '../../families/product-like/specification/rtfFileToPdf';
import styles from './PackageCustomerDocumentsShareModal.module.css';
import { PackageRemoteSigningPhotos } from './PackageRemoteSigningPhotos';
import {
  type PackageCustomerShareContext,
  buildPackageCustomerDocumentHtml,
  buildPackageCustomerShareMailtoUrl,
  defaultSelectedCustomerDocumentTabs,
  fetchPackageShareExternalFiles,
  loadPackageCustomerShareContext,
  openPackageCustomerMessenger,
  persistPackageShareContextForm,
} from './packageCustomerDocumentShare';
import { buildContractorLabel, buildContractorSignatory } from './remoteSigningContractor';
import { type RemoteSigningPhoto, pickSigningPhotos } from './remoteSigningPhotos';
import { remoteSigningStageOf, remoteSigningStageProblem } from './remoteSigningStage';

type Props = {
  isOpen: boolean;
  onClose: () => void;
  packageId: string | null;
  onCreated?: () => void;
};

function buildSigningShareMessage(created: ContractDocumentSigningSessionCreated): string {
  const lines = [
    'Документы на ознакомление и подписание',
    `Ссылка: ${created.signUrl}`,
    `Код подтверждения: ${created.otpCode}`,
  ];
  if (created.customerName) lines.splice(1, 0, `Заказчик: ${created.customerName}`);
  const photos = created.photoReport?.length ?? 0;
  if (photos > 0) {
    lines.push(
      `К акту приложен фотоотчёт: ${photos} ${photos % 10 === 1 && photos % 100 !== 11 ? 'снимок' : photos % 10 >= 2 && photos % 10 <= 4 && (photos % 100 < 12 || photos % 100 > 14) ? 'снимка' : 'снимков'} — откройте ссылку, чтобы просмотреть.`
    );
  }
  lines.push('Откройте ссылку, просмотрите документы и введите код для подписания.');
  return lines.join('\n');
}

export function PackageRemoteSigningModal({ isOpen, onClose, packageId, onCreated }: Props) {
  const [ctx, setCtx] = useState<PackageCustomerShareContext | null>(null);
  const [selectedTabs, setSelectedTabs] = useState<PackageDocumentTabId[]>([]);
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState('');
  const [sendEmail, setSendEmail] = useState(true);
  const [loading, setLoading] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [created, setCreated] = useState<ContractDocumentSigningSessionCreated | null>(null);
  const [copied, setCopied] = useState(false);
  const [executorRequisitesPdf, setExecutorRequisitesPdf] = useState<{
    url: string;
    name: string;
  } | null>(null);
  const [includeRequisitesPdf, setIncludeRequisitesPdf] = useState(false);
  const [paymentQrs, setPaymentQrs] = useState<Array<{ url: string; title: string }>>([]);
  const [includePaymentQr, setIncludePaymentQr] = useState(false);
  const [signedTabs, setSignedTabs] = useState<Set<string>>(new Set());
  // Фотоотчёт к акту (цифровая приёмка)
  const [photos, setPhotos] = useState<RemoteSigningPhoto[]>([]);
  const [photoError, setPhotoError] = useState<string | null>(null);
  const photosRef = useRef<RemoteSigningPhoto[]>([]);
  const photoSeqRef = useRef(0);
  const abortRef = useRef(false);

  useEffect(() => {
    photosRef.current = photos;
  }, [photos]);

  // Превью снимков (object URL) освобождаем при размонтировании
  useEffect(
    () => () => {
      photosRef.current.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
    },
    []
  );

  const revokePhotos = (list: RemoteSigningPhoto[]) => {
    list.forEach((photo) => URL.revokeObjectURL(photo.previewUrl));
  };

  const addPhotos = (files: File[]) => {
    const pick = pickSigningPhotos(files, photos.length);
    setPhotoError(pick.error);
    if (!pick.accepted.length) return;
    const added = pick.accepted.map((file) => ({
      id: `${Date.now()}-${photoSeqRef.current++}`,
      file,
      previewUrl: URL.createObjectURL(file),
    }));
    setPhotos((prev) => [...prev, ...added]);
  };

  const removePhoto = (id: string) => {
    const target = photos.find((photo) => photo.id === id);
    if (target) URL.revokeObjectURL(target.previewUrl);
    setPhotos((prev) => prev.filter((photo) => photo.id !== id));
  };

  useEffect(() => {
    if (!isOpen || !packageId) return;
    abortRef.current = false;
    setCreated(null);
    setError(null);
    setBusy(false);
    setExecutorRequisitesPdf(null);
    setIncludeRequisitesPdf(false);
    setPaymentQrs([]);
    setIncludePaymentQr(false);
    revokePhotos(photosRef.current);
    setPhotos([]);
    setPhotoError(null);
    setLoading(true);
    void loadPackageCustomerShareContext(packageId)
      .then(async (next) => {
        if (abortRef.current) return;
        setCtx(next);
        setSelectedTabs(defaultSelectedCustomerDocumentTabs(next.shareableDocuments));
        setPhone(next.customerPhone ? formatCrmPhoneInput(next.customerPhone) : '');
        setEmail(next.customerEmail);
        setSendEmail(Boolean(next.customerEmail));
        // Карточка с реквизитами (PDF) конкретного исполнителя, выбранного в пакете.
        // Каталог тот же, из которого выбирает исполнитель редактор пакета.
        try {
          const profiles = await getContractDocumentExecutorProfiles(
            packageExecutorProfilesKind(next.packageKind)
          );
          const items = (profiles.items ?? []).map(normalizeExecutorRequisiteProfile);
          const title = next.form.executor.selectedProfileTitle?.trim();
          const company = next.form.executor.companyName?.trim();
          const inn = next.form.executor.inn?.trim();
          const profile = title
            ? items.find((it) => it.title.trim() === title)
            : // Старые пакеты без выбранного набора — сопоставляем по организации/ИНН.
              items.find(
                (it) =>
                  (company && (it.companyName ?? '').trim() === company) ||
                  (inn && it.inn?.trim() === inn)
              );
          if (profile?.requisitesPdfUrl) {
            if (abortRef.current) return;
            setExecutorRequisitesPdf({
              url: profile.requisitesPdfUrl,
              name: profile.requisitesPdfName || 'Реквизиты.pdf',
            });
          }
          if (profile?.paymentQrs?.length) {
            if (abortRef.current) return;
            setPaymentQrs(
              profile.paymentQrs
                .map((qr) => ({ url: (qr.url ?? '').trim(), title: (qr.title ?? '').trim() }))
                .filter((qr) => qr.url)
                .slice(0, 2)
            );
            // QR у исполнителя есть — «Отправить ссылку на оплату» включена по умолчанию.
            setIncludePaymentQr(true);
          }
        } catch {
          // Справочник реквизитов недоступен — просто не прикладываем PDF.
        }
      })
      .catch((err) => {
        if (abortRef.current) return;
        setError(err instanceof Error ? err.message : 'Не удалось загрузить пакет');
        setCtx(null);
      })
      .finally(() => {
        if (!abortRef.current) setLoading(false);
      });
    return () => {
      abortRef.current = true;
    };
  }, [isOpen, packageId]);

  // Какие документы уже подписаны заказчиком по ЭП — для бейджа «подписан ЭП»
  // в перечне. Источник — подписанные (SIGNED) сессии дистанционного подписания.
  useEffect(() => {
    if (!isOpen || !packageId) return;
    setSignedTabs(new Set());
    let aborted = false;
    void listPackageSigningSessions(packageId)
      .then((sessions) => {
        if (aborted) return;
        const tabs = new Set<string>();
        for (const session of sessions) {
          if (session.status !== 'SIGNED') continue;
          for (const doc of session.documents) {
            // Справочные вложения (карточка реквизитов) ЭП не подписываются.
            if (doc.unsignedAttachment || doc.tabId === 'executorRequisites') continue;
            tabs.add(doc.tabId);
          }
        }
        setSignedTabs(tabs);
      })
      .catch(() => {
        // История подписания недоступна — показываем перечень без бейджей.
      });
    return () => {
      aborted = true;
    };
  }, [isOpen, packageId]);

  const toggleTab = useCallback((tabId: PackageDocumentTabId) => {
    setSelectedTabs((prev) =>
      prev.includes(tabId) ? prev.filter((id) => id !== tabId) : [...prev, tabId]
    );
  }, []);

  const message = useMemo(() => (created ? buildSigningShareMessage(created) : ''), [created]);

  // Правила этапов: договор и акты — отдельными сессиями, акты после договора.
  // Подписанные сессии ЭП (бейдж «подписан ЭП») — самостоятельный признак того,
  // что договор уже подписан, даже если форма пакета загружена до подписания.
  const stageProblem = useMemo(
    () => (ctx ? remoteSigningStageProblem({ selectedTabs, ctx, signedTabs }) : null),
    [ctx, selectedTabs, signedTabs]
  );

  // Фотоотчёт (цифровая приёмка) — только к акту, отправляемому отдельной сессией
  const photoStage = useMemo(() => remoteSigningStageOf(selectedTabs).stage, [selectedTabs]);
  const photoStageEnabled = photoStage === 'ACT_ACCEPTANCE' || photoStage === 'ACT_START';

  // Акт снят с выбора — фотоотчёт к нему не отправляется
  useEffect(() => {
    if (photoStageEnabled) return;
    revokePhotos(photosRef.current);
    setPhotos([]);
    setPhotoError(null);
  }, [photoStageEnabled]);

  const createSession = async () => {
    if (!ctx || !packageId || selectedTabs.length === 0) return;
    setBusy(true);
    setError(null);
    try {
      /**
       * Черновик уходит на подписание: сохраняем форму, из которой собраны PDF. Подписав документы,
       * клиент фиксирует договор ровно в том виде, в каком подписал (смета подписанного договора
       * больше не пересчитывается из расчётов).
       */
      if (ctx.packageStatus !== 'CONTRACT_CONCLUDED' && selectedTabs.includes('contract')) {
        await persistPackageShareContextForm(ctx);
      }
      const docs: Array<{
        tabId: string;
        label: string;
        file: Blob;
        fileName: string;
        isExternalFile?: boolean;
        unsignedAttachment?: boolean;
      }> = [];
      for (const tab of selectedTabs) {
        const meta = ctx.shareableDocuments.find((d) => d.tabId === tab);
        const label = meta?.label ?? tab;
        if (meta?.isExternalFile) {
          // Внешние файлы (файл спецификации, чертежи потолков) — каждый отдельным документом.
          const externals = await fetchPackageShareExternalFiles(ctx, meta);
          if (externals.length === 0) {
            setError(
              `Не удалось загрузить файлы «${label}». Проверьте прикреплённые файлы или исключите их из выбора.`
            );
            setBusy(false);
            return;
          }
          for (const external of externals) {
            // RTF конвертируем в PDF, чтобы заказчик получил привычный PDF;
            // при сбое конвертации отправляем исходный файл.
            if (/\.rtf$/i.test(external.name)) {
              const pdf = await convertRtfSpecificationToPdf(external, external.name);
              if (pdf) {
                docs.push({ tabId: tab, label, file: pdf, fileName: pdf.name });
                continue;
              }
            }
            docs.push({
              tabId: tab,
              label: externals.length > 1 ? `${label} (${external.name})` : label,
              file: external,
              fileName: external.name,
              isExternalFile: true,
            });
          }
          continue;
        }
        const html = buildPackageCustomerDocumentHtml(ctx, tab).trim();
        if (!html) {
          setError(`Нет данных для документа «${label}»`);
          setBusy(false);
          return;
        }
        const { blob, fileName } = await buildDocumentPdfBlob(html, label, `${tab}.pdf`, {
          contractCompact: true,
        });
        docs.push({ tabId: tab, label, file: blob, fileName });
      }

      if (includeRequisitesPdf && executorRequisitesPdf) {
        const pdfRes = await fetch(publicUploadUrl(executorRequisitesPdf.url));
        if (!pdfRes.ok) {
          setError('Не удалось загрузить PDF с реквизитами исполнителя. Попробуйте ещё раз.');
          setBusy(false);
          return;
        }
        const pdfBlob = await pdfRes.blob();
        docs.push({
          tabId: 'executorRequisites',
          label: 'Карточка с реквизитами (PDF)',
          file: pdfBlob,
          fileName: executorRequisitesPdf.name.toLowerCase().endsWith('.pdf')
            ? executorRequisitesPdf.name
            : `${executorRequisitesPdf.name}.pdf`,
          isExternalFile: true,
          // Карточка реквизитов — справочное вложение: без штампов ЭП, протокола и подписанных копий.
          unsignedAttachment: true,
        });
      }

      // Крупные снимки с телефона уменьшаем на клиенте — не гнать мегабайты по мобильной сети
      const photoReportFiles = photoStageEnabled
        ? await Promise.all(
            photos.map(async (photo) => ({
              file: await downscaleImageFile(photo.file),
              fileName: photo.file.name,
            }))
          )
        : [];

      const result = await createPackageSigningSession(packageId, {
        documents: docs,
        customerName: ctx.form.customer.fullName,
        customerPhone: phone,
        customerEmail: email,
        sendEmail: sendEmail && Boolean(email.trim()),
        contractorLabel: buildContractorLabel(ctx.form.executor),
        contractorSignatory: buildContractorSignatory(ctx.form.executor),
        ...(includePaymentQr && paymentQrs.length > 0 ? { paymentQrs } : {}),
        ...(photoReportFiles.length ? { photoReportFiles } : {}),
      });
      setCreated(result);
      onCreated?.();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось создать ссылку');
    } finally {
      setBusy(false);
    }
  };

  const openChannel = (channel: MessengerShareChannel) => {
    if (!message) return;
    openPackageCustomerMessenger(channel, message, phone);
  };

  const openMailto = () => {
    if (!message || !email.trim() || !created) return;
    const url = buildPackageCustomerShareMailtoUrl(
      email,
      'Документы на ознакомление и подписание',
      message
    );
    if (url) window.open(url, '_blank', 'noopener,noreferrer');
  };

  const copyAll = async () => {
    if (!message) return;
    try {
      await navigator.clipboard.writeText(message);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      setCopied(false);
    }
  };

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Отправить на подписание"
      titleAside={
        ctx?.contractNumberLabel?.trim() ? `№ ${ctx.contractNumberLabel.trim()}` : undefined
      }
      size="md"
      className={panelStyles.modalPanel}
      showCloseButton
      compactOnMobile
      alignTop
    >
      <div
        className={`${panelStyles.formShell} ${cdHubModals.neutralFormShell}`}
        data-modal-form
        data-modal-density="compact"
      >
        {!created ? (
          <>
            <p data-modal-form-hint style={{ marginTop: 0 }}>
              Заказчик получит ссылку для просмотра PDF и код подтверждения. На документы будет
              поставлена отметка (штамп) о подписании со стороны Подрядчика, а после ввода кода
              заказчиком — отметка о подписании ПЭП и итоговый протокол. Договор, акты и доп.
              соглашения подписаются отдельными сессиями: сначала договор, затем акты и Д/с.
            </p>
            {loading ? <p data-modal-form-hint>Загрузка…</p> : null}
            {ctx && !loading ? (
              <div data-modal-form-group>
                <div className={styles.docListHeader}>
                  <label>Документы</label>
                  <div className={styles.docListHeaderActions}>
                    <button
                      type="button"
                      className={styles.docListLinkBtn}
                      onClick={() => {
                        setSelectedTabs(ctx.shareableDocuments.map((d) => d.tabId));
                        setIncludeRequisitesPdf(true);
                      }}
                    >
                      Все
                    </button>
                    <button
                      type="button"
                      className={styles.docListLinkBtn}
                      onClick={() => {
                        setSelectedTabs([]);
                        setIncludeRequisitesPdf(false);
                      }}
                    >
                      Снять
                    </button>
                  </div>
                </div>
                <div className={styles.docList} role="group" aria-label="Документы">
                  {ctx.shareableDocuments.map((doc) => {
                    const checked = selectedTabs.includes(doc.tabId);
                    return (
                      <label
                        key={doc.tabId}
                        className={`${styles.docItem}${checked ? ` ${styles.docItemSelected}` : ''}`}
                      >
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleTab(doc.tabId)}
                        />
                        <span>
                          {doc.label}
                          {signedTabs.has(doc.tabId) ? (
                            <span className={styles.signedBadge}>подписан ЭП</span>
                          ) : null}
                          {doc.isExternalFile ? (
                            <span className={styles.docItemHint}>
                              {doc.externalFileUrls?.length
                                ? ` (файлы: ${doc.externalFileUrls.length})`
                                : ` (прикреплённый файл: ${doc.externalFileName || 'спецификация'})`}
                            </span>
                          ) : null}
                        </span>
                      </label>
                    );
                  })}
                </div>
                {executorRequisitesPdf ? (
                  <label
                    className={`${styles.docItem}${
                      includeRequisitesPdf ? ` ${styles.docItemSelected}` : ''
                    }`}
                  >
                    <input
                      type="checkbox"
                      checked={includeRequisitesPdf}
                      onChange={(e) => setIncludeRequisitesPdf(e.target.checked)}
                    />
                    <span>
                      Приложить карточку с реквизитами исполнителя
                      <span className={styles.docItemHint}>
                        {' '}
                        (PDF: {executorRequisitesPdf.name}) — для ознакомления, подписания не
                        требует
                      </span>
                    </span>
                  </label>
                ) : null}
                <label className={styles.docItem}>
                  <input
                    type="checkbox"
                    checked={includePaymentQr && paymentQrs.length > 0}
                    disabled={paymentQrs.length === 0}
                    onChange={(e) => setIncludePaymentQr(e.target.checked)}
                  />
                  <span>
                    Отправить ссылку на оплату
                    <span className={styles.docItemHint}>
                      {paymentQrs.length > 0
                        ? ` — заказчик увидит на странице подписания: ${paymentQrs
                            .map((qr) => qr.title || 'QR-код')
                            .join(' · ')}`
                        : ' — к карточке исполнителя не прикреплён QR-код (справочник «Реквизиты»)'}
                    </span>
                  </span>
                </label>
              </div>
            ) : null}

            {ctx && !loading && photoStageEnabled ? (
              <PackageRemoteSigningPhotos
                photos={photos}
                onAdd={addPhotos}
                onRemove={removePhoto}
                disabled={busy}
              />
            ) : null}

            <div data-modal-form-group>
              <label htmlFor="remote-sign-phone">Телефон заказчика</label>
              <input
                id="remote-sign-phone"
                type="tel"
                value={phone}
                onChange={(e) => setPhone(formatCrmPhoneInput(e.target.value))}
                placeholder="+7(000)-000-00-00"
              />
            </div>
            <div data-modal-form-group>
              <label htmlFor="remote-sign-email">E-mail заказчика</label>
              <input
                id="remote-sign-email"
                type="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </div>
            <label className={styles.docItem}>
              <input
                type="checkbox"
                checked={sendEmail}
                disabled={!email.trim()}
                onChange={(e) => setSendEmail(e.target.checked)}
              />
              <span>Отправить ссылку и код на e-mail</span>
            </label>

            {stageProblem ? <p data-modal-form-error>{stageProblem}</p> : null}
            {error ? <p data-modal-form-error>{error}</p> : null}
            {photoError ? <p data-modal-form-error>{photoError}</p> : null}

            <div data-modal-form-actions>
              <button type="button" data-modal-btn="secondary" onClick={onClose}>
                Отмена
              </button>
              <button
                type="button"
                data-modal-btn="primary"
                disabled={busy || loading || !ctx || selectedTabs.length === 0 || !!stageProblem}
                onClick={() => void createSession()}
              >
                {busy ? 'Готовим PDF и ссылку…' : 'Создать ссылку'}
              </button>
            </div>
          </>
        ) : (
          <>
            <p data-modal-form-hint style={{ marginTop: 0 }}>
              Статус: <strong>{remoteSigningStatusLabel(created.status)}</strong>
              {created.emailSent ? ' · письмо отправлено' : null}
            </p>
            <div data-modal-form-group>
              <label>Ссылка для заказчика</label>
              <input type="text" readOnly value={created.signUrl} />
            </div>
            <div data-modal-form-group>
              <label>Код подтверждения</label>
              <input type="text" readOnly value={created.otpCode} />
            </div>
            <div data-modal-form-group>
              <label htmlFor="remote-sign-msg">Текст для мессенджера</label>
              <textarea
                id="remote-sign-msg"
                className={hubStyles.shareMessageTextarea}
                rows={5}
                readOnly
                value={message}
              />
            </div>
            {error ? <p data-modal-form-error>{error}</p> : null}
            <div className={hubStyles.shareChannelRow} role="group" aria-label="Каналы">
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
              <button type="button" data-modal-btn="secondary" onClick={() => openChannel('max')}>
                MAX
              </button>
              <button
                type="button"
                data-modal-btn="secondary"
                disabled={!email.trim()}
                onClick={openMailto}
              >
                Почта
              </button>
              <button type="button" data-modal-btn="secondary" onClick={() => void copyAll()}>
                <span className={hubStyles.shareCopyBtnInner}>
                  <CopyIcon tone="inherit" />
                  {copied ? 'Скопировано' : 'Копировать'}
                </span>
              </button>
            </div>
            <div data-modal-form-actions className={hubStyles.shareModalActions}>
              <button type="button" data-modal-btn="secondary" onClick={onClose}>
                Закрыть
              </button>
            </div>
          </>
        )}
      </div>
    </Modal>
  );
}
