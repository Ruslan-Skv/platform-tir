'use client';

import { useCallback, useEffect, useMemo, useRef, useState } from 'react';

import { useAdminSectionCanEdit } from '@/features/admin/contexts/AdminSectionPermissionContext';
import {
  type ContractDocumentPackageKind,
  type ContractDocumentPackageStatus,
  type ContractEstimateGroup,
  type ContractEstimatePreset,
  type ContractTemplatePreset,
} from '@/shared/api/admin-contract-document-packages';
import { trashContractEstimatePreset } from '@/shared/api/contract-documents/admin-contract-document-estimate-presets-trash';

import { isProductDirectionPackageKind } from '../../../config/productDirectionPackageKind';
import { DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT } from '../../../families/product-like/print/productWorkOrder';
import { type PackageContractObjectBlockFieldId, executePackageDocumentPrint } from '../../editor';
import type { PackageDocumentEditorQuestionnairesListSurfaceProps } from '../../editor/chrome/PackageDocumentEditorQuestionnairesListSurface';
import { recomputePackageEstimateSnapshots } from '../../estimates/applyEstimatePresetIds';
import { pinPackageEstimatePreviewGroupMode } from '../../estimates/estimatePreviewGrouping';
import {
  type PackageDocumentTemplateTabId,
  buildPersistedFormData,
} from '../../form/formDataTemplateStorage';
import { type PackageFormData, mergePackageFormData } from '../../form/packageForm';
import type { PackageDocumentEditorMainViewProps } from '../../hub/hubModal/PackageDocumentEditorMainView';
import type { PackageQuestionnaireHubTabId } from '../../hub/questionnaires/packageQuestionnaireHubTabs';
import { type PackageDocumentTabId } from '../../tabs/packageDocumentTabs';
import { usePackageAddendumEditor } from '../addendum/usePackageAddendumEditor';
import { usePackageContractFieldHandlers } from '../contract/usePackageContractFieldHandlers';
import { usePackageContractObjectBlockUi } from '../contract/usePackageContractObjectBlockUi';
import {
  usePackageAddendumSlotActions,
  usePackageContractTotalSync,
} from '../contract/usePackageContractTotalSync';
import { usePackageDataTabFieldHelp } from '../data-tab/usePackageDataTabFieldHelp';
import { usePackageDataTabSectionExpansion } from '../data-tab/usePackageDataTabSectionExpansion';
import { usePackageDocumentLoad } from '../document/usePackageDocumentLoad';
import { usePackageDocumentPersist } from '../document/usePackageDocumentPersist';
import { usePackageDocumentVersions } from '../document/usePackageDocumentVersions';
import { usePackageRenderedDocument } from '../document/usePackageRenderedDocument';
import { usePackageEstimateAttachCatalog } from '../estimate/usePackageEstimateAttachCatalog';
import { usePackageEstimateCreateModal } from '../estimate/usePackageEstimateCreateModal';
import { usePackageEstimatePresetHandlers } from '../estimate/usePackageEstimatePresetHandlers';
import { usePackageEstimatePresetMarkupChange } from '../estimate/usePackageEstimatePresetMarkupChange';
import { usePackageEstimateTabHandlers } from '../estimate/usePackageEstimateTabHandlers';
import { usePackageProductSpecificationHandlers } from '../product-spec/usePackageProductSpecificationHandlers';
import { usePackageProfileDirectoryHandlers } from '../profile/usePackageProfileDirectoryHandlers';
import { usePackageManagerQuestionnaire1CrmHydrate } from '../questionnaire/usePackageManagerQuestionnaire1CrmHydrate';
import { usePackageManagerQuestionnaire1CrmSync } from '../questionnaire/usePackageManagerQuestionnaire1CrmSync';
import { usePackageQuestionnaireHandlers } from '../questionnaire/usePackageQuestionnaireHandlers';
import { usePackageTemplatePresetResolution } from '../template/usePackageTemplatePresetResolution';
import { usePackageWorkOrderHubContext } from '../work-orders/usePackageWorkOrderHubContext';
import { usePackageDocumentEditorUiProps } from './usePackageDocumentEditorUiProps';
import { usePackageEditorActiveTabGuards } from './usePackageEditorActiveTabGuards';
import { usePackageEditorCatalogState } from './usePackageEditorCatalogState';
import { usePackageEditorEstimateDerivedState } from './usePackageEditorEstimateDerivedState';
import { usePackageEditorHeaderHubActions } from './usePackageEditorHeaderHubActions';
import { usePackageEditorHeaderState } from './usePackageEditorHeaderState';
import { usePackageEditorHubCallbacks } from './usePackageEditorHubCallbacks';
import { usePackageEditorHubPanelState } from './usePackageEditorHubPanelState';
import { usePackageEditorTabNavigation } from './usePackageEditorTabNavigation';
import { usePackageTemplateEditorState } from './usePackageTemplateEditorState';

