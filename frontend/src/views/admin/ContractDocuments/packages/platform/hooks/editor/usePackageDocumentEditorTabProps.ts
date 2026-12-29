import { useMemo } from 'react';

import type {
  ContractEstimateGroup,
  ContractEstimatePreset,
  ContractSignatoryProfile,
  ExecutorRequisiteProfile,
} from '@/shared/api/admin-contract-document-packages';
import type { CrmCustomerDetail } from '@/shared/api/admin-crm';

import type { ProductContractCostBreakdown } from '../../../families/product-like/cost/productContractCostBreakdown';
import type { PackageDataTabProps } from '../../editor/dataTab/PackageDataTab';
import type { PackageEstimateTabProps } from '../../editor/estimateTab/PackageEstimateTab';
import type { PackageFinalEstimateTabProps } from '../../editor/tabs/PackageFinalEstimateTab';
import type { ProductSpecificationTabProps } from '../../editor/tabs/ProductSpecificationTab';
import type { EstimateEmbedSection } from '../../estimates/packageEstimateDocPrintEmbedHtml';
import type { PackageFormData } from '../../form/packageForm';
import type { usePackageEstimateAttachCatalog } from '../estimate/usePackageEstimateAttachCatalog';
import type { usePackageEstimateCreateModal } from '../estimate/usePackageEstimateCreateModal';
import type { usePackageEstimateTabHandlers } from '../estimate/usePackageEstimateTabHandlers';
import type { usePackageProductSpecificationHandlers } from '../product-spec/usePackageProductSpecificationHandlers';

type FieldHelp = { title: string; steps: readonly string[]; note?: string };

export type UsePackageDocumentEditorTabPropsOptions = {
  form: PackageFormData;
  setForm: React.Dispatch<React.SetStateAction<PackageFormData>>;
  touchPackageData: () => void;
  /** После подписания (или отказа) «Данные» и «Счёт-заказ»/«Смета» только для просмотра. */
  signedDocsLocked: boolean;
  isSuperAdmin: boolean;
  isProductDirectionPackage: boolean;
  packageKind: import('@/shared/api/admin-contract-document-packages').ContractDocumentPackageKind;
  /** Пакет, для которого открыто поле номера: свой номер/резерв не «занят» для себя. */
  packageId: string | null;
  contractObjectBlockFieldClassName: PackageDataTabProps['contractObjectBlockFieldClassName'];
  updateContract: PackageDataTabProps['updateContract'];
  updateObject: PackageDataTabProps['updateObject'];
  applyExecutorProfile: PackageDataTabProps['applyExecutorProfile'];
  applySignatoryProfile: PackageDataTabProps['applySignatoryProfile'];
  executorProfiles: ExecutorRequisiteProfile[];
  signatoryProfiles: ContractSignatoryProfile[];
  contractDateFieldHelp: FieldHelp;
  workPeriodFieldHelp: FieldHelp;
  linkedCrmCustomerId: string | null;
  onCrmCustomerApplied: (detail: CrmCustomerDetail) => void;
  /** Привязать карточку, не перезаписывая данные договора (флажок «Только привязать»). */
  onCrmCustomerLinkOnly?: (detail: CrmCustomerDetail) => void;
  onCrmCustomerClear: () => void;
  onCrmError: (text: string) => void;
  productContractCostBreakdown: ProductContractCostBreakdown | null;
  customerSectionCompletionPercent: number;
  executorSectionCompletionPercent: number;
  managerSectionCompletionPercent: number;
  customerDataSectionExpanded: boolean;
  setCustomerDataSectionExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  executorDataSectionExpanded: boolean;
  setExecutorDataSectionExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  managerDataSectionExpanded: boolean;
  setManagerDataSectionExpanded: React.Dispatch<React.SetStateAction<boolean>>;
  customerPhonesReadonlyDisplay: string;
  estimateAppendixContractRef: { num: string; date: string };
  contractEstimateObjectKey: string;
  estimateAttachGroupKey: string;
  setEstimateAttachGroupKey: React.Dispatch<React.SetStateAction<string>>;
  estimatePresetToAttach: string;
  setEstimatePresetToAttach: React.Dispatch<React.SetStateAction<string>>;
  attachEstimatePickMeta: ReturnType<
    typeof usePackageEstimateAttachCatalog
  >['attachEstimatePickMeta'];
  attachableForSelectedGroup: ContractEstimatePreset[];
  attachableEstimatePresets: ContractEstimatePreset[];
  attachBlockedByCrmMismatch: boolean;
  attachBlockedByDirectionMismatch: boolean;
  estimatePresets: ContractEstimatePreset[];
  /** Объекты расчётов — для наценки, наследуемой от объекта, на вкладке «Смета». */
  estimateGroups: ContractEstimateGroup[];
  estimateUsageById: ReturnType<typeof usePackageEstimateAttachCatalog>['estimateUsageById'];
  /** Расчёты подписанных договоров/Д/с: наценка только для просмотра. */
  lockedEstimatePresetIds: ReturnType<
    typeof usePackageEstimateAttachCatalog
  >['lockedEstimatePresetIds'];
  draggingEstimatePresetId: string | null;
  setDraggingEstimatePresetId: React.Dispatch<React.SetStateAction<string | null>>;
  selectedEstimateSections: EstimateEmbedSection[];
  contractDiscountPercentParsed: number;
  estimatePrintSheetRef: React.RefObject<HTMLElement | null>;
  /** Модалка создания небольшого расчёта прямо из вкладки «Счёт-заказ»/«Смета». */
  estimateCreate: ReturnType<typeof usePackageEstimateCreateModal>;
  estimateTabHandlers: ReturnType<typeof usePackageEstimateTabHandlers> &
    Pick<
      PackageEstimateTabProps,
      'estimateMarkupSaving' | 'onEstimatePresetMarkupChange' | 'onDeleteEmbeddedPreset'
    >;
  finalEstimateRooms: PackageFinalEstimateTabProps['rooms'];
  finalEstimateTotalAmount: number;
  finalEstimateTotalAfterDiscount: number;
  productSpecificationHandlers: ReturnType<typeof usePackageProductSpecificationHandlers>;
};

