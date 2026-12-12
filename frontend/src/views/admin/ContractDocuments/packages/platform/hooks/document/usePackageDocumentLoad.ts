'use client';

import { useCallback } from 'react';

import {
  type ContractDocumentPackageKind,
  type ContractDocumentPackageStatus,
  type ContractDocumentPackageVersionListItem,
  type ContractEstimateGroup,
  type ContractEstimatePreset,
  type ContractSignatoryProfile,
  type ContractTemplatePreset,
  type ExecutorRequisiteProfile,
  getContractDocumentEstimatePresets,
  getContractDocumentExecutorProfiles,
  getContractDocumentPackage,
  getContractDocumentPackageEffectiveSettings,
  getContractDocumentPackages,
  getContractDocumentRepairSettings,
  getContractDocumentSignatoryProfiles,
  getContractDocumentTemplatePresets,
  getContractDocumentWindowsSettings,
  getContractDocumentWorkPeriodSettings,
  updateContractDocumentPackage,
} from '@/shared/api/admin-contract-document-packages';
import type { InstallerMaster } from '@/shared/api/admin-crm';
import { getInstallers } from '@/shared/api/admin-crm';
import { listPackagePaymentInvoices } from '@/shared/api/admin-payment-invoices';
import { listPackageSigningSessions } from '@/shared/api/contract-documents/admin-contract-document-signing';
import { normalizeExecutorRequisiteProfile } from '@/views/admin/ContractDocuments/packages/platform/form/executorBankFields';

import {
  contractDateToDdMmYyyy,
  todayContractDateDdMmYyyy,
} from '../../../../core/contractDateFormat';
import { packageKindsUsingSharedEstimateCatalog } from '../../../config/packageDirectionRegistry';
import { isProductDirectionPackageKind } from '../../../config/productDirectionPackageKind';
import { ensureCeilingsContractTemplatePresets } from '../../../families/product-like/ceilings/ensureCeilingsContractTemplatePresets';
import {
  DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT,
  normalizeWindowsWorkOrderMarkupPercent,
} from '../../../families/product-like/print/productWorkOrder';
import {
  packageContractSettingsKind,
  packageExecutorProfilesKind,
  packageSignatoryProfilesKind,
  packageTemplatePresetsKind,
} from '../../catalogKinds';
import {
  type PackageContractObjectBlockFieldId,
  snapshotPackageContractObjectBlockFields,
} from '../../editor/shared/packageContractObjectBlock';
import {
  PACKAGE_TEMPLATE_TAB_IDS as TEMPLATE_TAB_IDS,
  normalizePackageContractTemplatePreset as normalizeContractTemplatePreset,
  normalizePackageTemplateTabId as normalizeTemplateTabId,
} from '../../editor/template/packageTemplateTabUtils';
import { recomputePackageEstimateSnapshots } from '../../estimates/applyEstimatePresetIds';
import {
  isPackageEstimateFrozen,
  markPackageEstimateFrozen,
  packageEstimateRecomputeChangesNothing,
} from '../../estimates/estimateFreeze';
import { estimatePresetsCatalogKind } from '../../estimates/estimatePresetsCatalogKind';
import {
  DEFAULT_PACKAGE_CONTRACT_WORK_PERIOD_DAYS,
  DEFAULT_PRODUCT_CONTRACT_WORK_PERIOD_DAYS,
  resolvePackageWorkPeriodForForm,
} from '../../form/contractWorkPeriod';
import {
  type PackageDocumentTemplateTabId,
  buildPersistedFormData,
  mergeFormDataFromStorage,
} from '../../form/formDataTemplateStorage';
import {
  type PackageFormData,
  applyOpenAddendumDocumentDateAutofill,
  applyRepairWorkOrderGlobalDefaults,
} from '../../form/packageForm';
import {
  hydrateManagerQuestionnaire1FromLinkedCrmCustomer,
  parseLinkedCrmCustomerIdFromFormData,
} from '../../questionnaires/crmManagerQuestionnaire1';

