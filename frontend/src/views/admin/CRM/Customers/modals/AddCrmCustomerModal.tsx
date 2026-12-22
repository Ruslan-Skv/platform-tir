'use client';

import { type FormEvent, useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAdminSectionCanEdit } from '@/features/admin/contexts/AdminSectionPermissionContext';
import {
  type CrmCustomerDetail,
  type CrmCustomerDuplicate,
  checkCrmCustomerDuplicates,
  createCrmCustomer,
  getCrmCustomer,
  updateCrmCustomer,
} from '@/shared/api/admin-crm';
import { BadgeTooltip } from '@/shared/ui/BadgeTooltip';
import { Modal } from '@/shared/ui/Modal';
import modalStyles from '@/views/admin/Catalog/Components/shared/ComponentCatalogModal.module.css';

import { CrmCustomerFormFields } from '../shared/CrmCustomerFormFields';
import {
  crmDetailWithPreferredObjectAddress,
  normalizeObjectAddresses,
  parseObjectAddresses,
} from '../shared/crmCustomerExtendedProfile';
import {
  computeCrmCustomerFormFillPercent,
  crmCustomerFillPercentHint,
  getCrmCustomerFillBannerToneClass,
} from '../shared/crmCustomerFillPercent';
import {
  type CrmCustomerFormState,
  crmCustomerFormAddressString,
  emptyCrmCustomerForm,
  personNameFromForm,
} from '../shared/crmCustomerForm';
import {
  type CrmCustomerFormFieldErrors,
  clearCrmCustomerFieldError,
  getFirstCrmCustomerFormError,
  hasCrmCustomerFormErrors,
  isCrmCustomerCreateMinimumFilled,
  validateCrmCustomerForm,
} from '../shared/crmCustomerFormValidation';
import { crmObjectAddressesMissingInCard } from '../shared/crmCustomerMerge';
import { buildPersonExtendedProfileFields, parseFullNameString } from '../shared/crmCustomerName';
import { formatCrmPhoneDisplay, normalizeCrmPhonesList } from '../shared/crmCustomerPhone';
import phoneStyles from './AddCrmCustomerModal.module.css';

const MODAL_TITLE = 'Добавить клиента в базу';

type CustomerDraft = {
  /** Устар.: одна строка ФИО — разбирается на фамилию, имя, отчество */
  fullName?: string;
  lastName?: string;
  firstName?: string;
  patronymic?: string;
  phone?: string;
  residenceAddress?: string;
  objectAddress?: string;
  /** Устар.: с формы замера — трактуется как адрес объекта */
  address?: string;
};

function draftHasContent(draft: CustomerDraft | undefined): boolean {
  if (!draft) return false;
  return Boolean(
    draft.fullName?.trim() ||
    draft.lastName?.trim() ||
    draft.firstName?.trim() ||
    draft.patronymic?.trim() ||
    draft.phone?.trim() ||
    draft.residenceAddress?.trim() ||
    draft.objectAddress?.trim() ||
    draft.address?.trim()
  );
}

function formFromDraft(draft: CustomerDraft): CrmCustomerFormState {
  const objectAddr = draft.objectAddress?.trim() || draft.address?.trim() || '';
  const legacyFull = draft.fullName?.trim() ?? '';
  const parsed = legacyFull ? parseFullNameString(legacyFull) : null;
  const residence = draft.residenceAddress?.trim() ?? '';
  return {
    ...emptyCrmCustomerForm(),
    entityType: 'PERSON',
    lastName: draft.lastName?.trim() || parsed?.lastName || '',
    firstName: draft.firstName?.trim() || parsed?.firstName || '',
    patronymic: draft.patronymic?.trim() || parsed?.patronymic || '',
    phones: draft.phone?.trim()
      ? [formatCrmPhoneDisplay(draft.phone.trim()) || draft.phone.trim()]
      : [''],
    address: residence,
    // Черновик приходит одной строкой — показываем поле «одной строкой».
    ...(residence ? { addressStructured: null } : {}),
    objectAddresses: objectAddr ? [objectAddr] : [],
  };
}

