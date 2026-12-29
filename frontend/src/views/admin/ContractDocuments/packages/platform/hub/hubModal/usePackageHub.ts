'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAuth } from '@/features/auth';
import {
  type ContractActKind,
  type ContractActReplacementGrants,
  type ContractDocumentPackageKind,
  type ContractDocumentPackagePayment,
  type ContractDocumentPackageStatus,
  type ContractDocumentPackageVersionListItem,
  type ContractTemplatePreset,
  getContractDocumentExecutorProfiles,
  getContractDocumentPackage,
  getContractDocumentPackageEffectiveSettings,
  getContractDocumentPackagePayments,
  getContractDocumentPackageVersions,
  getContractDocumentTemplatePresets,
  reSignContractDocumentPackage,
  revertContractDocumentPackageAddendumSigning,
  updateContractDocumentPackage,
  uploadRepairPackageContractCloseActPhoto,
  uploadRepairPackageWorkStartActPhoto,
} from '@/shared/api/admin-contract-document-packages';
import { publicUploadUrl } from '@/shared/lib/public-upload-url';

import {
  isContractDateTodayDdMmYyyy,
  todayContractDateDdMmYyyy,
} from '../../../../core/contractDateFormat';
import { isFurnitureLikePackageKind } from '../../../config';
import { isProductDirectionPackageKind } from '../../../config/productDirectionPackageKind';
import type { FurnitureActiveDocLeg } from '../../../directions/furniture/furnitureLegs';
import { ensureCeilingsContractTemplatePresets } from '../../../families/product-like/ceilings/ensureCeilingsContractTemplatePresets';
import { furnitureDocumentTemplateHtml } from '../../../templates/furniture';
import { packageExecutorProfilesKind, packageTemplatePresetsKind } from '../../catalogKinds';
import {
  type BuildPersistedFormDataOptions,
  type PackageDocumentTemplateTabId,
  buildPersistedFormData,
  mergeFormDataFromStorage,
} from '../../form/formDataTemplateStorage';
import { getPackageContractNumberDisplayForForm } from '../../form/packageContractDisplay';
import { formWithExecutorProfileSync } from '../../form/packageEditorProfileFields';
import {
  PACKAGE_PAYMENT_PROOF_PHOTOS_MAX,
  type PackageFormData,
  clampPackageAddendumSlotCount,
  mergePackageFormData,
} from '../../form/packageForm';
import { resolvePackageTemplateHtml } from '../../form/resolvePackageTemplateHtml';
import { createPackageJournalScheduler } from '../../packageJournalSchedule';
import {
  type PackageCashOrderConductDraft,
  buildPackageCashOrderPrintHtml,
  printPackageCashOrder,
} from '../../payments/packageCashOrderPrint';
import { computePackagePayableBreakdown } from '../../payments/packagePaymentTotals';
import { resolveUniqueCrmCustomerByPhones } from '../../questionnaires/crmCustomerPhoneMatch';
import { parseLinkedCrmCustomerIdFromFormData } from '../../questionnaires/crmManagerQuestionnaire1';
import { useWorkStartMinPayPct } from '../../settings/workStartMinPayPctStore';
import { PACKAGE_CASH_ORDER_TEMPLATE_TAB } from '../../tabs/packageActPrintTabs';
import {
  PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT,
  computePackageContractPipelineModel,
  inferWindowsPrepayment70StartDate,
  packageHasAttachedEstimate,
} from '../pipeline/packagePipeline';
import {
  packageActDateInputValue,
  packageActReplacementGrants,
  packageAttachedActPhotos,
} from './actReplacement';
import { revertContractConclusionForm } from './contractConclusionRevert';
import {
  canReSignContract as computeCanReSignContract,
  contractReSignConfirmMessage,
} from './contractReSign';
import { collectContractSignRequirements } from './contractSignRequirements';
import { CONTRACT_SIGNED_REVERT_WINDOW_MS } from './packageHubConstants';
import { formatContractConcludedDateForHeader, isWithinMsSinceIso } from './packageHubUtils';
import { usePackageHubActReplacement } from './usePackageHubActReplacement';

export type UsePackageHubOptions = {
  packageId: string;
  isOpen: boolean;
  onUpdated?: () => void;
  /** Актуальная форма из страницы редактора (если пакет открыт в редакторе). */
  getLiveForm?: () => PackageFormData;
  getLivePersistOptions?: () => BuildPersistedFormDataOptions;
};