export type PackageDocumentLoadSetters = {
  setLoading: React.Dispatch<React.SetStateAction<boolean>>;
  setPackageRefreshing: React.Dispatch<React.SetStateAction<boolean>>;
  setError: React.Dispatch<React.SetStateAction<string | null>>;
  setPackageVersions: React.Dispatch<
    React.SetStateAction<ContractDocumentPackageVersionListItem[]>
  >;
  setPackageKind: React.Dispatch<React.SetStateAction<ContractDocumentPackageKind>>;
  setWindowsWorkOrderMarkupPercent: React.Dispatch<React.SetStateAction<number>>;
  /** Стоимость одного угла в заказ-наряде потолков, ₽; null — не задана. */
  setCeilingsWorkOrderCornerPrice: React.Dispatch<React.SetStateAction<number | null>>;
  setPaymentInvoiceCount: React.Dispatch<React.SetStateAction<number>>;
  /** Золотая тонировка кнопки «ЭП» в шапке: есть подписанные (SIGNED) сессии ЭП. */
  setHasSignedSigningSessions: React.Dispatch<React.SetStateAction<boolean>>;
  setDraftTitle: React.Dispatch<React.SetStateAction<string>>;
  setPackageFlowStatus: React.Dispatch<React.SetStateAction<ContractDocumentPackageStatus>>;
  setLinkedCrmCustomerId: React.Dispatch<React.SetStateAction<string | null>>;
  setResponsibleManagerId: React.Dispatch<React.SetStateAction<string | null>>;
  setForm: React.Dispatch<React.SetStateAction<PackageFormData>>;
  setContractObjectBlockBaseline: React.Dispatch<
    React.SetStateAction<Record<PackageContractObjectBlockFieldId, string> | null>
  >;
  setTemplateOverrides: React.Dispatch<
    React.SetStateAction<Partial<Record<PackageDocumentTemplateTabId, string>>>
  >;
  setExecutorProfiles: React.Dispatch<React.SetStateAction<ExecutorRequisiteProfile[]>>;
  setSignatoryProfiles: React.Dispatch<React.SetStateAction<ContractSignatoryProfile[]>>;
  setEstimatePresets: React.Dispatch<React.SetStateAction<ContractEstimatePreset[]>>;
  setContractInstallers: React.Dispatch<React.SetStateAction<InstallerMaster[]>>;
  setEstimateGroups: React.Dispatch<React.SetStateAction<ContractEstimateGroup[]>>;
  setEstimateAttachGroupKey: React.Dispatch<React.SetStateAction<string>>;
  setEstimatePresetToAttach: React.Dispatch<React.SetStateAction<string>>;
  setWorkspacePackages: React.Dispatch<
    React.SetStateAction<
      Array<{
        id: string;
        title: string | null;
        status?: 'IN_PROGRESS' | 'CONTRACT_CONCLUDED' | 'REFUSED';
        formData: Record<string, unknown>;
      }>
    >
  >;
  setContractTemplatePresets: React.Dispatch<React.SetStateAction<ContractTemplatePreset[]>>;
  setSelectedTemplateIds: React.Dispatch<
    React.SetStateAction<Partial<Record<PackageDocumentTemplateTabId, string>>>
  >;
  setEditingTemplateId: React.Dispatch<React.SetStateAction<string>>;
  setTemplateDraftTitle: React.Dispatch<React.SetStateAction<string>>;
  setTemplateDraftHtml: React.Dispatch<React.SetStateAction<string>>;
  setExcelMessage: React.Dispatch<React.SetStateAction<string | null>>;
  setDirty: React.Dispatch<React.SetStateAction<boolean>>;
};

export type UsePackageDocumentLoadOptions = {
  packageId: string;
  formRef: React.MutableRefObject<PackageFormData>;
  refreshPackageVersions: (opts?: { skipSpinner?: boolean }) => Promise<void>;
  flushPersistDebounced: () => Promise<void>;
  setters: PackageDocumentLoadSetters;
};