export function AddCrmCustomerModal({
  isOpen,
  onClose,
  onCreated,
  onUseExisting,
  initialDraft,
}: {
  isOpen: boolean;
  onClose: () => void;
  /** Передаётся тело ответа API создания заказчика (для подстановки в формы и т.п.). */
  onCreated?: (created: unknown) => void;
  /**
   * Дубль оказался тем же клиентом: новая карточка не создаётся, вызывающая форма
   * получает существующую карточку (с добавленными адресами объекта, если они были новые).
   */
  onUseExisting?: (detail: CrmCustomerDetail) => void;
  /** Подстановка полей только при открытии модалки (например с формы замера до привязки карточки). */
  initialDraft?: CustomerDraft;
}) {
  const { canEdit } = useAdminSectionCanEdit();
  const [form, setForm] = useState<CrmCustomerFormState>(emptyCrmCustomerForm);
  const [fieldErrors, setFieldErrors] = useState<CrmCustomerFormFieldErrors>({});
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [duplicates, setDuplicates] = useState<CrmCustomerDuplicate[]>([]);
  const [usingDuplicateId, setUsingDuplicateId] = useState<string | null>(null);
  const wasOpenRef = useRef(false);
  const initialDraftRef = useRef(initialDraft);
  /** Осознанный обход проверки дублей после показа найденных карточек. */
  const forceCreateRef = useRef(false);
  const formRef = useRef<HTMLFormElement>(null);

  initialDraftRef.current = initialDraft;

  const reset = useCallback(() => {
    setForm(emptyCrmCustomerForm());
    setFieldErrors({});
    setError(null);
    setDuplicates([]);
    forceCreateRef.current = false;
  }, []);

  const fillPercent = useMemo(() => computeCrmCustomerFormFillPercent(form), [form]);
  const canCreate = useMemo(() => isCrmCustomerCreateMinimumFilled(form), [form]);
  const hasObjectAddressesDraft = useMemo(
    () => normalizeObjectAddresses(form.objectAddresses).length > 0,
    [form.objectAddresses]
  );

  const clearFieldError = useCallback((key: string) => {
    setFieldErrors((prev) => clearCrmCustomerFieldError(prev, key));
  }, []);

  const fillPercentHintText = useMemo(
    () => crmCustomerFillPercentHint(form.entityType),
    [form.entityType]
  );

  useEffect(() => {
    const wasOpen = wasOpenRef.current;
    wasOpenRef.current = isOpen;

    if (!isOpen) {
      if (wasOpen) reset();
      return;
    }

    if (!wasOpen) {
      const draft = initialDraftRef.current;
      setForm(draftHasContent(draft) ? formFromDraft(draft!) : emptyCrmCustomerForm());
      setFieldErrors({});
      setError(null);
      setDuplicates([]);
      forceCreateRef.current = false;
    }
  }, [isOpen, reset]);

  const handleClose = useCallback(() => {
    reset();
    onClose();
  }, [onClose, reset]);

  /** Найденный «дубль» — тот же клиент: не создаём вторую карточку, а добавляем в неё
   *  новые адреса объекта и отдаём её вызывающей форме. */
  const handleUseExisting = async (duplicate: CrmCustomerDuplicate) => {
    if (!canEdit || usingDuplicateId) return;
    setUsingDuplicateId(duplicate.id);
    setError(null);
    try {
      let detail = await getCrmCustomer(duplicate.id);
      const toAdd = crmObjectAddressesMissingInCard(detail, form.objectAddresses);
      if (toAdd.length > 0) {
        await updateCrmCustomer(duplicate.id, {
          extendedProfile: {
            objectAddresses: normalizeObjectAddresses([
              ...parseObjectAddresses(detail.extendedProfile as Record<string, unknown>),
              ...toAdd,
            ]),
          },
        });
        detail = await getCrmCustomer(duplicate.id);
        // Форма, из которой создаётся карточка, работает с новым объектом — его адрес первым.
        detail = crmDetailWithPreferredObjectAddress(detail, toAdd[0]);
      }
      onUseExisting?.(detail);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Не удалось добавить адрес объекта в карточку');
    } finally {
      setUsingDuplicateId(null);
    }
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!canEdit) return;
    setError(null);
    setDuplicates([]);

    const validation = validateCrmCustomerForm(form, { mode: 'create', lockedPhones: [] });
    setFieldErrors(validation);
    if (hasCrmCustomerFormErrors(validation)) {
      setError(getFirstCrmCustomerFormError(validation));
      return;
    }

    const emailTrimmed = form.email.trim();
    const normalizedPhones = normalizeCrmPhonesList(form.phones);
    const normalizedObjectAddresses = normalizeObjectAddresses(form.objectAddresses);

    const personName = personNameFromForm(form);
    const personExt =
      form.entityType === 'PERSON' ? buildPersonExtendedProfileFields(personName) : {};

    const ext: Record<string, unknown> = {
      type: form.entityType,
      ...personExt,
      representativeFullNameNominative: form.repNom,
      representativeFullNameGenitive: form.repGen,
      organizationName: form.organizationName,
      representativePositionNominative: form.posNom,
      representativePositionGenitive: form.posGen,
      inn: form.inn,
      ogrn: form.ogrn,
      address: crmCustomerFormAddressString(form),
      ...(form.addressStructured ? { addressStructured: form.addressStructured } : {}),
      objectAddresses: normalizedObjectAddresses,
      phone: normalizedPhones[0] ?? '',
      email: form.email,
      bankDetails: form.bankDetails,
      passportSeriesNumber: form.passportSeriesNumber,
      passportIssuedBy: form.passportIssuedBy,
      passportIssueDate: form.passportIssueDate,
    };

    const repTrim = form.repNom.trim();
    const repParts = repTrim.split(/\s+/).filter(Boolean);
    let firstNameForCrm: string;
    let lastName: string | undefined;
    if (form.entityType === 'PERSON') {
      const ln = personName.lastName.trim();
      const fn = personName.firstName.trim();
      if (fn) {
        firstNameForCrm = fn;
        lastName = ln || undefined;
      } else {
        firstNameForCrm = ln;
        lastName = undefined;
      }
    } else if (repParts.length >= 2) {
      lastName = repParts[repParts.length - 1];
      firstNameForCrm = repParts.slice(0, -1).join(' ');
    } else {
      lastName = undefined;
      firstNameForCrm = repTrim;
    }

    setSubmitting(true);
    try {
      // Превалидация дублей: телефон/email/ФИО+телефон. Осознанный обход — только
      // после показа найденных карточек (кнопка «Всё равно создать»).
      if (!forceCreateRef.current) {
        const found = await checkCrmCustomerDuplicates({
          phones: normalizedPhones,
          email: emailTrimmed || null,
          firstName: form.entityType === 'PERSON' ? form.firstName.trim() || null : null,
          lastName: form.entityType === 'PERSON' ? form.lastName.trim() || null : null,
          patronymic: form.entityType === 'PERSON' ? form.patronymic.trim() || null : null,
        });
        if (found.length > 0) {
          setDuplicates(found);
          setError(
            'Найден существующий клиент с совпадающими данными (телефон, e-mail или ФИО с телефоном). Проверьте карточки ниже: возможно, нужный клиент уже есть в базе.'
          );
          return;
        }
      }

      const created = await createCrmCustomer({
        ...(forceCreateRef.current ? { allowDuplicate: true } : {}),
        ...(emailTrimmed ? { email: emailTrimmed } : {}),
        firstName: firstNameForCrm,
        lastName,
        phone: normalizedPhones[0] ?? undefined,
        phones: normalizedPhones.length > 0 ? normalizedPhones : undefined,
        company:
          form.entityType !== 'PERSON' ? form.organizationName.trim() || undefined : undefined,
        position: form.entityType !== 'PERSON' ? form.posNom.trim() || undefined : undefined,
        entityType: form.entityType,
        extendedProfile: ext,
        notes: form.notes.trim() || undefined,
      });
      onCreated?.(created);
      handleClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Ошибка сохранения');
    } finally {
      setSubmitting(false);
    }
  };

  const fillPercentTitleAside = (
    <div className={phoneStyles.fillBannerTooltipWrap}>
      <BadgeTooltip content={fillPercentHintText} side="left">
        <div
          className={`${phoneStyles.fillBanner} ${getCrmCustomerFillBannerToneClass(fillPercent)}`}
          data-modal-footer-info
          role="status"
        >
          <span data-modal-footer-info-icon aria-hidden="true" />
          <span data-modal-footer-info-text>
            <span className={phoneStyles.fillBannerTextFull}>
              Данные заказчика заполнены на {fillPercent}%.
            </span>
            <span className={phoneStyles.fillBannerTextShort}>Заполнено на {fillPercent}%</span>
          </span>
        </div>
      </BadgeTooltip>
    </div>
  );

  return (
    <Modal
      isOpen={isOpen}
      onClose={handleClose}
      title={MODAL_TITLE}
      titleAside={fillPercentTitleAside}
      size="lg"
      className={phoneStyles.modalPanel}
      showCloseButton
      compactOnMobile
    >
      <form
        ref={formRef}
        className={`${phoneStyles.formShell} ${modalStyles.formBlueShell}`}
        data-modal-form
        data-modal-density="compact"
        onSubmit={handleSubmit}
      >
        <p data-modal-form-hint style={{ marginTop: 0 }}>
          Карточка сохраняется в справочнике клиентов. В сводке «По договорам» заказчик появится
          после указания карточки на договоре.
        </p>

        <CrmCustomerFormFields
          form={form}
          setForm={setForm}
          lockedPhones={[]}
          locks={{ entityType: false, personFullName: false, organizationName: false }}
          fieldErrors={fieldErrors}
          onClearFieldError={clearFieldError}
          idPrefix="crm"
          showEntityType
          showRequiredMarks
        />

        {error ? <p data-modal-form-error>{error}</p> : null}

        {duplicates.length > 0 ? (
          <div data-modal-form-group role="alert">
            <p className={phoneStyles.phoneHint}>
              Возможные дубли ({duplicates.length}). Убедитесь, что этого клиента ещё нет в базе.
              Если это тот же клиент (например, тот же заказчик на новом объекте) — не создавайте
              вторую карточку: добавьте адрес объекта в существующую.
            </p>
            <ul>
              {duplicates.map((d) => (
                <li key={d.id} className={phoneStyles.duplicateItem}>
                  <span>
                    <strong>{d.displayName}</strong>
                    {d.phone || d.phones?.[0] ? ` — тел. ${d.phone ?? d.phones[0]}` : ''}
                    {d.email ? `, ${d.email}` : ''}
                    {d.address ? ` — ${d.address}` : ''}
                  </span>
                  <button
                    data-admin-mutation
                    type="button"
                    data-modal-btn="secondary"
                    disabled={submitting || usingDuplicateId !== null}
                    onClick={() => void handleUseExisting(d)}
                  >
                    {usingDuplicateId === d.id
                      ? 'Сохранение…'
                      : hasObjectAddressesDraft
                        ? 'Это тот же клиент — добавить адрес объекта в эту карточку'
                        : 'Это тот же клиент — использовать эту карточку'}
                  </button>
                </li>
              ))}
            </ul>
            <button
              data-admin-mutation
              type="button"
              data-modal-btn="secondary"
              disabled={submitting}
              onClick={() => {
                forceCreateRef.current = true;
                setDuplicates([]);
                setError(null);
                formRef.current?.requestSubmit();
              }}
            >
              Продолжить создание (это другой клиент)
            </button>
          </div>
        ) : null}

        <div data-modal-form-actions>
          <button
            type="button"
            data-modal-btn="secondary"
            onClick={handleClose}
            disabled={submitting}
          >
            Отмена
          </button>
          <button
            data-admin-mutation
            type="submit"
            data-modal-btn="primary"
            disabled={submitting || !canCreate}
          >
            {submitting ? 'Сохранение…' : 'Создать'}
          </button>
        </div>
      </form>
    </Modal>
  );
}
