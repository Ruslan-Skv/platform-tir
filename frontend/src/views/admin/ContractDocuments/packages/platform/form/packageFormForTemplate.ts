import type {
  ContractDocumentPackageKind,
  ContractEstimateGroup,
  ContractEstimatePreset,
} from '@/shared/api/admin-contract-document-packages';

import { amountToRussianWords } from '../../../core/amountToRussianWords';
import {
  type CompanyTemplateData,
  getCompanyTemplateData,
} from '../../../core/company-template-data';
import { todayContractDateDdMmYyyy } from '../../../core/contractDateFormat';
import { getPackageDirectionConfig } from '../../config';
import { isProductDirectionPackageKind } from '../../config/productDirectionPackageKind';
import {
  buildWindowsAddendumPrintHtml,
  windowsAddendumSlotHasAccountOrderContent,
  windowsAddendumSlotHasAnyPrintContent,
} from '../../families/product-like/addendum/addendumSpecification';
import { ceilingsCornersQtyByCeiling } from '../../families/product-like/ceilings/ceilingsSpecification';
import { productContractCostFieldsForTemplate } from '../../families/product-like/cost/productContractCostBreakdown';
import { buildWindowsWorkOrderAddendumForTemplate } from '../../families/product-like/print/productWorkOrder';
import { buildDoorsDeliveryNoteProductsHtml } from '../../families/product-like/specification/doorsSpecification';
import {
  readStoredEstimatePreviewGroupMode,
  readStoredPackageEstimatePreviewGroupMode,
} from '../estimates/estimatePreviewGrouping';
import {
  alignEstimateSectionsToSnapshot,
  buildEstimateDiscountTotalsBlockHtml,
  buildEstimateDocPrintEmbedHtml,
  buildEstimateDocPrintFooterHtml,
  buildEstimateSectionsFromPresetIds,
} from '../estimates/packageEstimateDocPrintEmbedHtml';
import { computePackagePayableBreakdown } from '../payments/packagePaymentTotals';
import {
  enrichPackageCustomerForTemplate,
  packageCustomerTemplateContextFromTab,
} from './customerTemplateFields';
import { buildEstimateRoomsHtmlFromSnapshot } from './estimateHtml';
import { resolveExecutorBankFields } from './executorBankFields';
import { buildPackageInvoiceTemplateExtras } from './invoiceTemplateFields';
import { formatMoneyWholePlain, roundMoneyStringToWhole } from './moneyWhole';
import {
  formatDiscountPercentForField,
  resolveAddendumSlotDiscount,
  resolveContractDiscount,
} from './packageContractDiscount';
import type {
  PackageContractBlock,
  PackageEstimateBlock,
  PackageExecutorBlock,
  PackageFormData,
  PackageWorkOrderBlock,
} from './types';
import {
  appendCeilingsCornersWorkOrderRoom,
  buildWorkOrderRoomsHtmlFromComputed,
  buildWorkOrderRoomsHtmlFromSnapshot,
  formatMoney,
  resolveWorkOrderComputedForTemplate,
  toPercentValue,
} from './workOrderHtml';

function applyFurnitureActiveDocLegToForm(
  form: PackageFormData,
  packageKind: ContractDocumentPackageKind | undefined
): PackageFormData {
  if (packageKind !== 'FURNITURE') return form;
  const furniture = form.furniture;
  if (!furniture) return form;

  const legId = furniture.activeDocLeg;
  const leg =
    legId === 'montage'
      ? furniture.montage?.enabled
        ? furniture.montage
        : null
      : legId === 'appliances'
        ? furniture.appliances?.enabled
          ? furniture.appliances
          : null
        : furniture.manufacture;
  if (!leg) return form;

  return {
    ...form,
    contract: {
      ...form.contract,
      number: leg.contract.number || form.contract.number,
      totalAmount: leg.contract.totalAmount || form.contract.totalAmount,
      recommendedPrepayment:
        leg.contract.recommendedPrepayment || form.contract.recommendedPrepayment,
      prepaymentAmount: leg.contract.prepaymentAmount || form.contract.prepaymentAmount,
      paymentBasis: leg.contract.paymentBasis || form.contract.paymentBasis,
      workPeriod: leg.contract.workPeriod || form.contract.workPeriod,
    },
    executor: {
      ...form.executor,
      ...leg.executor,
    },
  };
}