export function usePackageDocumentLoad({
  packageId,
  formRef,
  refreshPackageVersions,
  flushPersistDebounced,
  setters,
}: UsePackageDocumentLoadOptions) {
  const {
    setLoading,
    setPackageRefreshing,
    setError,
    setPackageVersions,
    setPackageKind,
    setWindowsWorkOrderMarkupPercent,
    setCeilingsWorkOrderCornerPrice,
    setPaymentInvoiceCount,
    setHasSignedSigningSessions,
    setDraftTitle,
    setPackageFlowStatus,
    setLinkedCrmCustomerId,
    setResponsibleManagerId,
    setForm,
    setContractObjectBlockBaseline,
    setTemplateOverrides,
    setExecutorProfiles,
    setSignatoryProfiles,
    setEstimatePresets,
    setContractInstallers,
    setEstimateGroups,
    setEstimateAttachGroupKey,
    setEstimatePresetToAttach,
    setWorkspacePackages,
    setContractTemplatePresets,
    setSelectedTemplateIds,
    setEditingTemplateId,
    setTemplateDraftTitle,
    setTemplateDraftHtml,
    setExcelMessage,
    setDirty,
  } = setters;

  const load = useCallback(
    async (opts?: { mode?: 'initial' | 'refresh' }) => {
      const isRefresh = opts?.mode === 'refresh';
      if (isRefresh) {
        setPackageRefreshing(true);
      } else {
        setLoading(true);
      }
      setError(null);
      if (!isRefresh) {
        setPackageVersions([]);
      }
      try {
        const row = await getContractDocumentPackage(packageId);
        const currentKind = row.kind;
        const profilesKind = packageExecutorProfilesKind(currentKind);
        const signatoriesKind = packageSignatoryProfilesKind(currentKind);
        const estimatePresetsKind = estimatePresetsCatalogKind(currentKind);
        const templatePresetsKind = packageTemplatePresetsKind(currentKind);
        const [
          profilesRes,
          signatoryRes,
          templateRes,
          estimateRes,
          packagesRes,
          installersRes,
          packageSettingsRes,
          effectiveSettingsRes,
          paymentInvoicesRes,
          signingSessionsRes,
        ] = await Promise.all([
          getContractDocumentExecutorProfiles(profilesKind).catch(() => ({
            items: [] as ExecutorRequisiteProfile[],
            updatedAt: null as string | null,
          })),
          getContractDocumentSignatoryProfiles(signatoriesKind).catch(() => ({
            items: [] as ContractSignatoryProfile[],
            updatedAt: null as string | null,
          })),
          getContractDocumentTemplatePresets(templatePresetsKind).catch(() => ({
            items: [] as ContractTemplatePreset[],
            updatedAt: null as string | null,
          })),
          getContractDocumentEstimatePresets(estimatePresetsKind).catch(() => ({
            items: [] as ContractEstimatePreset[],
            groups: [],
            updatedAt: null as string | null,
          })),
          // Все направления с общим пулом расчётов: расчёт можно прикрепить только
          // к одному пакету, поэтому «занятость» нужно считать по всем видам.
          getContractDocumentPackages({ kinds: packageKindsUsingSharedEstimateCatalog() }).catch(
            () => []
          ),
          getInstallers().catch(() => [] as InstallerMaster[]),
          // Срок по умолчанию — общий для направления; берётся для новых договоров.
          (() => {
            const settingsKind = packageContractSettingsKind(currentKind);
            if (settingsKind === 'REPAIR') {
              return getContractDocumentRepairSettings().catch(() => ({
                defaultWorkPeriodDays: DEFAULT_PACKAGE_CONTRACT_WORK_PERIOD_DAYS,
                workOrderMarkupPercent: null,
                workOrderTaxPercent: null,
                updatedAt: null as string | null,
              }));
            }
            if (settingsKind === 'WINDOWS') {
              return getContractDocumentWindowsSettings().catch(() => ({
                defaultWorkPeriodDays: DEFAULT_PRODUCT_CONTRACT_WORK_PERIOD_DAYS,
                windowsWorkOrderMarkupPercent: DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT,
                updatedAt: null as string | null,
              }));
            }
            return getContractDocumentWorkPeriodSettings(settingsKind).catch(() => ({
              kind: settingsKind,
              defaultWorkPeriodDays: DEFAULT_PRODUCT_CONTRACT_WORK_PERIOD_DAYS,
              windowsWorkOrderMarkupPercent: DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT,
              updatedAt: null as string | null,
            }));
          })(),
          // Настройки расчётов этого договора: подписанный — на момент подписания, черновик —
          // действующие сейчас. По ним считаются заказ-наряды и начисления мастерам.
          getContractDocumentPackageEffectiveSettings(packageId).catch(() => null),
          listPackagePaymentInvoices(packageId).catch(() => []),
          // Сессии ЭП — для золотой тонировки кнопки «ЭП» в шапке (как в списке договоров).
          listPackageSigningSessions(packageId).catch(() => []),
        ]);
        setPackageKind(currentKind);
        if (isProductDirectionPackageKind(currentKind)) {
          setWindowsWorkOrderMarkupPercent(
            normalizeWindowsWorkOrderMarkupPercent(
              effectiveSettingsRes?.windowsWorkOrderMarkupPercent
            )
          );
          setCeilingsWorkOrderCornerPrice(
            typeof effectiveSettingsRes?.ceilingsWorkOrderCornerPrice === 'number' &&
              effectiveSettingsRes.ceilingsWorkOrderCornerPrice > 0
              ? effectiveSettingsRes.ceilingsWorkOrderCornerPrice
              : null
          );
        } else {
          setCeilingsWorkOrderCornerPrice(null);
        }
        setPaymentInvoiceCount(paymentInvoicesRes.length);
        setHasSignedSigningSessions(
          signingSessionsRes.some((session) => session.status === 'SIGNED')
        );
        setDraftTitle(row.title ?? '');
        setResponsibleManagerId(
          row.responsibleManagerId?.trim() || row.createdById?.trim() || null
        );
        setPackageFlowStatus(
          row.status === 'CONTRACT_CONCLUDED'
            ? 'CONTRACT_CONCLUDED'
            : row.status === 'REFUSED'
              ? 'REFUSED'
              : 'IN_PROGRESS'
        );
        const {
          form: mergedForm,
          templateOverrides: ov,
          contractTemplateId,
          templatePresetIds,
        } = mergeFormDataFromStorage(row.formData);
        const normalizedEstimateIds = [
          ...new Set([
            ...(Array.isArray(mergedForm.estimate.selectedPresetIds)
              ? mergedForm.estimate.selectedPresetIds.filter(
                  (x): x is string => typeof x === 'string' && x.trim().length > 0
                )
              : []),
            ...(mergedForm.estimate.selectedPresetId?.trim()
              ? [mergedForm.estimate.selectedPresetId.trim()]
              : []),
          ]),
        ];
        const rawStoredDate = mergedForm.contract.date?.trim() ?? '';
        const normalizedStoredDate = rawStoredDate ? contractDateToDdMmYyyy(rawStoredDate) : '';
        const contractDateAutofill = !normalizedStoredDate;
        const dateMigratedFromLegacy = Boolean(
          rawStoredDate && normalizedStoredDate && normalizedStoredDate !== rawStoredDate
        );
        const contractDate = contractDateAutofill
          ? todayContractDateDdMmYyyy()
          : normalizedStoredDate;
        const persistContractDate = contractDateAutofill || dateMigratedFromLegacy;

        const workPeriodPackageKind: 'REPAIR' | 'WINDOWS' | 'DOORS' | 'BLINDS' | 'CEILINGS' =
          isProductDirectionPackageKind(currentKind) ? currentKind : 'REPAIR';
        const workPeriodIsManualStored = mergedForm.contract.workPeriodIsManual === true;
        // Подписанный (или отказ) договор хранит свой срок: смена настройки «Сроки» не меняет
        // заключённые договоры, поэтому сохранённое значение не переносится на новое.
        const flowLocked = row.status === 'CONTRACT_CONCLUDED' || row.status === 'REFUSED';
        const { value: workPeriod, autofill: workPeriodAutofill } = resolvePackageWorkPeriodForForm(
          mergedForm.contract.workPeriod,
          packageSettingsRes.defaultWorkPeriodDays,
          workPeriodPackageKind,
          workPeriodIsManualStored,
          flowLocked
        );

        const mergedContractNumber = mergedForm.contract.number?.trim() ?? '';
        const contractNumber = mergedContractNumber;
        // Срок, подставленный для показа в подписанном договоре, в договор не записывается.
        const persistContractMeta = persistContractDate || (workPeriodAutofill && !flowLocked);

        const formPayload: PackageFormData = {
          ...mergedForm,
          contract: {
            ...mergedForm.contract,
            number: contractNumber,
            date: contractDate,
            workPeriod,
            workPeriodIsManual: workPeriodAutofill ? false : workPeriodIsManualStored,
          },
          estimate: {
            ...mergedForm.estimate,
            selectedPresetIds: normalizedEstimateIds,
            selectedPresetId: normalizedEstimateIds[0] ?? '',
          },
        };
        const presetsList = estimateRes.items ?? [];
        const estGroupsList = estimateRes.groups ?? [];
        /** Налог/наценка заказ-наряда ремонта: пустые значения берём из настроек этого договора. */
        const repairWorkOrderDefaults =
          packageContractSettingsKind(currentKind) === 'REPAIR'
            ? applyRepairWorkOrderGlobalDefaults(formPayload, {
                workOrderMarkupPercent: effectiveSettingsRes?.repairWorkOrderMarkupPercent ?? null,
                workOrderTaxPercent: effectiveSettingsRes?.repairWorkOrderTaxPercent ?? null,
              })
            : { form: formPayload, changed: false };
        const persistRepairWorkOrderPercents = repairWorkOrderDefaults.changed;
        const formBeforeRecompute: PackageFormData = repairWorkOrderDefaults.form;
        /** Осн. смета зафиксированного подписанного договора не пересобирается из расчётов. */
        const estimateFrozen = isPackageEstimateFrozen(formBeforeRecompute);
        let finalForm: PackageFormData = recomputePackageEstimateSnapshots(
          formBeforeRecompute,
          [
            ...normalizedEstimateIds,
            ...formBeforeRecompute.addendumSlots.flatMap((slot) => [
              ...(slot?.selectedPresetIds ?? []),
              ...(slot?.excludedSelectedPresetIds ?? []),
            ]),
          ],
          presetsList,
          estGroupsList,
          isProductDirectionPackageKind(currentKind),
          { mainEstimateLocked: estimateFrozen }
        );
        /**
         * Договор подписан до появления фиксации сметы: если пересчёт из расчётов ничего
         * не меняет — фиксируем (меняется только маркер, значения прежние). Если меняет —
         * договор работает как раньше, ничего в нём не перезаписываем.
         */
        let persistEstimateFreeze = false;
        if (
          row.status === 'CONTRACT_CONCLUDED' &&
          !estimateFrozen &&
          packageEstimateRecomputeChangesNothing(formBeforeRecompute, finalForm)
        ) {
          finalForm = markPackageEstimateFrozen(finalForm, new Date().toISOString());
          persistEstimateFreeze = true;
        }
        const linkedId = parseLinkedCrmCustomerIdFromFormData(row.formData);
        setLinkedCrmCustomerId(linkedId);
        let formToApply = finalForm;
        if (linkedId) {
          try {
            const hydrated = await hydrateManagerQuestionnaire1FromLinkedCrmCustomer(
              linkedId,
              finalForm
            );
            formToApply = hydrated.form;
          } catch {
            /* оставляем анкету из пакета */
          }
        }
        const addendumDateAutofill = applyOpenAddendumDocumentDateAutofill(
          formToApply,
          todayContractDateDdMmYyyy()
        );
        if (addendumDateAutofill.changed) {
          formToApply = addendumDateAutofill.form;
        }
        const persistAddendumDocumentDates = addendumDateAutofill.changed;
        setForm(formToApply);
        formRef.current = formToApply;
        setContractObjectBlockBaseline(snapshotPackageContractObjectBlockFields(formToApply));
        const overridesSansContract = { ...ov };
        delete overridesSansContract.contract;
        setTemplateOverrides(overridesSansContract);
        setExecutorProfiles((profilesRes.items ?? []).map(normalizeExecutorRequisiteProfile));
        setSignatoryProfiles(signatoryRes.items ?? []);
        const templates = templateRes.items ?? [];
        setEstimatePresets(estimateRes.items ?? []);
        setContractInstallers(installersRes ?? []);
        setEstimateGroups(estimateRes.groups ?? []);
        setEstimateAttachGroupKey('');
        setEstimatePresetToAttach('');
        setWorkspacePackages(
          (packagesRes ?? []).map((p) => ({
            id: p.id,
            title: p.title ?? null,
            status:
              p.status === 'CONTRACT_CONCLUDED'
                ? 'CONTRACT_CONCLUDED'
                : p.status === 'REFUSED'
                  ? 'REFUSED'
                  : 'IN_PROGRESS',
            formData: (p.formData ?? {}) as Record<string, unknown>,
          }))
        );
        let normalizedTemplates = templates.map((it) => normalizeContractTemplatePreset(it));
        if (currentKind === 'CEILINGS') {
          const ensured = await ensureCeilingsContractTemplatePresets(normalizedTemplates);
          normalizedTemplates = ensured.items.map((it) => normalizeContractTemplatePreset(it));
        }
        setContractTemplatePresets(normalizedTemplates);
        const selectedIds = { ...templatePresetIds };
        if (contractTemplateId && !selectedIds.contract) {
          selectedIds.contract = contractTemplateId;
        }
        for (const tab of TEMPLATE_TAB_IDS) {
          const tabItems = normalizedTemplates.filter(
            (it) => normalizeTemplateTabId(it.tabId) === tab && !it.archived
          );
          const sid = selectedIds[tab];
          if (!sid || !tabItems.some((it) => it.id === sid)) {
            selectedIds[tab] = tabItems.find((it) => it.isDefault)?.id ?? tabItems[0]?.id ?? '';
          }
        }
        setSelectedTemplateIds(selectedIds);
        const initialTemplateId = selectedIds.contract ?? '';
        setEditingTemplateId(initialTemplateId);
        const initialTpl = normalizedTemplates.find((it) => it.id === initialTemplateId);
        setTemplateDraftTitle(initialTpl?.title ?? '');
        setTemplateDraftHtml(initialTpl?.html ?? '');
        setExcelMessage(null);
        if (
          persistContractMeta ||
          persistAddendumDocumentDates ||
          persistRepairWorkOrderPercents ||
          persistEstimateFreeze
        ) {
          try {
            await updateContractDocumentPackage(packageId, {
              title: row.title?.trim() || null,
              formData: buildPersistedFormData(formToApply, overridesSansContract, selectedIds, {
                linkedCrmCustomerId: linkedId,
              }),
              recordVersion: false,
            });
            setWorkspacePackages((prev) =>
              prev.map((p) =>
                p.id === packageId
                  ? {
                      ...p,
                      formData: buildPersistedFormData(
                        formToApply,
                        overridesSansContract,
                        selectedIds,
                        { linkedCrmCustomerId: linkedId }
                      ) as Record<string, unknown>,
                    }
                  : p
              )
            );
          } catch {
            /* оставляем дату в форме; при следующем изменении сработает автосохранение */
          }
        }
        await refreshPackageVersions({ skipSpinner: true });
        setDirty(false);
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Ошибка загрузки');
      } finally {
        if (isRefresh) {
          setPackageRefreshing(false);
        } else {
          setLoading(false);
        }
      }
    },
    [
      packageId,
      formRef,
      refreshPackageVersions,
      setContractObjectBlockBaseline,
      setContractTemplatePresets,
      setDirty,
      setDraftTitle,
      setEditingTemplateId,
      setError,
      setEstimateAttachGroupKey,
      setEstimateGroups,
      setEstimatePresetToAttach,
      setEstimatePresets,
      setExcelMessage,
      setExecutorProfiles,
      setForm,
      setHasSignedSigningSessions,
      setLinkedCrmCustomerId,
      setResponsibleManagerId,
      setLoading,
      setPackageFlowStatus,
      setPackageKind,
      setPackageRefreshing,
      setPackageVersions,
      setPaymentInvoiceCount,
      setContractInstallers,
      setWorkspacePackages,
      setSelectedTemplateIds,
      setSignatoryProfiles,
      setTemplateDraftHtml,
      setTemplateDraftTitle,
      setTemplateOverrides,
      setWindowsWorkOrderMarkupPercent,
      setCeilingsWorkOrderCornerPrice,
    ]
  );

  const refreshPackageFromServer = useCallback(() => {
    void flushPersistDebounced()
      .then(() => load({ mode: 'refresh' }))
      .catch((e) => {
        setError(e instanceof Error ? e.message : 'Не удалось обновить данные пакета');
      });
  }, [flushPersistDebounced, load, setError]);

  return { load, refreshPackageFromServer };
}