export function usePackageHub({
  packageId,
  isOpen,
  onUpdated,
  getLiveForm,
  getLivePersistOptions,
}: UsePackageHubOptions) {
  const { user } = useAuth();
  const isSuperAdmin = user?.role === 'SUPER_ADMIN';
  // Порог оплаты «В работе» по ремонту — глобальная настройка супер-админа: запасное значение,
  // пока не загрузились настройки самого договора.
  const globalWorkStartMinPayPct = useWorkStartMinPayPct();
  // Порог этого договора: подписанный — на момент подписания (смена настройки не меняет
  // статус заключённых договоров), черновик — действующий сейчас.
  const [packageWorkStartMinPayPct, setPackageWorkStartMinPayPct] = useState<number | null>(null);
  const workStartMinPayPct = packageWorkStartMinPayPct ?? globalWorkStartMinPayPct;
  const [loading, setLoading] = useState(false);
  const [contentReady, setContentReady] = useState(false);
  const hubContentReadyRef = useRef(false);
  const [error, setError] = useState<string | null>(null);
  const [form, setForm] = useState<PackageFormData>(() => mergePackageFormData({}));
  const [packageKind, setPackageKind] = useState<ContractDocumentPackageKind>('REPAIR');
  const [packageFlowStatus, setPackageFlowStatus] =
    useState<ContractDocumentPackageStatus>('IN_PROGRESS');
  const [paymentRows, setPaymentRows] = useState<ContractDocumentPackagePayment[]>([]);
  const [savingPackageStatus, setSavingPackageStatus] = useState(false);
  // Тик перерисовки во время 5-секундного окна отмены подписания —
  // подключён к зависимостям pipeline, чтобы отсчёт секунд шёл «живьём».
  const [undoUiTick, setUndoUiTick] = useState(0);

  const formRef = useRef(form);
  formRef.current = form;
  const packageFlowStatusRef = useRef(packageFlowStatus);
  packageFlowStatusRef.current = packageFlowStatus;
  const templateOverridesRef = useRef<Partial<Record<PackageDocumentTemplateTabId, string>>>({});
  const selectedTemplateIdsRef = useRef<Partial<Record<PackageDocumentTemplateTabId, string>>>({});
  const draftTitleRef = useRef<string | null>(null);
  const linkedCrmCustomerIdRef = useRef<string | null>(null);
  const getLiveFormRef = useRef(getLiveForm);
  const getLivePersistOptionsRef = useRef(getLivePersistOptions);
  getLiveFormRef.current = getLiveForm;
  getLivePersistOptionsRef.current = getLivePersistOptions;
  const packageJournalSchedulerRef = useRef<ReturnType<
    typeof createPackageJournalScheduler
  > | null>(null);

  useEffect(() => {
    hubContentReadyRef.current = false;
    setContentReady(false);
  }, [packageId]);

  const hubFormBase = useCallback((): PackageFormData => {
    return getLiveFormRef.current?.() ?? formRef.current;
  }, []);

  const buildHubPersistedFormData = useCallback(
    (nextForm: PackageFormData, opts?: { linkedCrmCustomerId?: string | null }) => {
      const liveOptions =
        getLivePersistOptionsRef.current?.() ??
        (linkedCrmCustomerIdRef.current
          ? { linkedCrmCustomerId: linkedCrmCustomerIdRef.current }
          : {});
      const persistOptions = {
        ...liveOptions,
        ...(opts?.linkedCrmCustomerId?.trim()
          ? { linkedCrmCustomerId: opts.linkedCrmCustomerId.trim() }
          : null),
      };
      return buildPersistedFormData(
        nextForm,
        templateOverridesRef.current,
        selectedTemplateIdsRef.current,
        persistOptions
      );
    },
    []
  );

  const [workStartModalOpen, setWorkStartModalOpen] = useState(false);
  const [workStartModalDate, setWorkStartModalDate] = useState('');
  const [workStartModalFile, setWorkStartModalFile] = useState<File | null>(null);
  const [workStartModalBusy, setWorkStartModalBusy] = useState(false);
  const [workStartModalError, setWorkStartModalError] = useState<string | null>(null);

  const [contractCloseModalOpen, setContractCloseModalOpen] = useState(false);
  const [contractCloseModalDate, setContractCloseModalDate] = useState('');
  const [contractCloseModalFile, setContractCloseModalFile] = useState<File | null>(null);
  const [contractCloseModalBusy, setContractCloseModalBusy] = useState(false);
  const [contractCloseModalError, setContractCloseModalError] = useState<string | null>(null);

  const [actPhotosModalOpen, setActPhotosModalOpen] = useState(false);
  /** Открытые супер-админом разрешения на замену актов — с сервера, при каждой загрузке хаба. */
  const [actReplacementGrants, setActReplacementGrants] = useState<ContractActReplacementGrants>(
    {}
  );
  const [paymentProofsModalOpen, setPaymentProofsModalOpen] = useState(false);
  const [refusalModalOpen, setRefusalModalOpen] = useState(false);
  const [refusalReasonDraft, setRefusalReasonDraft] = useState('');
  const [refusalModalBusy, setRefusalModalBusy] = useState(false);
  const [refusalModalError, setRefusalModalError] = useState<string | null>(null);
  const [revertRefusalConfirmOpen, setRevertRefusalConfirmOpen] = useState(false);
  /** Супер-админ: номер Д/с, для которого открыто подтверждение отмены подписания. */
  const [revertAddendumPendingOrdinal, setRevertAddendumPendingOrdinal] = useState<number | null>(
    null
  );
  const [revertAddendumBusy, setRevertAddendumBusy] = useState(false);
  /** Договор ранее был подписан (в журнале версий есть состояние «Подписан») — после отмены его можно подписать повторно. */
  const [hasConcludedVersion, setHasConcludedVersion] = useState(false);
  /** Супер-админ: открыто подтверждение повторного подписания. */
  const [reSignConfirmOpen, setReSignConfirmOpen] = useState(false);
  const [reSignBusy, setReSignBusy] = useState(false);
  const [contractTemplatePresets, setContractTemplatePresets] = useState<ContractTemplatePreset[]>(
    []
  );

  const persistForm = useCallback(
    async (
      nextForm: PackageFormData,
      opts?: {
        status?: ContractDocumentPackageStatus;
        recordVersion?: boolean;
        /** Карточка CRM, выведенная по телефону заказчика (например, при подписании). */
        linkedCrmCustomerId?: string | null;
      }
    ) => {
      const formData = buildHubPersistedFormData(nextForm, opts);
      const recordVersion = opts?.recordVersion === true;
      await updateContractDocumentPackage(packageId, {
        status: opts?.status,
        formData,
        recordVersion,
      });
      if (recordVersion) {
        packageJournalSchedulerRef.current?.acknowledgeImmediateVersion();
      } else {
        packageJournalSchedulerRef.current?.schedule();
      }
      setForm(nextForm);
      formRef.current = nextForm;
    },
    [packageId, buildHubPersistedFormData]
  );

  useEffect(() => {
    if (!isOpen || !packageId) return;
    packageJournalSchedulerRef.current = createPackageJournalScheduler({
      packageId,
      getPayload: () => ({
        title: draftTitleRef.current,
        formData: buildHubPersistedFormData(formRef.current),
        status: packageFlowStatusRef.current,
      }),
    });
    return () => {
      packageJournalSchedulerRef.current?.dispose();
      packageJournalSchedulerRef.current = null;
    };
  }, [isOpen, packageId, buildHubPersistedFormData]);

  /**
   * Следующая загрузка хаба возьмёт форму с сервера, а не живую форму редактора:
   * после серверной замены акта редактор ещё перечитывает пакет и живая форма устарела.
   */
  const preferServerFormOnceRef = useRef(false);

  const loadHub = useCallback(async () => {
    const background = hubContentReadyRef.current;
    if (!background) setLoading(true);
    setError(null);
    try {
      const row = await getContractDocumentPackage(packageId);
      setActReplacementGrants(packageActReplacementGrants(row.actReplacementGrants));
      const presetsKind = packageTemplatePresetsKind(row.kind);
      const [paymentsRes, presetsRes, executorProfilesRes, effectiveSettingsRes, versionsRes] =
        await Promise.all([
          getContractDocumentPackagePayments(packageId).catch(
            () => [] as ContractDocumentPackagePayment[]
          ),
          getContractDocumentTemplatePresets(presetsKind).catch(() => ({
            items: [] as ContractTemplatePreset[],
            updatedAt: null,
          })),
          // Реквизиты исполнителя для печати из хаба: дефолтный вариант из справочника.
          getContractDocumentExecutorProfiles(packageExecutorProfilesKind(row.kind)).catch(() => ({
            items: [],
          })),
          getContractDocumentPackageEffectiveSettings(packageId).catch(() => null),
          // Было ли подписание до отмены — от этого зависит кнопка повторного подписания.
          getContractDocumentPackageVersions(packageId).catch(
            () => [] as ContractDocumentPackageVersionListItem[]
          ),
        ]);
      setPackageWorkStartMinPayPct(effectiveSettingsRes?.repairWorkStartMinPayPercent ?? null);
      setHasConcludedVersion(
        (versionsRes ?? []).some((version) => version.status === 'CONTRACT_CONCLUDED')
      );
      let templateItems = presetsRes.items ?? [];
      if (row.kind === 'CEILINGS') {
        const ensured = await ensureCeilingsContractTemplatePresets(templateItems);
        templateItems = ensured.items;
      }
      setContractTemplatePresets(templateItems);
      if (
        row.kind !== 'REPAIR' &&
        !isProductDirectionPackageKind(row.kind) &&
        !isFurnitureLikePackageKind(row.kind)
      ) {
        setError('Этот пакет относится к другому направлению.');
        setPaymentRows([]);
        setPackageKind('REPAIR');
        return;
      }
      setPackageKind(row.kind);
      setPaymentRows(paymentsRes ?? []);
      setPackageFlowStatus(
        row.status === 'CONTRACT_CONCLUDED'
          ? 'CONTRACT_CONCLUDED'
          : row.status === 'REFUSED'
            ? 'REFUSED'
            : 'IN_PROGRESS'
      );
      const {
        form: mergedForm,
        templateOverrides,
        templatePresetIds,
      } = mergeFormDataFromStorage(row.formData);
      templateOverridesRef.current = templateOverrides;
      selectedTemplateIdsRef.current = templatePresetIds;
      linkedCrmCustomerIdRef.current = parseLinkedCrmCustomerIdFromFormData(row.formData);
      const preferServerForm = preferServerFormOnceRef.current;
      preferServerFormOnceRef.current = false;
      const live = preferServerForm ? undefined : getLiveFormRef.current?.();
      const formToShow = formWithExecutorProfileSync(
        live ?? mergedForm,
        executorProfilesRes.items ?? [],
        row.status
      );
      setForm(formToShow);
      formRef.current = formToShow;
      draftTitleRef.current = row.title?.trim() || null;
      const flowStatus: ContractDocumentPackageStatus =
        row.status === 'CONTRACT_CONCLUDED'
          ? 'CONTRACT_CONCLUDED'
          : row.status === 'REFUSED'
            ? 'REFUSED'
            : 'IN_PROGRESS';
      if (isProductDirectionPackageKind(row.kind) && flowStatus === 'CONTRACT_CONCLUDED') {
        const { grandTotalRub } = computePackagePayableBreakdown(mergedForm, row.kind);
        const inferred = inferWindowsPrepayment70StartDate(paymentsRes ?? [], grandTotalRub);
        const baseForPipeline = preferServerForm
          ? mergedForm
          : (getLiveFormRef.current?.() ?? mergedForm);
        if (inferred && baseForPipeline.repairWorkStartActSignedAt?.trim() !== inferred) {
          const nextForm: PackageFormData = {
            ...baseForPipeline,
            repairWorkStartActSignedAt: inferred,
            repairWorkStartActPhotoUrl: '',
          };
          await persistForm(nextForm);
          setForm(nextForm);
          formRef.current = nextForm;
        }
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось загрузить пакет');
    } finally {
      setLoading(false);
      hubContentReadyRef.current = true;
      setContentReady(true);
    }
  }, [packageId, persistForm]);

  useEffect(() => {
    if (!isOpen || !packageId) return;
    void loadHub();
  }, [isOpen, packageId, loadHub]);

  /** Перезагрузка после серверной замены акта: хаб показывает то, что записано на сервере. */
  const reloadHubFromServer = useCallback(async () => {
    preferServerFormOnceRef.current = true;
    await loadHub();
  }, [loadHub]);

  const actDateInput = useCallback(
    (act: ContractActKind): string =>
      packageActDateInputValue(
        act === 'workStart'
          ? formRef.current.repairWorkStartActSignedAt
          : formRef.current.repairContractCloseActSignedAt
      ),
    []
  );

  const actReplacement = usePackageHubActReplacement({
    packageId,
    packageKind,
    isOpen,
    setGrants: setActReplacementGrants,
    actDateInput,
    reloadFromServer: reloadHubFromServer,
    onUpdated,
    onError: setError,
  });

  const notifyUpdated = useCallback(() => {
    onUpdated?.();
  }, [onUpdated]);

  const syncWindowsWorkPeriodStartFromPayments = useCallback(
    async (
      payments: ContractDocumentPackagePayment[],
      baseForm: PackageFormData
    ): Promise<void> => {
      if (
        !isProductDirectionPackageKind(packageKind) ||
        packageFlowStatusRef.current !== 'CONTRACT_CONCLUDED'
      ) {
        return;
      }
      const { grandTotalRub } = computePackagePayableBreakdown(baseForm, packageKind);
      const inferred = inferWindowsPrepayment70StartDate(payments, grandTotalRub);
      if (!inferred || baseForm.repairWorkStartActSignedAt?.trim() === inferred) {
        return;
      }
      const nextForm: PackageFormData = {
        ...hubFormBase(),
        repairWorkStartActSignedAt: inferred,
        repairWorkStartActPhotoUrl: '',
      };
      try {
        await persistForm(nextForm);
        setForm(nextForm);
        formRef.current = nextForm;
        notifyUpdated();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось сохранить дату начала срока');
      }
    },
    [packageKind, persistForm, notifyUpdated, hubFormBase]
  );

  const refreshJournalPaidRub = useCallback(async () => {
    try {
      const paymentsRes = await getContractDocumentPackagePayments(packageId);
      const rows = paymentsRes ?? [];
      setPaymentRows(rows);
      await syncWindowsWorkPeriodStartFromPayments(rows, formRef.current);
    } catch {
      /* не блокируем UI */
    }
  }, [packageId, syncWindowsWorkPeriodStartFromPayments]);

  const appendPaymentProofPhoto = useCallback(
    async (imageUrl: string) => {
      const base = hubFormBase();
      const next: PackageFormData = {
        ...base,
        paymentProofPhotoUrls: [...base.paymentProofPhotoUrls, imageUrl].slice(
          0,
          PACKAGE_PAYMENT_PROOF_PHOTOS_MAX
        ),
      };
      setForm(next);
      formRef.current = next;
      try {
        await persistForm(next);
        notifyUpdated();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось сохранить фото-подтверждение');
      }
    },
    [persistForm, notifyUpdated, hubFormBase]
  );

  const removePaymentProofPhoto = useCallback(
    async (index: number) => {
      const base = hubFormBase();
      const next: PackageFormData = {
        ...base,
        paymentProofPhotoUrls: base.paymentProofPhotoUrls.filter((_, i) => i !== index),
      };
      setForm(next);
      formRef.current = next;
      try {
        await persistForm(next);
        notifyUpdated();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось удалить фото-подтверждение');
      }
    },
    [persistForm, notifyUpdated, hubFormBase]
  );

  const updateContract = useCallback(
    <K extends keyof PackageFormData['contract']>(key: K, value: string) => {
      if (packageFlowStatusRef.current === 'REFUSED') return;
      const base = hubFormBase();
      const next = {
        ...base,
        contract: { ...base.contract, [key]: value },
      };
      setForm(next);
      formRef.current = next;
      void (async () => {
        try {
          await persistForm(next);
          notifyUpdated();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Не удалось сохранить');
        }
      })();
    },
    [persistForm, notifyUpdated, hubFormBase]
  );

  const updateContractFields = useCallback(
    (patch: Partial<PackageFormData['contract']>) => {
      if (packageFlowStatusRef.current === 'REFUSED') return;
      if (Object.keys(patch).length === 0) return;
      const base = hubFormBase();
      const next = {
        ...base,
        contract: { ...base.contract, ...patch },
      };
      setForm(next);
      formRef.current = next;
      void (async () => {
        try {
          await persistForm(next);
          notifyUpdated();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Не удалось сохранить');
        }
      })();
    },
    [persistForm, notifyUpdated, hubFormBase]
  );

  const resolveCashOrderTemplateHtml = useCallback(
    (furnitureLeg: FurnitureActiveDocLeg = 'manufacture'): string => {
      if (isFurnitureLikePackageKind(packageKind)) {
        const furnitureHtml = furnitureDocumentTemplateHtml('cashOrder', furnitureLeg);
        if (furnitureHtml?.trim()) return furnitureHtml;
      }
      return resolvePackageTemplateHtml(
        PACKAGE_CASH_ORDER_TEMPLATE_TAB,
        contractTemplatePresets,
        selectedTemplateIdsRef.current,
        templateOverridesRef.current,
        packageKind
      );
    },
    [contractTemplatePresets, packageKind]
  );

  const buildCashOrderPrintHtml = useCallback(
    (conduct?: PackageCashOrderConductDraft | null): string => {
      return buildPackageCashOrderPrintHtml(
        formRef.current,
        resolveCashOrderTemplateHtml(conduct?.furnitureLeg ?? 'manufacture'),
        conduct,
        packageKind
      );
    },
    [resolveCashOrderTemplateHtml, packageKind]
  );

  const printCashOrder = useCallback(
    (conduct?: PackageCashOrderConductDraft | null) => {
      const html = buildCashOrderPrintHtml(conduct);
      if (!html.trim()) {
        setError('Нет данных для печати ПКО.');
        return;
      }
      printPackageCashOrder(html);
    },
    [buildCashOrderPrintHtml]
  );

  const pipeline = useMemo(
    () =>
      computePackageContractPipelineModel({
        packageKind,
        packageFlowStatus,
        form,
        payments: paymentRows,
        workStartMinPayPct,
        nowMs: Date.now(),
      }),
    // undoUiTick — чтобы отсчёт 5 секунд на отмену подписания обновлялся каждую секунду.
    // eslint-disable-next-line react-hooks/exhaustive-deps -- значение тика не читается напрямую: оно принуждает пересчитать nowMs.
    [packageKind, packageFlowStatus, form, paymentRows, workStartMinPayPct, undoUiTick]
  );

  const attachedActPhotos = useMemo(
    () =>
      packageAttachedActPhotos(
        {
          packageKind,
          repairWorkStartActSignedAt: form.repairWorkStartActSignedAt,
          repairWorkStartActPhotoUrl: form.repairWorkStartActPhotoUrl,
          repairContractCloseActSignedAt: form.repairContractCloseActSignedAt,
          repairContractCloseActPhotoUrl: form.repairContractCloseActPhotoUrl,
        },
        publicUploadUrl
      ),
    [
      packageKind,
      form.repairWorkStartActSignedAt,
      form.repairWorkStartActPhotoUrl,
      form.repairContractCloseActSignedAt,
      form.repairContractCloseActPhotoUrl,
    ]
  );

  useEffect(() => {
    const now = Date.now();
    let latestActiveEnd = 0;
    if (packageFlowStatus === 'CONTRACT_CONCLUDED') {
      const iso = form.contractConcludedAt?.trim();
      if (iso) {
        const ts = Date.parse(iso);
        if (Number.isFinite(ts)) {
          const d = ts + CONTRACT_SIGNED_REVERT_WINDOW_MS;
          if (d > now) latestActiveEnd = Math.max(latestActiveEnd, d);
        }
      }
    }
    const count = clampPackageAddendumSlotCount(form.addendumSlotCount);
    for (let i = 0; i < count; i++) {
      const slot = form.addendumSlots[i];
      if (slot?.status !== 'SIGNED') continue;
      const iso = slot.signedAt?.trim();
      if (!iso) continue;
      const ts = Date.parse(iso);
      if (!Number.isFinite(ts)) continue;
      const d = ts + CONTRACT_SIGNED_REVERT_WINDOW_MS;
      if (d > now) latestActiveEnd = Math.max(latestActiveEnd, d);
    }
    if (latestActiveEnd === 0) return;
    const id = window.setInterval(() => {
      setUndoUiTick((v) => v + 1);
      if (Date.now() >= latestActiveEnd) window.clearInterval(id);
    }, 100);
    return () => window.clearInterval(id);
  }, [packageFlowStatus, form.contractConcludedAt, form.addendumSlotCount, form.addendumSlots]);

  const contractNumberLabel = getPackageContractNumberDisplayForForm(form);

  const handleMarkContractConcluded = async () => {
    /** Договор «Ремонт» нельзя отметить подписанным без прикреплённой сметы (расчёта). */
    if (packageKind === 'REPAIR' && !packageHasAttachedEstimate(formRef.current)) {
      setError('Сначала прикрепите смету (расчёт) — вкладка «Смета»');
      return;
    }
    /**
     * До подписания на «Данных» должны быть заполнены блок «Заказчик» (из него идут
     * плейсхолдеры шаблонов), карточки исполнителя и менеджера, номер, дата заключения
     * и адрес объекта: после подписания вкладка блокируется.
     */
    const signForm = hubFormBase();
    const signRequirements = collectContractSignRequirements({
      packageKind,
      customer: signForm.customer,
      contractNumber: signForm.contract.number,
      contractDate: signForm.contract.date,
      objectAddress: signForm.object.objectAddress,
      executorProfileTitle: signForm.executor.selectedProfileTitle,
      signatoryProfileTitle: signForm.executor.selectedSignatoryProfileTitle,
    });
    if (signRequirements.length > 0) {
      setError(
        `Договор нельзя подписать, пока на вкладке «Данные» не заполнено: ${signRequirements.join('; ')}`
      );
      return;
    }
    /**
     * Подписание — только текущей датой: дата заключения договора на вкладке
     * «Данные» должна быть сегодняшней (задним числом подписывать нельзя).
     */
    if (!isContractDateTodayDdMmYyyy(signForm.contract.date)) {
      setError(
        `Договор нельзя подписать задней датой: укажите сегодняшнюю дату заключения (${todayContractDateDdMmYyyy()}) в поле «Дата закл.» на вкладке «Данные»`
      );
      return;
    }
    /**
     * Заказчик заполнен, но карточка CRM не выбрана через «Поиск заказчика в базе»
     * (данные пришли из анкеты). После подписания «Данные» блокируются, а расчёты
     * для д/с отбираются по карточке CRM — выводим её по точному совпадению телефона.
     */
    let linkedCrmCustomerId =
      getLivePersistOptionsRef.current?.().linkedCrmCustomerId ?? linkedCrmCustomerIdRef.current;
    if (!linkedCrmCustomerId?.trim()) {
      const customerPhones = [
        ...(signForm.customer.phones ?? []).map((x) => x.trim()),
        signForm.customer.phone?.trim() ?? '',
      ].filter(Boolean);
      const resolvedCrmCustomerId = await resolveUniqueCrmCustomerByPhones(customerPhones);
      if (resolvedCrmCustomerId) {
        linkedCrmCustomerId = resolvedCrmCustomerId;
        linkedCrmCustomerIdRef.current = resolvedCrmCustomerId;
      }
    }
    setSavingPackageStatus(true);
    setError(null);
    try {
      const nowIso = new Date().toISOString();
      const nextForm = { ...hubFormBase(), contractConcludedAt: nowIso, contractPaidAt: '' };
      await persistForm(nextForm, {
        status: 'CONTRACT_CONCLUDED',
        recordVersion: true,
        linkedCrmCustomerId,
      });
      setPackageFlowStatus('CONTRACT_CONCLUDED');
      notifyUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось обновить статус пакета');
    } finally {
      setSavingPackageStatus(false);
    }
  };

  const confirmRevertContractConcluded = async () => {
    const canRevert =
      packageFlowStatusRef.current === 'CONTRACT_CONCLUDED' &&
      isWithinMsSinceIso(formRef.current.contractConcludedAt, CONTRACT_SIGNED_REVERT_WINDOW_MS);
    if (!canRevert) {
      setError('Снять статус «Договор подписан» можно только в течение 5 секунд после установки.');
      return;
    }
    setSavingPackageStatus(true);
    setError(null);
    try {
      /** Вместе с договором сбрасываются и подписания всех д/с. */
      const nextForm = revertContractConclusionForm(hubFormBase());
      await persistForm(nextForm, { status: 'IN_PROGRESS', recordVersion: true });
      setPackageFlowStatus('IN_PROGRESS');
      notifyUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось снять отметку');
    } finally {
      setSavingPackageStatus(false);
    }
  };

  const handleConfirmContractRefusal = async () => {
    const reason = refusalReasonDraft.trim();
    if (!reason) {
      setRefusalModalError('Укажите причину отказа.');
      return;
    }
    setRefusalModalBusy(true);
    setRefusalModalError(null);
    setError(null);
    try {
      const nowIso = new Date().toISOString();
      const nextForm: PackageFormData = {
        ...hubFormBase(),
        contractRefusalReason: reason,
        contractRefusedAt: nowIso,
      };
      await persistForm(nextForm, { status: 'REFUSED', recordVersion: true });
      setPackageFlowStatus('REFUSED');
      setRefusalModalOpen(false);
      setRefusalReasonDraft('');
      notifyUpdated();
    } catch (e) {
      setRefusalModalError(e instanceof Error ? e.message : 'Не удалось сохранить отказ');
    } finally {
      setRefusalModalBusy(false);
    }
  };

  const handleRevertRefusal = async () => {
    setSavingPackageStatus(true);
    setError(null);
    try {
      const nextForm: PackageFormData = {
        ...hubFormBase(),
        contractRefusalReason: '',
        contractRefusedAt: '',
      };
      await persistForm(nextForm, { status: 'IN_PROGRESS', recordVersion: true });
      setPackageFlowStatus('IN_PROGRESS');
      setRevertRefusalConfirmOpen(false);
      notifyUpdated();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось снять статус «Отказ»');
    } finally {
      setSavingPackageStatus(false);
    }
  };

  const handleConfirmWorkStart = async () => {
    const dateRaw = workStartModalDate.trim();
    if (!dateRaw) {
      setWorkStartModalError(
        isProductDirectionPackageKind(packageKind)
          ? 'Укажите дату получения предоплаты (начало отсчёта срока).'
          : 'Укажите дату начала работ по акту.'
      );
      return;
    }
    if (packageKind === 'REPAIR' && !workStartModalFile) {
      setWorkStartModalError('Прикрепите фотографию акта начала работ.');
      return;
    }
    const payCheck = computePackageContractPipelineModel({
      packageKind,
      packageFlowStatus: packageFlowStatusRef.current,
      form: formRef.current,
      payments: paymentRows,
      workStartMinPayPct,
    });
    if (!payCheck.workStartPaymentReady) {
      setWorkStartModalError(
        isProductDirectionPackageKind(packageKind)
          ? `Для этапа «В работе» нужна предоплата не менее ${PACKAGE_WORK_START_MIN_CONTRACT_PAY_PCT}% от суммы договора (сейчас ${payCheck.grandPaidPct ?? payCheck.contractPaidPct ?? 0}%).`
          : `Для этапа «В работе» нужна оплата по договору не менее ${payCheck.workStartMinPayPct}% (сейчас ${payCheck.contractPaidPct ?? 0}%).`
      );
      return;
    }
    setWorkStartModalBusy(true);
    setWorkStartModalError(null);
    try {
      let imageUrl = '';
      if (packageKind === 'REPAIR' && workStartModalFile) {
        const uploaded = await uploadRepairPackageWorkStartActPhoto(packageId, workStartModalFile);
        imageUrl = uploaded.imageUrl;
      }
      const nextForm: PackageFormData = {
        ...hubFormBase(),
        repairWorkStartActSignedAt: dateRaw,
        repairWorkStartActPhotoUrl: imageUrl,
      };
      await persistForm(nextForm, { recordVersion: true });
      setWorkStartModalOpen(false);
      setWorkStartModalDate('');
      setWorkStartModalFile(null);
      notifyUpdated();
    } catch (e) {
      setWorkStartModalError(e instanceof Error ? e.message : 'Не удалось сохранить');
    } finally {
      setWorkStartModalBusy(false);
    }
  };

  const handleConfirmContractClose = async () => {
    const dateRaw = contractCloseModalDate.trim();
    if (!dateRaw) {
      setContractCloseModalError('Укажите дату подписания акта сдачи-приёмки.');
      return;
    }
    if (!contractCloseModalFile) {
      setContractCloseModalError('Прикрепите фотографию акта сдачи-приёмки.');
      return;
    }
    const payCheck = computePackageContractPipelineModel({
      packageKind,
      packageFlowStatus: packageFlowStatusRef.current,
      form: formRef.current,
      payments: paymentRows,
    });
    if (!payCheck.allPaymentsComplete) {
      setContractCloseModalError(
        isProductDirectionPackageKind(packageKind)
          ? payCheck.hasAddendumsInPackage
            ? 'Для закрытия нужна 100% оплата по договору (спецификация + счёт-заказ) и по всем Д/с с расчётами.'
            : 'Для закрытия договора нужна 100% оплата (изделия по спецификации и работы по счёту-заказу).'
          : 'Для закрытия договора нужна 100% оплата по договору и по всем доп. соглашениям с расчётами.'
      );
      return;
    }
    setContractCloseModalBusy(true);
    setContractCloseModalError(null);
    try {
      const { imageUrl } = await uploadRepairPackageContractCloseActPhoto(
        packageId,
        contractCloseModalFile
      );
      const nextForm: PackageFormData = {
        ...hubFormBase(),
        repairContractCloseActSignedAt: dateRaw,
        repairContractCloseActPhotoUrl: imageUrl,
      };
      const formData: Record<string, unknown> = {
        ...buildHubPersistedFormData(nextForm),
        repairContractClosed: true,
      };
      await updateContractDocumentPackage(packageId, { formData, recordVersion: true });
      packageJournalSchedulerRef.current?.acknowledgeImmediateVersion();
      setForm(nextForm);
      formRef.current = nextForm;
      setContractCloseModalOpen(false);
      setContractCloseModalDate('');
      setContractCloseModalFile(null);
      notifyUpdated();
    } catch (e) {
      setContractCloseModalError(e instanceof Error ? e.message : 'Не удалось сохранить');
    } finally {
      setContractCloseModalBusy(false);
    }
  };

  const markAddendumSlotSigned = useCallback(
    async (slotIndex0: number) => {
      const p = hubFormBase();
      const slots = [...p.addendumSlots] as PackageFormData['addendumSlots'];
      const cur = slots[slotIndex0];
      if (!cur || cur.status !== 'OPEN') return;
      /**
       * Подписание — только текущей датой: дата документа Д/с на вкладке
       * «Д/с №…» должна быть сегодняшней (задним числом подписывать нельзя).
       */
      if (!isContractDateTodayDdMmYyyy(p.addendumDocumentDates[slotIndex0] ?? '')) {
        setError(
          `Д/с №${slotIndex0 + 1} нельзя подписать задней датой: укажите сегодняшнюю дату документа (${todayContractDateDdMmYyyy()}) на вкладке «Д/с №${slotIndex0 + 1}»`
        );
        return;
      }
      // Отметка оплаты не затирается: отмена оплаты — отдельное действие.
      slots[slotIndex0] = {
        ...cur,
        status: 'SIGNED',
        signedAt: new Date().toISOString(),
      };
      const nextForm = { ...p, addendumSlots: slots };
      setSavingPackageStatus(true);
      setError(null);
      try {
        await persistForm(nextForm, { recordVersion: true });
        notifyUpdated();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось отметить Д/с подписанным');
      } finally {
        setSavingPackageStatus(false);
      }
    },
    [persistForm, notifyUpdated, hubFormBase]
  );

  const unmarkAddendumSlotSigned = useCallback(
    async (slotIndex0: number) => {
      const p = hubFormBase();
      const slots = [...p.addendumSlots] as PackageFormData['addendumSlots'];
      const cur = slots[slotIndex0];
      if (!cur || cur.status !== 'SIGNED') return;
      if (!isWithinMsSinceIso(cur.signedAt, CONTRACT_SIGNED_REVERT_WINDOW_MS)) return;
      // Отметка оплаты не затирается: отмена оплаты — отдельное действие.
      slots[slotIndex0] = { ...cur, status: 'OPEN', signedAt: '' };
      const nextForm = { ...p, addendumSlots: slots };
      setSavingPackageStatus(true);
      setError(null);
      try {
        await persistForm(nextForm, { recordVersion: true });
        notifyUpdated();
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Не удалось отменить подписание Д/с');
      } finally {
        setSavingPackageStatus(false);
      }
    },
    [persistForm, notifyUpdated, hubFormBase]
  );

  /** Супер-админ: запрос отмены подписания Д/с вне 5-секундного окна хаба. */
  const requestAddendumSigningRevert = useCallback(
    (slotIndex0: number) => {
      if (!isSuperAdmin) return;
      const slot = formRef.current.addendumSlots[slotIndex0];
      if (!slot || (slot.status !== 'SIGNED' && slot.status !== 'PAID')) return;
      setRevertAddendumPendingOrdinal(slotIndex0 + 1);
    },
    [isSuperAdmin]
  );

  /**
   * Супер-админ: FormData сбрасывает сервер (отдельный эндпоинт супер-админа) —
   * общий PATCH нейтрализуется защитой устаревшей формы.
   */
  const confirmAddendumSigningRevert = useCallback(async () => {
    const ordinal = revertAddendumPendingOrdinal;
    if (ordinal === null || !isSuperAdmin) return;
    setRevertAddendumBusy(true);
    setError(null);
    try {
      await revertContractDocumentPackageAddendumSigning(packageId, ordinal);
      setRevertAddendumPendingOrdinal(null);
      notifyUpdated();
      await loadHub();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось отменить подписание Д/с');
    } finally {
      setRevertAddendumBusy(false);
    }
  }, [isSuperAdmin, packageId, revertAddendumPendingOrdinal, notifyUpdated, loadHub]);

  const revertAddendumConfirmMessage = `Д/с №${revertAddendumPendingOrdinal ?? ''} вернётся в статус «Не подписано»: дата подписания сбросится, ссылка ЭП отзовётся — в том числе подписанная. Отметка оплаты Д/с и записи в журнале оплат не изменятся; подписанный договор останется без изменений.`;

  /**
   * Супер-админ: повторное подписание после отмены — только если договор ранее был подписан
   * (в журнале версий есть состояние «Подписан») и сейчас «В работе».
   */
  const canReSignContract = computeCanReSignContract({
    isSuperAdmin,
    status: packageFlowStatus,
    hasConcludedVersion,
  });

  const requestContractReSign = useCallback(() => {
    if (!canReSignContract) return;
    setReSignConfirmOpen(true);
  }, [canReSignContract]);

  /**
   * Признаки подписания восстанавливает сервер из снимка подписанного состояния. Правки
   * редактора сначала уходят обычным сохранением — повторное подписание работает
   * с хранимой формой.
   */
  const confirmContractReSign = useCallback(async () => {
    if (!canReSignContract) return;
    setReSignBusy(true);
    setError(null);
    try {
      await persistForm(hubFormBase());
      await reSignContractDocumentPackage(packageId);
      setReSignConfirmOpen(false);
      notifyUpdated();
      await reloadHubFromServer();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось подписать договор повторно');
    } finally {
      setReSignBusy(false);
    }
  }, [canReSignContract, packageId, persistForm, hubFormBase, notifyUpdated, reloadHubFromServer]);

  const reSignConfirmMessage = contractReSignConfirmMessage(form.contract.date);

  const headerConcludedDateLabel =
    packageFlowStatus === 'CONTRACT_CONCLUDED'
      ? formatContractConcludedDateForHeader(form.contractConcludedAt)
      : null;

  return {
    loading,
    contentReady,
    error,
    setError,
    form,
    packageKind,
    packageFlowStatus,
    contractNumberLabel,
    headerConcludedDateLabel,
    paymentRows,
    pipeline,
    savingPackageStatus,
    attachedActPhotos,
    isSuperAdmin,
    /** Открытые супер-админом разрешения на замену актов и действия по ним. */
    actReplacementGrants,
    actReplacement,
    revertAddendumPendingOrdinal,
    setRevertAddendumPendingOrdinal,
    revertAddendumBusy,
    revertAddendumConfirmMessage,
    requestAddendumSigningRevert,
    confirmAddendumSigningRevert,
    canReSignContract,
    reSignConfirmOpen,
    setReSignConfirmOpen,
    reSignBusy,
    reSignConfirmMessage,
    requestContractReSign,
    confirmContractReSign,
    workStartModalOpen,
    setWorkStartModalOpen,
    workStartModalDate,
    setWorkStartModalDate,
    workStartModalFile,
    setWorkStartModalFile,
    workStartModalBusy,
    workStartModalError,
    setWorkStartModalError,
    contractCloseModalOpen,
    setContractCloseModalOpen,
    contractCloseModalDate,
    setContractCloseModalDate,
    contractCloseModalFile,
    setContractCloseModalFile,
    contractCloseModalBusy,
    contractCloseModalError,
    setContractCloseModalError,
    actPhotosModalOpen,
    setActPhotosModalOpen,
    paymentProofsModalOpen,
    setPaymentProofsModalOpen,
    appendPaymentProofPhoto,
    removePaymentProofPhoto,
    refusalModalOpen,
    setRefusalModalOpen,
    refusalReasonDraft,
    setRefusalReasonDraft,
    refusalModalBusy,
    refusalModalError,
    setRefusalModalError,
    revertRefusalConfirmOpen,
    setRevertRefusalConfirmOpen,
    refreshJournalPaidRub,
    loadHub,
    updateContract,
    updateContractFields,
    printCashOrder,
    handleMarkContractConcluded,
    confirmRevertContractConcluded,
    handleConfirmContractRefusal,
    handleRevertRefusal,
    handleConfirmWorkStart,
    handleConfirmContractClose,
    markAddendumSlotSigned,
    unmarkAddendumSlotSigned,
  };
}

export type PackageHubState = ReturnType<typeof usePackageHub>;