/** Данные для подстановки в HTML: добавляет вычисляемое поле `executor.innKppRegLine`. */
export function packageFormForTemplate(
  form: PackageFormData,
  options?: {
    templateTab?: string;
    estimatePresets?: ContractEstimatePreset[];
    estimateGroups?: ContractEstimateGroup[];
    packageKind?: ContractDocumentPackageKind;
    windowsWorkOrderMarkupPercent?: number;
    /** Стоимость одного угла в заказ-наряде потолков, ₽; null — не задана, блок «Углы» не добавляется. */
    ceilingsWorkOrderCornerPrice?: number | null;
    /**
     * Договор пакета: вариант отображения сметы («первично по помещениям/категориям»)
     * берётся из настройки этого договора, иначе — общая (раздел «Расчёты»).
     */
    packageScopeId?: string;
  }
): PackageFormData & {
  meta: { currentDate: string };
  /** Профиль компании — для плейсхолдеров {{company.*}} (сайт, почта, город). */
  company: CompanyTemplateData;
  contract: PackageContractBlock & {
    grandTotalAmount: string;
    grandTotalAmountWords: string;
    contractCost: string;
    productsCost: string;
    worksCost: string;
  };
  executor: PackageExecutorBlock & { innKppRegLine: string };
  estimate: PackageEstimateBlock & {
    total: string;
    rooms: string;
    roomsHtml: string;
    roomsCount: string;
    linesCount: string;
  };
  workOrder: PackageWorkOrderBlock & {
    showLineAmounts: boolean;
    roomsHtml: string;
    categoryTotalsHtml: string;
    totalBeforeDeductions: string;
    taxPercentNormalized: string;
    markupPercentNormalized: string;
    taxAmount: string;
    markupAmount: string;
    totalReduction: string;
    totalAfterDeductions: string;
    roomsCount: string;
    linesCount: string;
  };
  workOrderAddendum?: {
    slotNumber: string;
    roomsHtml: string;
    categoryTotalsHtml: string;
    totalAfterDeductions: string;
  };
  addendum?: {
    headerMain: string;
    headerSub: string;
    /** Склейка для старых шаблонов с одним плейсхолдером. */
    headerTitle: string;
    documentDate: string;
    /** Доп. класс на `.docPrint` (напр. компактная печать для «Окна»). */
    printDocClass: string;
    roomsHtml: string;
    workPeriodIncreaseSentence: string;
    /** Абзац про увеличение срока или пустая строка (без плейсхолдера «__________»). */
    workPeriodIncreaseHtml: string;
  };
  /** Накладная «Двери»: таблица изделий из спецификации. */
  deliveryNote?: {
    productsHtml: string;
  };
} {
  const estimateGroupsForTpl = options?.estimateGroups ?? [];
  form = applyFurnitureActiveDocLegToForm(form, options?.packageKind);
  const { executor } = form;
  const { estimate } = form;
  const isIp = executor.executorKind === 'ENTREPRENEUR';
  const innKppRegLine = isIp
    ? [
        executor.inn ? `ИНН ${executor.inn}` : '',
        executor.ogrnip ? `ОГРНИП ${executor.ogrnip}` : '',
      ]
        .filter(Boolean)
        .join(', ')
    : [
        executor.inn ? `ИНН ${executor.inn}` : '',
        executor.kpp ? `КПП ${executor.kpp}` : '',
        executor.ogrn ? `ОГРН ${executor.ogrn}` : '',
      ]
        .filter(Boolean)
        .join(', ');

  const snapshot = estimate.snapshot;
  const totalValue = snapshot?.total ?? 0;
  const total = totalValue > 0 ? formatMoneyWholePlain(totalValue) : '';
  const roomsCount = String(snapshot?.rooms.length ?? 0);
  const linesCount = String(snapshot?.rooms.reduce((sum, room) => sum + room.lines.length, 0) ?? 0);
  const rooms = snapshot
    ? snapshot.rooms
        .map((room, roomIndex) => {
          const roomHeader = `${roomIndex + 1}. ${room.name} — ${formatMoneyWholePlain(room.total)}`;
          const roomLines = room.lines.map(
            (line) =>
              `- ${line.name}: ${line.quantity} ${line.unit} × ${formatMoneyWholePlain(
                line.price
              )} = ${formatMoneyWholePlain(line.amount)}`
          );
          return [roomHeader, ...roomLines].join('\n');
        })
        .join('\n\n')
    : '';

  const roomsHtml = buildEstimateRoomsHtmlFromSnapshot(
    snapshot,
    form.contract.discountPercent,
    resolveContractDiscount(form).amountRub
  );

  const prepaymentRaw = form.contract.prepaymentAmount.trim();
  /** Сумма оплаты в печати ПКО — целыми рублями, как остальные суммы документов пакета. */
  const prepaymentAmountForPrint =
    options?.templateTab === 'cashOrder' ? roundMoneyStringToWhole(prepaymentRaw) : prepaymentRaw;
  const prepaymentAmountWords = prepaymentRaw ? amountToRussianWords(prepaymentAmountForPrint) : '';

  const { grandTotalRub } = computePackagePayableBreakdown(form);
  const grandTotalAmount =
    grandTotalRub != null && Number.isFinite(grandTotalRub)
      ? formatMoneyWholePlain(grandTotalRub)
      : '';
  const grandTotalAmountWords = grandTotalAmount ? amountToRussianWords(grandTotalAmount) : '';

  const addendumTabMatch =
    options?.templateTab && /^(?:addendum|workOrderAddendum)([1-5])$/.exec(options.templateTab);
  const addendumSlot = addendumTabMatch ? Number(addendumTabMatch[1]) : null;
  const addendumSlotSnap =
    addendumSlot !== null && addendumSlot >= 1 && addendumSlot <= 5
      ? (form.addendumSlots[addendumSlot - 1]?.snapshot ?? null)
      : null;
  const addendumSlotIdx =
    addendumSlot !== null && addendumSlot >= 1 && addendumSlot <= 5 ? addendumSlot - 1 : null;
  const addendumPresetIds =
    addendumSlotIdx !== null ? form.addendumSlots[addendumSlotIdx]?.selectedPresetIds : undefined;
  const addendumSections = buildEstimateSectionsFromPresetIds(
    addendumPresetIds,
    options?.estimatePresets ?? [],
    estimateGroupsForTpl
  );
  const addendumExcludedPresetIds =
    addendumSlotIdx !== null
      ? form.addendumSlots[addendumSlotIdx]?.excludedSelectedPresetIds
      : undefined;
  const addendumExcludedSections = buildEstimateSectionsFromPresetIds(
    addendumExcludedPresetIds,
    options?.estimatePresets ?? [],
    estimateGroupsForTpl
  );
  const addendumExcludedSnap =
    addendumSlot !== null && addendumSlot >= 1 && addendumSlot <= 5
      ? (form.addendumSlots[addendumSlot - 1]?.excludedSnapshot ?? null)
      : null;
  const addendumSlotForPrint =
    addendumSlotIdx !== null ? form.addendumSlots[addendumSlotIdx] : undefined;
  // Заказ-наряд: секции расчётов дают только разбивку по категориям — и лишь при совпадении
  // структуры с сохранённым снимком (суммы всегда считаются из снимка).
  const addendumSectionsForWorkOrder = addendumSlotSnap
    ? alignEstimateSectionsToSnapshot(addendumSections, addendumSlotSnap)
    : [];
  const addendumExcludedSectionsForWorkOrder = addendumExcludedSnap
    ? alignEstimateSectionsToSnapshot(addendumExcludedSections, addendumExcludedSnap)
    : [];
  const resolveEstimateGroupMode = () =>
    options?.packageScopeId
      ? readStoredPackageEstimatePreviewGroupMode(options.packageScopeId)
      : readStoredEstimatePreviewGroupMode();

  const buildAddendumEstimateRoomsHtml = () => {
    if (!addendumSlotSnap && !addendumExcludedSnap) return '';
    const groupMode = resolveEstimateGroupMode();
    const additionalHtml = addendumSlotSnap
      ? buildEstimateDocPrintEmbedHtml({
          sections: addendumSections,
          snapshot: addendumSlotSnap,
          directorName: form.executor.directorName,
          customerFullName: form.customer.fullName,
          includeFooter: false,
          includeTotals: false,
          groupMode,
        })
      : '';
    const excludedHtml = addendumExcludedSnap
      ? buildEstimateDocPrintEmbedHtml({
          sections: addendumExcludedSections,
          snapshot: addendumExcludedSnap,
          directorName: form.executor.directorName,
          customerFullName: form.customer.fullName,
          includeFooter: false,
          includeTotals: false,
          groupMode,
        })
      : '';
    const additionalTotal = addendumSlotSnap?.total ?? 0;
    const excludedTotal = addendumExcludedSnap?.total ?? 0;
    const summaryTotal = additionalTotal - excludedTotal;
    const sectionsHtml: string[] = [];
    if (additionalHtml) {
      sectionsHtml.push(
        `<section><h2 class="packageAddendumEstimateHeading">Смета дополнительных ремонтно-отделочных работ</h2>${additionalHtml}</section>`
      );
    }
    if (excludedHtml) {
      sectionsHtml.push(
        `<section><h2 class="packageAddendumEstimateHeading">Непроводимые ремонтно-отделочные работы</h2>${excludedHtml}</section>`
      );
    }
    if (sectionsHtml.length === 0) return '';
    // Скидка Д/с замещает договорную: свою показываем подписью «по Д/с №…».
    const slotDiscount =
      addendumSlotIdx !== null ? resolveAddendumSlotDiscount(form, addendumSlotIdx) : null;
    const totalsAndFooterHtml = `<div class="estimateA4DocPrintEmbed">${buildEstimateDiscountTotalsBlockHtml(
      {
        grossTotal: summaryTotal,
        contractDiscountPercent:
          slotDiscount && slotDiscount.percent > 0
            ? formatDiscountPercentForField(slotDiscount.percent)
            : form.contract.discountPercent,
        discountAmountRub: slotDiscount?.amountRub ?? null,
        discountLabel: slotDiscount?.overridesContract
          ? `Скидка по Д/с №${addendumSlot ?? ''}`
          : undefined,
      }
    )}${buildEstimateDocPrintFooterHtml({
      directorName: form.executor.directorName,
      customerFullName: form.customer.fullName,
    })}</div>`;
    return [...sectionsHtml, totalsAndFooterHtml].join('');
  };
  const buildWindowsAddendumRoomsHtml = () => {
    if (!addendumSlotForPrint || !windowsAddendumSlotHasAnyPrintContent(addendumSlotForPrint)) {
      return '';
    }
    const groupMode = resolveEstimateGroupMode();
    const additionalHtml = addendumSlotSnap
      ? buildEstimateDocPrintEmbedHtml({
          sections: addendumSections,
          snapshot: addendumSlotSnap,
          directorName: form.executor.directorName,
          customerFullName: form.customer.fullName,
          includeFooter: false,
          includeTotals: false,
          groupMode,
        })
      : '';
    const excludedHtml = addendumExcludedSnap
      ? buildEstimateDocPrintEmbedHtml({
          sections: addendumExcludedSections,
          snapshot: addendumExcludedSnap,
          directorName: form.executor.directorName,
          customerFullName: form.customer.fullName,
          includeFooter: false,
          includeTotals: false,
          groupMode,
        })
      : '';
    return buildWindowsAddendumPrintHtml({
      slot: addendumSlotForPrint,
      additionalEmbedHtml: additionalHtml,
      excludedEmbedHtml: excludedHtml,
      accountAdditionalTotal: addendumSlotSnap?.total ?? 0,
      accountExcludedTotal: addendumExcludedSnap?.total ?? 0,
      contractDiscountPercent: form.contract.discountPercent,
      directorName: form.executor.directorName,
      customerFullName: form.customer.fullName,
    });
  };
  const addendumRoomsHtml =
    addendumSlot && isProductDirectionPackageKind(options?.packageKind)
      ? buildWindowsAddendumRoomsHtml()
      : addendumSlot
        ? buildAddendumEstimateRoomsHtml()
        : '';
  const addendumForTemplate =
    addendumSlot !== null && Number.isFinite(addendumSlot) && addendumSlot >= 1 && addendumSlot <= 5
      ? (() => {
          const headerMain = `Дополнительное соглашение №${addendumSlot}`;
          const contractRef = `№ ${form.contract.number.trim()} от ${form.contract.date.trim()}`;
          const headerSub = isProductDirectionPackageKind(options?.packageKind)
            ? `к Договору подряда (с элементами купли-продажи) ${contractRef}`
            : `к договору на проведение ремонтно-отделочных работ с использованием материалов заказчика ${contractRef}`;
          const increaseRaw =
            form.addendumSlots[addendumSlot - 1]?.workPeriodIncreaseDays?.trim() ?? '';
          const increaseDays = Number.parseInt(increaseRaw, 10);
          const workPeriodIncreaseSentence =
            Number.isFinite(increaseDays) && increaseDays > 0
              ? `В связи с увеличением объема работ, срок по договору увеличивается на ${increaseDays} рабочих дней.`
              : '';
          const workPeriodIncreaseHtml = workPeriodIncreaseSentence
            ? `<p style="margin: 10pt 0 0;">${workPeriodIncreaseSentence}</p>`
            : '';
          return {
            headerMain,
            headerSub,
            headerTitle: `${headerMain} ${headerSub}`,
            documentDate: form.addendumDocumentDates[addendumSlot - 1] ?? '',
            printDocClass: isProductDirectionPackageKind(options?.packageKind)
              ? ' windowsAddendumPrintCompactDoc'
              : '',
            roomsHtml: addendumRoomsHtml,
            workPeriodIncreaseSentence,
            workPeriodIncreaseHtml,
          };
        })()
      : undefined;
  const workOrderComputedBase = resolveWorkOrderComputedForTemplate(
    form.estimate.snapshot,
    form,
    options
  );
  /** Потолки: строки «Углы» по помещениям (i-й потолок спецификации ↔ i-е помещение) — только основной заказ-наряд, не Д/с. */
  const ceilingsCornerPrice =
    options?.packageKind === 'CEILINGS' ? (options.ceilingsWorkOrderCornerPrice ?? null) : null;
  const workOrderComputed =
    ceilingsCornerPrice != null && ceilingsCornerPrice > 0
      ? appendCeilingsCornersWorkOrderRoom(
          workOrderComputedBase,
          ceilingsCornersQtyByCeiling(form.ceilingsSpecification),
          ceilingsCornerPrice
        )
      : workOrderComputedBase;
  const workOrderSections = form.estimate.snapshot
    ? alignEstimateSectionsToSnapshot(
        buildEstimateSectionsFromPresetIds(
          form.estimate.selectedPresetIds,
          options?.estimatePresets ?? [],
          estimateGroupsForTpl
        ),
        form.estimate.snapshot
      )
    : [];
  const workOrderAddendumForTemplate =
    addendumSlot !== null && Number.isFinite(addendumSlot) && addendumSlot >= 1 && addendumSlot <= 5
      ? (() => {
          const slotIdx = addendumSlot - 1;
          const slot = form.addendumSlots[slotIdx];
          // Скидка Д/с замещает договорную в заказ-наряде по этому Д/с.
          const slotDiscountPercent = resolveAddendumSlotDiscount(form, slotIdx).percent;
          const slotDiscountPercentRaw = formatDiscountPercentForField(slotDiscountPercent);
          if (isProductDirectionPackageKind(options?.packageKind)) {
            if (!slot || !windowsAddendumSlotHasAccountOrderContent(slot)) {
              return {
                slotNumber: String(addendumSlot),
                roomsHtml: '',
                categoryTotalsHtml: '',
                totalAfterDeductions: formatMoney(0),
              };
            }
            const showLineAmounts = form.workOrder.showLineAmounts;
            const additionalComputed = addendumSlotSnap
              ? resolveWorkOrderComputedForTemplate(addendumSlotSnap, form, {
                  ...options,
                  discountPercentOverride: slotDiscountPercentRaw,
                })
              : null;
            const excludedComputed = addendumExcludedSnap
              ? resolveWorkOrderComputedForTemplate(addendumExcludedSnap, form, {
                  ...options,
                  discountPercentOverride: slotDiscountPercentRaw,
                })
              : null;
            const additionalRoomsHtml =
              additionalComputed && additionalComputed.rooms.length > 0
                ? buildWorkOrderRoomsHtmlFromComputed(
                    additionalComputed,
                    addendumSectionsForWorkOrder,
                    showLineAmounts
                  )
                : '';
            const excludedRoomsHtml =
              excludedComputed && excludedComputed.rooms.length > 0
                ? buildWorkOrderRoomsHtmlFromComputed(
                    excludedComputed,
                    addendumExcludedSectionsForWorkOrder,
                    showLineAmounts
                  )
                : '';
            return buildWindowsWorkOrderAddendumForTemplate({
              slotNumber: addendumSlot,
              additionalRoomsHtml,
              excludedRoomsHtml,
              additionalAdjustedTotal: additionalComputed?.adjustedTotal ?? 0,
              excludedAdjustedTotal: excludedComputed?.adjustedTotal ?? 0,
              formatMoney,
            });
          }
          const workOrderAddendumComputed = resolveWorkOrderComputedForTemplate(
            slot?.snapshot ?? null,
            form,
            { ...options, discountPercentOverride: slotDiscountPercentRaw }
          );
          const workOrderAddendumSections = buildEstimateSectionsFromPresetIds(
            slot?.selectedPresetIds ?? [],
            options?.estimatePresets ?? [],
            estimateGroupsForTpl
          );
          const workOrderAddendumRoomsHtml = workOrderAddendumComputed
            ? buildWorkOrderRoomsHtmlFromSnapshot(
                slot?.snapshot ?? null,
                form.workOrder.taxPercent,
                form.workOrder.markupPercent,
                form.workOrder.gradeIncreasePercent,
                slotDiscountPercentRaw,
                slot?.snapshot
                  ? alignEstimateSectionsToSnapshot(workOrderAddendumSections, slot.snapshot)
                  : [],
                form.workOrder.showLineAmounts,
                workOrderAddendumComputed
              )
            : '';
          return {
            slotNumber: String(addendumSlot),
            roomsHtml: workOrderAddendumRoomsHtml,
            categoryTotalsHtml: '',
            totalAfterDeductions: formatMoney(workOrderAddendumComputed?.adjustedTotal ?? 0),
          };
        })()
      : undefined;

  const customerContext = packageCustomerTemplateContextFromTab(options?.templateTab);
  const customerForTemplate = enrichPackageCustomerForTemplate(form.customer, customerContext);

  const bankResolved = resolveExecutorBankFields(executor);
  const executorForTemplate = {
    ...executor,
    innKppRegLine,
    bankDetails: bankResolved.bankDetailsComposed || executor.bankDetails,
    bankName: bankResolved.bankName,
    bankBik: bankResolved.bankBik,
    bankCorrAccount: bankResolved.bankCorrAccountDisplay,
    bankSettlementAccount: bankResolved.bankSettlementAccountDisplay,
  };

  const isPaymentInvoiceTab = options?.templateTab === 'paymentInvoice';
  const invoiceExtras = isPaymentInvoiceTab
    ? buildPackageInvoiceTemplateExtras(executorForTemplate, form.customer, {
        invoiceNumber: form.contract.invoiceNumber,
        prepaymentDate: form.contract.prepaymentDate,
        prepaymentAmount: form.contract.prepaymentAmount,
        prepaymentAmountWords,
      })
    : null;

  const contractCostFields = productContractCostFieldsForTemplate(form);

  const deliveryNoteForTemplate =
    options?.packageKind && getPackageDirectionConfig(options.packageKind).deliveryNoteTabVisible
      ? {
          productsHtml: buildDoorsDeliveryNoteProductsHtml(
            form.doorsSpecificationLines,
            options.packageKind
          ),
        }
      : undefined;

  /** Итог договора в печати — целыми рублями (в т.ч. для старых пакетов с копейками в поле). */
  const contractTotalAmountForPrint = roundMoneyStringToWhole(form.contract.totalAmount);
  const contractTotalAmountWordsForPrint = contractTotalAmountForPrint
    ? amountToRussianWords(contractTotalAmountForPrint)
    : form.contract.totalAmountWords;

  const contractDiscount = resolveContractDiscount(form);
  const contractForTemplate = {
    ...form.contract,
    prepaymentAmount: prepaymentAmountForPrint,
    totalAmount: contractTotalAmountForPrint,
    totalAmountWords: contractTotalAmountWordsForPrint,
    prepaymentAmountWords,
    grandTotalAmount,
    grandTotalAmountWords,
    contractCost: contractCostFields.contractCost,
    productsCost: contractCostFields.productsCost,
    worksCost: contractCostFields.worksCost,
    /** Скидка в рублях для шаблона `{{contract.discountAmountRub}}` (только режим «руб.»). */
    discountAmountRub:
      contractDiscount.mode === 'AMOUNT' && contractDiscount.amountRub != null
        ? formatMoneyWholePlain(contractDiscount.amountRub)
        : '',
    ...(invoiceExtras
      ? {
          prepaymentAmountFormatted: invoiceExtras.prepaymentAmountFormatted,
          prepaymentAmountWordsInvoice: invoiceExtras.prepaymentAmountWordsInvoice,
          invoiceTitleLine: invoiceExtras.invoiceTitleLine,
        }
      : {}),
  };

  const customerWithInvoice =
    invoiceExtras != null
      ? { ...customerForTemplate, buyerLine: invoiceExtras.buyerLine }
      : customerForTemplate;

  return {
    ...form,
    customer: customerWithInvoice,
    ...(addendumForTemplate ? { addendum: addendumForTemplate } : {}),
    ...(workOrderAddendumForTemplate ? { workOrderAddendum: workOrderAddendumForTemplate } : {}),
    ...(deliveryNoteForTemplate ? { deliveryNote: deliveryNoteForTemplate } : {}),
    meta: {
      /** Текущая календарная дата в формате дд.мм.гггг (момент предпросмотра/печати). Шаблон: `{{meta.currentDate}}`. */
      currentDate: todayContractDateDdMmYyyy(),
    },
    company: getCompanyTemplateData(),
    /** Плейсхолдеры: {{furniture.manufactureNumber}} / {{furniture.montageNumber}} / {{furniture.appliancesNumber}}. */
    furniture: {
      ...form.furniture,
      manufactureNumber: form.furniture?.manufacture?.contract?.number ?? '',
      montageNumber: form.furniture?.montage?.contract?.number ?? '',
      appliancesNumber: form.furniture?.appliances?.contract?.number ?? '',
    } as PackageFormData['furniture'] & {
      manufactureNumber: string;
      montageNumber: string;
      appliancesNumber: string;
    },
    contract: contractForTemplate,
    executor: {
      ...executorForTemplate,
      ...(invoiceExtras
        ? {
            supplierLine: invoiceExtras.supplierLine,
            buyerLine: invoiceExtras.buyerLine,
            bankName: invoiceExtras.bankName,
            bankBik: invoiceExtras.bankBik,
            bankCorrAccount: invoiceExtras.bankCorrAccount,
            bankSettlementAccount: invoiceExtras.bankSettlementAccount,
          }
        : {}),
    },
    estimate: {
      ...estimate,
      total,
      rooms,
      roomsHtml,
      roomsCount,
      linesCount,
    },
    workOrder: {
      ...form.workOrder,
      roomsHtml: buildWorkOrderRoomsHtmlFromSnapshot(
        form.estimate.snapshot,
        form.workOrder.taxPercent,
        form.workOrder.markupPercent,
        form.workOrder.gradeIncreasePercent,
        form.contract.discountPercent,
        workOrderSections,
        form.workOrder.showLineAmounts,
        workOrderComputed
      ),
      categoryTotalsHtml: '',
      showLineAmounts: form.workOrder.showLineAmounts,
      totalBeforeDeductions: formatMoney(workOrderComputed.originalTotal),
      taxPercentNormalized: toPercentValue(form.workOrder.taxPercent),
      markupPercentNormalized: toPercentValue(form.workOrder.markupPercent),
      taxAmount: formatMoney(workOrderComputed.taxAmount),
      markupAmount: formatMoney(workOrderComputed.markupAmount),
      totalReduction: formatMoney(workOrderComputed.reductionAmount),
      totalAfterDeductions: formatMoney(workOrderComputed.adjustedTotal),
      roomsCount: String(workOrderComputed.rooms.length),
      linesCount: String(workOrderComputed.rooms.reduce((sum, room) => sum + room.lines.length, 0)),
      gradeIncreasePercent: workOrderComputed.gradeIncreasePercent,
    },
  };
}