export type UsePackageDocumentEditorControllerOptions = {
  packageId: string;
  workOrdersHubListSurface?: boolean;
  workOrdersHubListSurfaceOpen?: boolean;
  onWorkOrdersHubListClose?: () => void;
  onWorkOrdersHubListUpdated?: () => void;
  invoicesHubListSurface?: boolean;
  invoicesHubListSurfaceOpen?: boolean;
  onInvoicesHubListClose?: () => void;
  onInvoicesHubListUpdated?: () => void;
  questionnairesHubListSurface?: boolean;
  questionnairesHubListSurfaceOpen?: boolean;
  onQuestionnairesHubListClose?: () => void;
  onQuestionnairesHubListUpdated?: () => void;
  /** Вкладка «Анкет» при вызове из списка (напоминание из таймлайна хаба). */
  questionnairesHubListSurfaceTab?: PackageQuestionnaireHubTabId;
};

export type PackageDocumentEditorControllerResult = {
  loading: boolean;
  workOrdersHubListSurface: boolean;
  invoicesHubListSurface: boolean;
  workOrdersListSurfaceProps: ReturnType<
    typeof usePackageDocumentEditorUiProps
  >['workOrdersListSurfaceProps'];
  invoicesListSurfaceProps: {
    loading: boolean;
    error: string | null;
    invoicesHubOpen: boolean;
    invoicesHubVisible: boolean;
    onCloseInvoicesHub: () => void;
    onAfterClose?: () => void;
    onInvoicesChanged?: () => void;
    packageId: string;
    packageKind: ContractDocumentPackageKind;
    form: PackageFormData;
    onError: (message: string) => void;
    contractTemplatePresets: ContractTemplatePreset[];
    templateOverrides: Partial<Record<PackageDocumentTemplateTabId, string>>;
    selectedTemplateIds: Partial<Record<PackageDocumentTemplateTabId, string>>;
  };
  questionnairesHubListSurface: boolean;
  questionnairesListSurfaceProps: PackageDocumentEditorQuestionnairesListSurfaceProps;
  mainViewProps: PackageDocumentEditorMainViewProps;
};