export function usePackageDocumentEditorTabProps({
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
  onCrmCustomerApplied,
  onCrmCustomerLinkOnly,
  onCrmCustomerClear,
  onCrmError,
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
  finalEstimateTotalAmount,
  finalEstimateTotalAfterDiscount,
  productSpecificationHandlers,
}: UsePackageDocumentEditorTabPropsOptions) {
  const dataTabProps = useMemo(
    (): PackageDataTabProps => ({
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
      onCrmCustomerApplied,
      onCrmCustomerLinkOnly,
      onCrmCustomerClear,
      onCrmError,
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
    }),
    [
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
      onCrmCustomerApplied,
      onCrmCustomerLinkOnly,
      onCrmCustomerClear,
      onCrmError,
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
    ]
  );

  const estimateTabProps = useMemo(
    (): PackageEstimateTabProps => ({
      packageId: packageId ?? '',
      form,
      signedDocsLocked,
      isProductDirectionPackage,
      linkedCrmCustomerId,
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
      ...estimateTabHandlers,
    }),
    [
      packageId,
      form,
      signedDocsLocked,
      isProductDirectionPackage,
      linkedCrmCustomerId,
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
    ]
  );

  const finalEstimateTabProps = useMemo(
    (): PackageFinalEstimateTabProps => ({
      contractNumberLabel: estimateAppendixContractRef.num,
      contractDateLabel: estimateAppendixContractRef.date,
      rooms: finalEstimateRooms,
      totalAmount: finalEstimateTotalAmount,
      totalAfterDiscount: finalEstimateTotalAfterDiscount,
      contractDiscountPercent: contractDiscountPercentParsed,
    }),
    [
      estimateAppendixContractRef.num,
      estimateAppendixContractRef.date,
      finalEstimateRooms,
      finalEstimateTotalAmount,
      finalEstimateTotalAfterDiscount,
      contractDiscountPercentParsed,
    ]
  );

  const specificationTabProps = useMemo(
    (): Omit<ProductSpecificationTabProps, 'packageKind' | 'packageId'> => ({
      contractNumberLabel: estimateAppendixContractRef.num,
      contractDateLabel: estimateAppendixContractRef.date,
      directorName: form.executor.directorName,
      customerFullName: form.customer.fullName,
      productSpecificationAmount: form.productSpecificationAmount,
      productSpecificationFileUrl: form.productSpecificationFileUrl,
      productSpecificationFileName: form.productSpecificationFileName,
      productSpecificationVersions: form.productSpecificationVersions,
      doorsSpecificationLines: form.doorsSpecificationLines,
      doorsSpecificationDiscountPercent: form.doorsSpecificationDiscountPercent,
      ceilingsSpecification: form.ceilingsSpecification,
      furnitureManufactureDocs: form.furniture.manufactureDocs,
      ...productSpecificationHandlers,
    }),
    [
      estimateAppendixContractRef.num,
      estimateAppendixContractRef.date,
      form.executor.directorName,
      form.customer.fullName,
      form.productSpecificationAmount,
      form.productSpecificationFileUrl,
      form.productSpecificationFileName,
      form.productSpecificationVersions,
      form.doorsSpecificationLines,
      form.doorsSpecificationDiscountPercent,
      form.ceilingsSpecification,
      form.furniture.manufactureDocs,
      productSpecificationHandlers,
    ]
  );

  return {
    dataTabProps,
    estimateTabProps,
    finalEstimateTabProps,
    specificationTabProps,
  };
}