export function usePackageDocumentEditorController({
  packageId,
  workOrdersHubListSurface = false,
  workOrdersHubListSurfaceOpen = false,
  onWorkOrdersHubListClose,
  onWorkOrdersHubListUpdated: _onWorkOrdersHubListUpdated,
  invoicesHubListSurface = false,
  invoicesHubListSurfaceOpen = false,
  onInvoicesHubListClose,
  onInvoicesHubListUpdated,
  questionnairesHubListSurface = false,
  questionnairesHubListSurfaceOpen = false,
  onQuestionnairesHubListClose,
  onQuestionnairesHubListUpdated,
  questionnairesHubListSurfaceTab,
}: UsePackageDocumentEditorControllerOptions) {
  const { canEdit: isSuperAdmin } = useAdminSectionCanEdit();
  const [packageKind, setPackageKind] = useState<ContractDocumentPackageKind>('REPAIR');
  const [windowsWorkOrderMarkupPercent, setWindowsWorkOrderMarkupPercent] = useState(
    DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT
  );
  /** Стоимость одного угла в заказ-наряде потолков, ₽; null — не задана, блок «Углы» не добавляется. */
  const [ceilingsWorkOrderCornerPrice, setCeilingsWorkOrderCornerPrice] = useState<number | null>(
    null
  );
  const [activeTab, setActiveTab] = useState<PackageDocumentTabId>('data');
  const {
    packageHubOpen,
    setPackageHubOpen,
    invoicesHubOpen,
    setInvoicesHubOpen,
    paymentInvoiceCount,
    setPaymentInvoiceCount,
    workOrdersHubOpen,
    setWorkOrdersHubOpen,
    workOrdersHubPanelTab,
    setWorkOrdersHubPanelTab,
    questionnairesHubOpen,
    setQuestionnairesHubOpen,
    questionnairesHubPanelTab,
    setQuestionnairesHubPanelTab,
    customerShareOpen,
    setCustomerShareOpen,
    remoteSigningOpen,
    setRemoteSigningOpen,
  } = usePackageEditorHubPanelState({
    workOrdersHubListSurface,
    workOrdersHubListSurfaceOpen,
    invoicesHubListSurface,
    invoicesHubListSurfaceOpen,
    questionnairesHubListSurface,
    questionnairesHubListSurfaceOpen,
    questionnairesHubListSurfaceTab,
  });
  const [activeFinalWorkOrderDocId, setActiveFinalWorkOrderDocId] = useState<string>('common');
  const activeAddendumSlot = useMemo(() => {
    const m = /^addendum([1-5])$/.exec(activeTab);
    return m ? Number(m[1]) : null;
  }, [activeTab]);

  const {
    editorTabOrder,
    handleTabActivate,
    handleTabDragStart,
    handleTabDragOver,
    handleTabDrop,
  } = usePackageEditorTabNavigation(setActiveTab);
  const [draftTitle, setDraftTitle] = useState('');
  const [form, setForm] = useState<PackageFormData>(() => mergePackageFormData({}));
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const isProductDirectionPackage = isProductDirectionPackageKind(packageKind);
  const [dirty, setDirty] = useState(false);
  const dirtyRef = useRef(false);
  dirtyRef.current = dirty;
  /** Несохранённые правки анкет: автосохранения нет — только кнопка «Сохранить». */
  const [questionnairesDirty, setQuestionnairesDirty] = useState(false);
  const questionnairesDirtyRef = useRef(false);
  const [linkedCrmCustomerId, setLinkedCrmCustomerId] = useState<string | null>(null);
  const [responsibleManagerId, setResponsibleManagerId] = useState<string | null>(null);
  const responsibleManagerIdRef = useRef<string | null>(null);
  responsibleManagerIdRef.current = responsibleManagerId;
  const linkedCrmCustomerIdRef = useRef<string | null>(null);
  linkedCrmCustomerIdRef.current = linkedCrmCustomerId;
  const [templateOverrides, setTemplateOverrides] = useState<
    Partial<Record<PackageDocumentTemplateTabId, string>>
  >({});
  const [excelMessage, setExcelMessage] = useState<string | null>(null);
  const estimatePrintSheetRef = useRef<HTMLElement | null>(null);
  const catalog = usePackageEditorCatalogState();
  const {
    executorProfiles,
    signatoryProfiles,
    contractTemplatePresets,
    selectedTemplateIds,
    estimatePresets,
    contractInstallers,
    activeInstallerId,
    setActiveInstallerId,
    estimateGroups,
    estimateAttachGroupKey,
    setEstimateAttachGroupKey,
    estimatePresetToAttach,
    setEstimatePresetToAttach,
    draggingEstimatePresetId,
    setDraggingEstimatePresetId,
    addendumPresetToAttach,
    setAddendumPresetToAttach,
    addendumExcludedPresetToAttach,
    setAddendumExcludedPresetToAttach,
    draggingAddendumEstimatePresetId,
    setDraggingAddendumEstimatePresetId,
    draggingAddendumExcludedEstimatePresetId,
    setDraggingAddendumExcludedEstimatePresetId,
    workspacePackages,
    setWorkspacePackages,
    setExecutorProfiles,
    setSignatoryProfiles,
    setContractTemplatePresets,
    setSelectedTemplateIds,
    setEstimatePresets,
    setContractInstallers,
    setEstimateGroups,
  } = catalog;
  const [packageRefreshing, setPackageRefreshing] = useState(false);
  /** Есть подписанные (SIGNED) сессии ЭП — золотая тонировка кнопки «ЭП» в шапке. */
  const [hasSignedSigningSessions, setHasSignedSigningSessions] = useState(false);
  const [packageFlowStatus, setPackageFlowStatus] =
    useState<ContractDocumentPackageStatus>('IN_PROGRESS');
  const packageFlowStatusRef = useRef<ContractDocumentPackageStatus>('IN_PROGRESS');
  packageFlowStatusRef.current = packageFlowStatus;
  /** После «Отказа» пакет целиком только для просмотра (правки не сохраняются). */
  const packageReadOnly = packageFlowStatus === 'REFUSED';
  /**
   * После «Договор подписан» (или «Отказ») блокируются вкладки подготовки договора,
   * влияющие на стоимость/конфигурацию заказа: «Данные», «Смета»/«Счёт-заказ», «Спецификация».
   * Автоматические вкладки (Договор, акты, согласие, памятка), «Заявка», «Замер», «Файлы»,
   * «Чертежи» и д/с остаются редактируемыми; подписанное д/с блокируется своим статусом.
   */
  const signedDocsLocked =
    packageFlowStatus === 'CONTRACT_CONCLUDED' || packageFlowStatus === 'REFUSED';
  /** «Договор подписан»: файл спецификации можно дополнять новыми версиями (изменения по Д/с). */
  const contractConcluded = packageFlowStatus === 'CONTRACT_CONCLUDED';
  /** Подписанный договор: вариант отображения сметы зафиксирован (кнопки на вкладке заблокированы). */
  useEffect(() => {
    if (signedDocsLocked) pinPackageEstimatePreviewGroupMode(packageId);
  }, [signedDocsLocked, packageId]);
  const {
    packageVersions,
    setPackageVersions,
    versionsBusy,
    isVersionsHistoryOpen,
    setIsVersionsHistoryOpen,
    isVersionsHistoryOpenRef,
    refreshPackageVersions,
    refreshPackageVersionsRef,
  } = usePackageDocumentVersions(packageId);
  const [contractObjectBlockBaseline, setContractObjectBlockBaseline] = useState<Record<
    PackageContractObjectBlockFieldId,
    string
  > | null>(null);

  const { contractObjectBlockFieldClassName } = usePackageContractObjectBlockUi({
    form,
    signedDocsLocked,
    contractObjectBlockBaseline,
  });

  /** Актуальная форма для отложенного сохранения (после setState ref обновится на следующем рендере). */
  const formRef = useRef(form);
  formRef.current = form;
  const templateOverridesRef = useRef(templateOverrides);
  templateOverridesRef.current = templateOverrides;
  const selectedTemplateIdsRef = useRef(selectedTemplateIds);
  selectedTemplateIdsRef.current = selectedTemplateIds;
  const draftTitleRef = useRef(draftTitle);
  draftTitleRef.current = draftTitle;

  const buildEditorPersistedFormData = useCallback((nextForm: PackageFormData) => {
    return buildPersistedFormData(
      nextForm,
      templateOverridesRef.current,
      selectedTemplateIdsRef.current,
      { linkedCrmCustomerId: linkedCrmCustomerIdRef.current }
    );
  }, []);

  const {
    captureManagerQuestionnaire1ForCrmSync,
    flushManagerQuestionnaire1CrmSync,
    resetManagerQuestionnaire1CrmSync,
  } = usePackageManagerQuestionnaire1CrmSync({
    linkedCrmCustomerIdRef,
  });

  /**
   * Правки анкет не автосохраняются: только помечают несохранённость
   * (кнопка «Сохранить»), дебаунс-сохранение формы не планируется.
   */
  const touchQuestionnaires = useCallback(() => {
    if (packageFlowStatusRef.current === 'REFUSED') return;
    questionnairesDirtyRef.current = true;
    setQuestionnairesDirty(true);
  }, [packageFlowStatusRef, setQuestionnairesDirty]);

  /**
   * После любого успешного сохранения формы: анкеты сохранены вместе с ней —
   * сбросить признак несохранённости и отправить опросник в карточку клиента.
   */
  const handlePackageFormPersisted = useCallback(() => {
    questionnairesDirtyRef.current = false;
    setQuestionnairesDirty(false);
    void flushManagerQuestionnaire1CrmSync().catch((e) => {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить анкету в карточке клиента');
    });
  }, [flushManagerQuestionnaire1CrmSync, setQuestionnairesDirty, setError]);

  const {
    persistPackageForm,
    flushPersistDebounced: flushPersistPackageDebounced,
    schedulePersistDebounced: schedulePersistPackageDebounced,
    touchPackageData,
  } = usePackageDocumentPersist({
    packageId,
    loading,
    packageFlowStatusRef,
    formRef,
    draftTitleRef,
    dirtyRef,
    responsibleManagerIdRef,
    buildPersistedFormData: buildEditorPersistedFormData,
    setForm,
    setDirty,
    setError,
    setWorkspacePackages,
    isVersionsHistoryOpenRef,
    refreshPackageVersionsRef,
    onPersisted: handlePackageFormPersisted,
  });

  /*
   * Форма перезагружена с сервера (первичная загрузка или обновление) —
   * несохранённых правок анкет больше нет, накопленный для CRM опросник сбрасываем.
   */
  useEffect(() => {
    if (loading || packageRefreshing) return;
    questionnairesDirtyRef.current = false;
    setQuestionnairesDirty(false);
    resetManagerQuestionnaire1CrmSync();
  }, [loading, packageRefreshing, resetManagerQuestionnaire1CrmSync, setQuestionnairesDirty]);

  usePackageEditorActiveTabGuards({
    activeTab,
    setActiveTab,
    packageKind,
    editorTabOrder,
    addendumSlotCount: form.addendumSlotCount,
    furnitureMontageEnabled: form.furniture?.montage?.enabled === true,
    furnitureAppliancesEnabled: form.furniture?.appliances?.enabled === true,
  });

  const { resolveTemplateHtml } = usePackageTemplatePresetResolution({
    packageKind,
    contractTemplatePresets,
    selectedTemplateIds,
    furnitureActiveDocLeg: form.furniture?.activeDocLeg ?? 'manufacture',
  });

  const { templateLoadSetters } = usePackageTemplateEditorState();

  const { load, refreshPackageFromServer } = usePackageDocumentLoad({
    packageId,
    formRef,
    refreshPackageVersions,
    flushPersistDebounced: flushPersistPackageDebounced,
    setters: {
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
      ...templateLoadSetters,
      setExcelMessage,
      setDirty,
    },
  });

  const {
    getLiveFormForHub,
    getLivePersistOptionsForHub,
    openPackageHub,
    handlePackageHubUpdated,
    closeWorkOrdersHub,
    closeQuestionnairesHub,
  } = usePackageEditorHubCallbacks({
    formRef,
    linkedCrmCustomerIdRef,
    flushPersistDebounced: flushPersistPackageDebounced,
    load,
    setError,
    setPackageHubOpen,
    workOrdersHubListSurface,
    onWorkOrdersHubListClose,
    setWorkOrdersHubOpen,
    questionnairesHubListSurface,
    onQuestionnairesHubListClose,
    onQuestionnairesHubListUpdated,
    setQuestionnairesHubOpen,
  });

  const [questionnairesSaving, setQuestionnairesSaving] = useState(false);

  /**
   * «Сохранить» в модалке «Анкеты договора»: безусловное сохранение формы
   * (включая анкеты — автосохранения у них нет). onPersisted внутри сбросит
   * questionnairesDirty и синхронизирует опросник с карточкой клиента.
   */
  const saveQuestionnaires = useCallback(async () => {
    if (!(dirtyRef.current || questionnairesDirtyRef.current) || questionnairesSaving) return;
    setQuestionnairesSaving(true);
    try {
      await persistPackageForm(formRef.current);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить данные пакета');
    } finally {
      setQuestionnairesSaving(false);
    }
  }, [persistPackageForm, formRef, dirtyRef, questionnairesSaving, setError]);

  useEffect(() => {
    void load();
  }, [load]);

  useEffect(() => {
    if (isVersionsHistoryOpen && !loading) {
      void refreshPackageVersions({ skipSpinner: true });
    }
  }, [isVersionsHistoryOpen, loading, refreshPackageVersions]);

  usePackageManagerQuestionnaire1CrmHydrate({
    questionnairesHubOpen,
    linkedCrmCustomerId,
    formRef,
    setForm,
    questionnairesDirtyRef,
  });

  const {
    customerPhonesReadonlyDisplay,
    handleCrmCustomerApplied,
    handleCrmCustomerClear,
    handleCrmCustomerLinkOnly,
    applyExecutorProfile,
    applySignatoryProfile,
  } = usePackageProfileDirectoryHandlers({
    form,
    setForm,
    formRef,
    signedDocsLocked,
    touchPackageData,
    executorProfiles,
    signatoryProfiles,
    setLinkedCrmCustomerId,
    onResponsibleManagerIdChange: setResponsibleManagerId,
  });

  const { updateContract, updateObject, updateWorkOrder } = usePackageContractFieldHandlers({
    form,
    setForm,
    signedDocsLocked,
    isSuperAdmin,
    touchPackageData,
  });

  const {
    patchManagerQuestionnaire1,
    patchPostWorkQuestionnaire2,
    toggleManagerQuestionnaire1Need,
    toggleManagerQuestionnaire1Traffic,
    toggleManagerQuestionnaire1WhyChosen,
  } = usePackageQuestionnaireHandlers({
    setForm,
    formRef,
    touchQuestionnaires,
    captureManagerQuestionnaire1ForCrmSync,
  });

  const {
    estimateUsageById,
    lockedEstimatePresetIds,
    attachableEstimatePresets,
    contractEstimateObjectKey,
    addendumEstimateObjectKey,
    attachEstimatePickMeta,
    attachableForSelectedGroup,
    attachableAddendumEstimatePresets,
    attachableAddendumExcludedEstimatePresets,
    addendumPresetsBlockedByObject,
    attachBlockedByCrmMismatch,
    attachBlockedByDirectionMismatch,
  } = usePackageEstimateAttachCatalog({
    packageId,
    form,
    packageKind,
    isProductDirectionPackage,
    linkedCrmCustomerId,
    activeAddendumSlot,
    estimatePresets,
    estimateGroups,
    workspacePackages,
    estimateAttachGroupKey,
    setEstimateAttachGroupKey,
    estimatePresetToAttach,
    setEstimatePresetToAttach,
    addendumPresetToAttach,
    setAddendumPresetToAttach,
    addendumExcludedPresetToAttach,
    setAddendumExcludedPresetToAttach,
    setDraggingAddendumEstimatePresetId,
    setDraggingAddendumExcludedEstimatePresetId,
  });

  const { selectedEstimateSections, estimateAppendixContractRef } =
    usePackageEditorEstimateDerivedState({ form, estimatePresets, estimateGroups });

  const { productContractCostBreakdown } = usePackageContractTotalSync({
    form,
    formRef,
    setForm,
    touchPackageData,
    isProductDirectionPackage,
  });

  const { workPeriodFieldHelp, contractDateFieldHelp } = usePackageDataTabFieldHelp({
    packageKind,
    isProductDirectionPackage,
    signedDocsLocked,
    isSuperAdmin,
    form,
  });

  const {
    workOrderHubContextValue,
    finalEstimateSummary,
    contractDiscountPercentParsed,
    finalEstimateTotalAfterDiscount,
    finalEstimateRooms,
    unassignedInteractiveRowsCount,
  } = usePackageWorkOrderHubContext({
    packageId,
    packageKind,
    isProductDirectionPackage,
    windowsWorkOrderMarkupPercent,
    ceilingsWorkOrderCornerPrice,
    form,
    setForm,
    touchPackageData,
    contractInstallers,
    activeInstallerId,
    setActiveInstallerId,
    activeFinalWorkOrderDocId,
    setActiveFinalWorkOrderDocId,
    selectedEstimateSections,
    estimateAppendixContractRef,
    estimatePresets,
    estimateGroups,
    templateOverrides,
    resolveTemplateHtml,
    updateWorkOrder,
  });

  const {
    applyEstimatePresetIdsToForm,
    addEstimatePresetToForm,
    moveEstimatePresetInForm,
    removeEstimatePresetFromForm,
  } = usePackageEstimatePresetHandlers({
    signedDocsLocked,
    form,
    setForm,
    setDirty,
    formRef,
    estimatePresets,
    estimateGroups,
    schedulePersistDebounced: schedulePersistPackageDebounced,
    productDirection: isProductDirectionPackage,
  });

  /** Прикрепление расчёта, созданного модалкой вкладки «Счёт-заказ»/«Смета». */
  const attachCreatedEstimatePreset = useCallback(
    (presetId: string, presets: ContractEstimatePreset[], groups: ContractEstimateGroup[]) => {
      applyEstimatePresetIdsToForm([...(form.estimate.selectedPresetIds ?? []), presetId], {
        presets,
        groups,
      });
    },
    [applyEstimatePresetIdsToForm, form.estimate.selectedPresetIds]
  );

  /**
   * Сохранение расчёта, отредактированного модалкой вкладки: пересчёт снимков сметы
   * пакета (осн. смета и неподписанные Д/с) и сумм договора + отложенное сохранение
   * (как при смене наценки расчёта).
   */
  const estimatePresetEdited = useCallback(
    (presetId: string, presets: ContractEstimatePreset[], groups: ContractEstimateGroup[]) => {
      setForm((prev) => {
        const next = recomputePackageEstimateSnapshots(
          prev,
          [presetId],
          presets,
          groups,
          isProductDirectionPackage
        );
        formRef.current = next;
        schedulePersistPackageDebounced();
        return next;
      });
      setDirty(true);
    },
    [setForm, formRef, schedulePersistPackageDebounced, setDirty, isProductDirectionPackage]
  );

  /**
   * Расчёт «только в договоре» (создан из модалки вкладки «Счёт-заказ»/«Смета» или Д/с)
   * убирается из пакета и уходит в корзину каталога расчётов. Открепление для таких расчётов
   * не имеет смысла — вне договора они нигде не отображаются.
   */
  const trashEmbeddedEstimatePreset = useCallback(
    (presetId: string) => {
      setEstimatePresets((prev) => prev.filter((it) => it.id !== presetId));
      void trashContractEstimatePreset(presetId).catch((e) => {
        setError(
          e instanceof Error
            ? `${e.message} Расчёт откреплён от договора — удалите его ещё раз из списка прикрепления.`
            : 'Не удалось удалить расчёт. Попробуйте ещё раз.'
        );
      });
    },
    [setEstimatePresets, setError]
  );

  const deleteEmbeddedEstimatePreset = useCallback(
    (presetId: string) => {
      if (signedDocsLocked) return;
      const preset = estimatePresets.find((it) => it.id === presetId);
      if (!preset?.embeddedInPackage) return;
      removeEstimatePresetFromForm(presetId);
      trashEmbeddedEstimatePreset(presetId);
    },
    [signedDocsLocked, estimatePresets, removeEstimatePresetFromForm, trashEmbeddedEstimatePreset]
  );

  const estimateCreate = usePackageEstimateCreateModal({
    packageKind,
    target: { kind: 'package', locked: signedDocsLocked },
    form,
    linkedCrmCustomerId,
    estimatePresets,
    estimateGroups,
    contractEstimateObjectKey,
    lockedEstimatePresetIds,
    setEstimatePresets,
    setEstimateGroups,
    attachCreatedPreset: attachCreatedEstimatePreset,
    presetUpdated: estimatePresetEdited,
  });

  const { patchAddendumDocumentDate } = usePackageAddendumSlotActions({
    activeAddendumSlot,
    form,
    setForm,
    touchPackageData,
  });

  const addendumEditor = usePackageAddendumEditor({
    activeAddendumSlot,
    form,
    formRef,
    signedDocsLocked,
    isProductDirectionPackage,
    contractEstimateObjectKey: addendumEstimateObjectKey,
    estimateGroups,
    estimatePresets,
    attachableAddendumEstimatePresets,
    attachableAddendumExcludedEstimatePresets,
    addendumPresetsBlockedByObject,
    estimateUsageById,
    addendumPresetToAttach,
    setAddendumPresetToAttach,
    addendumExcludedPresetToAttach,
    setAddendumExcludedPresetToAttach,
    draggingAddendumEstimatePresetId,
    setDraggingAddendumEstimatePresetId,
    draggingAddendumExcludedEstimatePresetId,
    setDraggingAddendumExcludedEstimatePresetId,
    patchAddendumDocumentDate,
    setForm,
    setDirty,
    schedulePersistDebounced: schedulePersistPackageDebounced,
    touchPackageData,
    packageKind,
    linkedCrmCustomerId,
    lockedEstimatePresetIds,
    setEstimatePresets,
    setEstimateGroups,
    onPresetEdited: estimatePresetEdited,
    onTrashEmbeddedPreset: trashEmbeddedEstimatePreset,
  });

  const renderedDoc = usePackageRenderedDocument({
    activeTab,
    form,
    packageKind,
    estimatePresets,
    estimateGroups,
    windowsWorkOrderMarkupPercent,
    ceilingsWorkOrderCornerPrice,
    packageScopeId: packageId,
    templateOverrides,
    resolveTemplateHtml,
  });

  const handlePrint = () => {
    executePackageDocumentPrint({
      packageKind,
      activeTab,
      form,
      packageScopeId: packageId,
      renderedDoc,
      isProductDirectionPackage,
      estimateAppendixContractRef,
      selectedEstimateSections,
      directorName: form.executor.directorName,
      customerFullName: form.customer.fullName,
    });
  };

  const {
    headerContractNumberLabel,
    unsignedAddendumOrdinals,
    signedAddendumOrdinals,
    addendumTabAddDisabled,
    addendumTabAddTitle,
    headerContractConcludedDateLabel,
  } = usePackageEditorHeaderState({ form, packageFlowStatus });

  const { estimateMarkupSaving, onEstimatePresetMarkupChange } =
    usePackageEstimatePresetMarkupChange({
      signedDocsLocked,
      packageKind,
      productDirection: isProductDirectionPackage,
      estimatePresets,
      estimateGroups,
      lockedEstimatePresetIds,
      setEstimatePresets,
      setForm,
      formRef,
      schedulePersistDebounced: schedulePersistPackageDebounced,
      setDirty,
      setError,
    });

  const estimateTabHandlers = {
    ...usePackageEstimateTabHandlers({
      setForm,
      touchPackageData,
      setEstimatePresetToAttach,
      addEstimatePresetToForm,
      moveEstimatePresetInForm,
      removeEstimatePresetFromForm,
      updateContract,
    }),
    onDeleteEmbeddedPreset: deleteEmbeddedEstimatePreset,
    estimateMarkupSaving,
    onEstimatePresetMarkupChange,
  };

  const productSpecificationHandlers = usePackageProductSpecificationHandlers({
    setForm,
    touchPackageData,
    setError,
  });

  const {
    customerDataSectionExpanded,
    setCustomerDataSectionExpanded,
    executorDataSectionExpanded,
    setExecutorDataSectionExpanded,
    managerDataSectionExpanded,
    setManagerDataSectionExpanded,
    customerSectionCompletionPercent,
    executorSectionCompletionPercent,
    managerSectionCompletionPercent,
  } = usePackageDataTabSectionExpansion(form, linkedCrmCustomerId);

  const headerHubActions = usePackageEditorHeaderHubActions({
    setWorkOrdersHubPanelTab,
    setWorkOrdersHubOpen,
    setQuestionnairesHubPanelTab,
    setQuestionnairesHubOpen,
    setInvoicesHubOpen,
    setIsVersionsHistoryOpen,
    setCustomerShareOpen,
    setRemoteSigningOpen,
  });

  const { workOrdersListSurfaceProps, orderedVisibleTabs, tabContentProps, editorModalsProps } =
    usePackageDocumentEditorUiProps({
      tab: {
        form,
        setForm,
        touchPackageData,
        signedDocsLocked,
        isSuperAdmin,
        isProductDirectionPackage,
        packageKind,
        packageId,
        contractObjectBlockFieldClassName,
        updateContract,
        updateObject,
        applyExecutorProfile,
        applySignatoryProfile,
        executorProfiles,
        signatoryProfiles,
        contractDateFieldHelp,
        workPeriodFieldHelp,
        linkedCrmCustomerId,
        onCrmCustomerApplied: handleCrmCustomerApplied,
        onCrmCustomerLinkOnly: handleCrmCustomerLinkOnly,
        onCrmCustomerClear: handleCrmCustomerClear,
        onCrmError: setError,
        productContractCostBreakdown,
        customerSectionCompletionPercent,
        executorSectionCompletionPercent,
        managerSectionCompletionPercent,
        customerDataSectionExpanded,
        setCustomerDataSectionExpanded,
        executorDataSectionExpanded,
        setExecutorDataSectionExpanded,
        managerDataSectionExpanded,
        setManagerDataSectionExpanded,
        customerPhonesReadonlyDisplay,
        estimateAppendixContractRef,
        contractEstimateObjectKey,
        estimateAttachGroupKey,
        setEstimateAttachGroupKey,
        estimatePresetToAttach,
        setEstimatePresetToAttach,
        attachEstimatePickMeta,
        attachableForSelectedGroup,
        attachableEstimatePresets,
        attachBlockedByCrmMismatch,
        attachBlockedByDirectionMismatch,
        estimatePresets,
        estimateGroups,
        estimateUsageById,
        lockedEstimatePresetIds,
        draggingEstimatePresetId,
        setDraggingEstimatePresetId,
        selectedEstimateSections,
        contractDiscountPercentParsed,
        estimatePrintSheetRef,
        estimateCreate,
        estimateTabHandlers,
        finalEstimateRooms,
        finalEstimateTotalAmount: finalEstimateSummary.totalAmount,
        finalEstimateTotalAfterDiscount,
        productSpecificationHandlers,
      },
      modals: {
        packageId,
        packageKind,
        activeTab,
        form,
        dirty,
        questionnairesDirty,
        linkedCrmCustomerId,
        headerContractNumberLabel,
        headerContractConcludedDateLabel,
        unassignedInteractiveRowsCount,
        workOrdersHubOpen,
        workOrdersHubPanelTab,
        setWorkOrdersHubPanelTab,
        closeWorkOrdersHub,
        questionnairesHubOpen,
        questionnairesHubPanelTab,
        setQuestionnairesHubPanelTab,
        setQuestionnairesHubOpen,
        saveQuestionnaires,
        questionnairesSaving,
        packageHubOpen,
        setPackageHubOpen,
        handlePackageHubUpdated,
        getLiveFormForHub,
        getLivePersistOptionsForHub,
        invoicesHubOpen,
        setInvoicesHubOpen,
        setPaymentInvoiceCount,
        setError,
        customerShareOpen,
        setCustomerShareOpen,
        remoteSigningOpen,
        setRemoteSigningOpen,
        contractTemplatePresets,
        templateOverrides,
        selectedTemplateIds,
        isVersionsHistoryOpen,
        setIsVersionsHistoryOpen,
        packageVersions,
        versionsBusy,
        refreshPackageVersions,
        patchManagerQuestionnaire1,
        toggleManagerQuestionnaire1Traffic,
        toggleManagerQuestionnaire1WhyChosen,
        toggleManagerQuestionnaire1Need,
        patchPostWorkQuestionnaire2,
      },
      shell: {
        activeTab,
        activeAddendumSlot,
        packageKind,
        packageId,
        packageReadOnly,
        signedDocsLocked,
        contractConcluded,
        renderedDoc,
        unsignedAddendumOrdinals,
        isProductDirectionPackage,
        onOpenPackageHub: openPackageHub,
        addendumEditor,
        editorTabOrder,
        addendumSlotCount: form.addendumSlotCount,
      },
      workOrdersList: {
        error,
        workOrdersHubOpen,
        workOrdersHubPanelTab,
        setWorkOrdersHubPanelTab,
        closeWorkOrdersHub,
        workOrderHubContextValue,
        form,
        packageKind,
        unassignedInteractiveRowsCount,
        headerContractNumberLabel,
        headerContractConcludedDateLabel,
      },
    });

  const mainViewProps: PackageDocumentEditorMainViewProps = {
    workOrderHubContextValue,
    packageKind,
    loading,
    packageRefreshing,
    activeTab,
    headerContractNumberLabel,
    headerContractConcludedDateLabel,
    unsignedAddendumOrdinals,
    signedAddendumOrdinals,
    paymentInvoiceCount,
    unassignedInteractiveRowsCount,
    hasSignedSigningSessions,
    form,
    onOpenPackageHub: openPackageHub,
    onOpenInvoicesHub: headerHubActions.onOpenInvoicesHub,
    onOpenWorkOrdersHub: headerHubActions.onOpenWorkOrdersHub,
    onOpenQuestionnairesHub: headerHubActions.onOpenQuestionnairesHub,
    onOpenVersionsHistory: headerHubActions.onOpenVersionsHistory,
    onOpenCustomerShare: headerHubActions.onOpenCustomerShare,
    onOpenRemoteSigning: headerHubActions.onOpenRemoteSigning,
    onRefreshFromServer: refreshPackageFromServer,
    onPrint: handlePrint,
    packageFlowStatus,
    error,
    excelMessage,
    orderedVisibleTabs,
    signedDocsLocked,
    addendumTabAddDisabled,
    addendumTabAddTitle,
    setForm,
    setActiveTab,
    touchPackageData,
    onTabActivate: handleTabActivate,
    onTabDragStart: handleTabDragStart,
    onTabDragOver: handleTabDragOver,
    onTabDrop: handleTabDrop,
    tabContentProps,
    editorModalsProps,
  };

  return {
    loading,
    workOrdersHubListSurface,
    invoicesHubListSurface,
    questionnairesHubListSurface,
    workOrdersListSurfaceProps: {
      ...workOrdersListSurfaceProps,
      workOrdersHubOpen: workOrdersHubOpen && !loading,
    },
    invoicesListSurfaceProps: {
      loading,
      error,
      invoicesHubOpen,
      invoicesHubVisible: invoicesHubOpen && !loading,
      onCloseInvoicesHub: () => setInvoicesHubOpen(false),
      onAfterClose: onInvoicesHubListClose,
      onInvoicesChanged: onInvoicesHubListUpdated,
      packageId,
      packageKind,
      form,
      onError: (message: string) => setError(message),
      contractTemplatePresets,
      templateOverrides,
      selectedTemplateIds,
    },
    questionnairesListSurfaceProps: {
      loading,
      questionnairesHubOpen,
      questionnairesHubPanelTab,
      onQuestionnairesHubPanelTabChange: setQuestionnairesHubPanelTab,
      onCloseQuestionnairesHub: closeQuestionnairesHub,
      form,
      packageKind,
      linkedCrmCustomerId,
      headerContractNumberLabel,
      headerContractConcludedDateLabel,
      unsavedChanges: dirty || questionnairesDirty,
      saving: questionnairesSaving,
      onSaveQuestionnaires: saveQuestionnaires,
      onPatchManagerQuestionnaire1: patchManagerQuestionnaire1,
      onToggleManagerQuestionnaire1Traffic: toggleManagerQuestionnaire1Traffic,
      onToggleManagerQuestionnaire1WhyChosen: toggleManagerQuestionnaire1WhyChosen,
      onToggleManagerQuestionnaire1Need: toggleManagerQuestionnaire1Need,
      onPatchPostWorkQuestionnaire2: patchPostWorkQuestionnaire2,
    },
    mainViewProps,
  };
}
