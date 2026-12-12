import type {
  ContractCalcSettingsHistoryItem,
  ContractDocumentPackageKind,
} from '@/shared/api/admin-contract-document-packages';
import {
  getContractDocumentRepairWorkOrderSettings,
  getContractDocumentWorkOrderMarkupSettings,
  putContractDocumentRepairWorkOrderSettings,
  putContractDocumentWorkOrderMarkupSettings,
} from '@/shared/api/admin-contract-document-packages';

import { DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT } from '../../families/product-like/print/productWorkOrder';

export type MarkupSettingsKind = Extract<
  ContractDocumentPackageKind,
  'REPAIR' | 'WINDOWS' | 'DOORS' | 'BLINDS' | 'CEILINGS'
>;

export const MARKUP_SETTINGS_KINDS: MarkupSettingsKind[] = [
  'REPAIR',
  'WINDOWS',
  'DOORS',
  'BLINDS',
  'CEILINGS',
];

/**
 * Снимок настроек заказ-наряда направления (null — не задано): действующие сейчас значения
 * и история периодов. Значения действуют с момента: подписанный договор считается по значениям
 * на момент подписания, поэтому смена настроек не меняет заключённые договоры и зарплаты.
 */
export type MarkupKindSettingsSnapshot = {
  markupPercent: number | null;
  taxPercent: number | null;
  /** Стоимость одного угла в заказ-наряде потолков, ₽ (только CEILINGS); null — не задана. */
  cornerPrice: number | null;
  updatedAt: string | null;
  /** От новых к старым. */
  history: ContractCalcSettingsHistoryItem[];
};

type MarkupKindConfigEntry = {
  title: string;
  inputId: string;
  /** Дополнительное поле «Налог, %» (только «Ремонт»). */
  taxInputId?: string;
  /** Дополнительное поле «Углы, ₽» (только «Натяжные потолки»). */
  cornerPriceInputId?: string;
  fallbackPercent: number;
  load: () => Promise<MarkupKindSettingsSnapshot>;
  save: (body: {
    markupPercent: number;
    taxPercent: number | null;
    cornerPrice: number | null;
    /** «ГГГГ-ММ-ДД» — с начала будущего дня по Москве; нет — с момента сохранения. */
    applyFromDate?: string;
  }) => Promise<MarkupKindSettingsSnapshot>;
  saveOk: (res: MarkupKindSettingsSnapshot) => string;
  /** Значения периода текстом — для «Истории изменений». */
  describeHistoryItem: (item: ContractCalcSettingsHistoryItem) => string;
};

const EMPTY_HISTORY: ContractCalcSettingsHistoryItem[] = [];

function productKindConfig(
  kind: Exclude<MarkupSettingsKind, 'REPAIR'>,
  title: string,
  options?: { cornerPrice?: boolean }
): MarkupKindConfigEntry {
  const withCornerPrice = options?.cornerPrice === true;
  const describeValues = (markupPercent: number, cornerPrice: number | null) =>
    withCornerPrice
      ? `наценка ${markupPercent} %, углы ${
          cornerPrice != null ? `${cornerPrice} ₽` : 'не добавляются'
        }`
      : `наценка ${markupPercent} %`;
  return {
    title,
    inputId: `package_${kind.toLowerCase()}_work_order_markup`,
    ...(withCornerPrice ? { cornerPriceInputId: 'package_ceilings_work_order_corner_price' } : {}),
    fallbackPercent: DEFAULT_WINDOWS_WORK_ORDER_MARKUP_PERCENT,
    load: async () => {
      const res = await getContractDocumentWorkOrderMarkupSettings(kind);
      return {
        markupPercent: res.windowsWorkOrderMarkupPercent,
        taxPercent: null,
        cornerPrice: withCornerPrice ? (res.ceilingsWorkOrderCornerPrice ?? null) : null,
        updatedAt: res.updatedAt,
        history: res.history ?? EMPTY_HISTORY,
      };
    },
    save: async (body) => {
      const res = await putContractDocumentWorkOrderMarkupSettings({
        kind,
        windowsWorkOrderMarkupPercent: body.markupPercent,
        ...(withCornerPrice ? { ceilingsWorkOrderCornerPrice: body.cornerPrice } : {}),
        ...(body.applyFromDate ? { applyFromDate: body.applyFromDate } : {}),
      });
      return {
        markupPercent: res.windowsWorkOrderMarkupPercent,
        taxPercent: null,
        cornerPrice: withCornerPrice ? (res.ceilingsWorkOrderCornerPrice ?? null) : null,
        updatedAt: res.updatedAt,
        history: res.history ?? EMPTY_HISTORY,
      };
    },
    saveOk: (res) =>
      withCornerPrice
        ? `Наценка для «${title}» сохранена (${res.markupPercent} %). Углы: ${
            res.cornerPrice != null ? `${res.cornerPrice} ₽ за шт.` : 'строка не добавляется.'
          }`
        : `Наценка для «${title}» сохранена (${res.markupPercent} %).`,
    describeHistoryItem: (item) =>
      describeValues(item.windowsWorkOrderMarkupPercent, item.ceilingsWorkOrderCornerPrice),
  };
}

export const MARKUP_KIND_CONFIG: Record<MarkupSettingsKind, MarkupKindConfigEntry> = {
  REPAIR: {
    title: 'Ремонт',
    inputId: 'package_repair_work_order_markup',
    taxInputId: 'package_repair_work_order_tax',
    fallbackPercent: 0,
    load: async () => {
      const res = await getContractDocumentRepairWorkOrderSettings();
      return {
        markupPercent: res.markupPercent,
        taxPercent: res.taxPercent,
        cornerPrice: null,
        updatedAt: res.updatedAt,
        history: res.history ?? EMPTY_HISTORY,
      };
    },
    save: async (body) => {
      const res = await putContractDocumentRepairWorkOrderSettings({
        markupPercent: body.markupPercent,
        taxPercent: body.taxPercent ?? 0,
        ...(body.applyFromDate ? { applyFromDate: body.applyFromDate } : {}),
      });
      return {
        markupPercent: res.markupPercent,
        taxPercent: res.taxPercent,
        cornerPrice: null,
        updatedAt: res.updatedAt,
        history: res.history ?? EMPTY_HISTORY,
      };
    },
    saveOk: (res) =>
      `Наценка ${res.markupPercent} % и налог ${res.taxPercent ?? 0} % для «Ремонт» сохранены.`,
    describeHistoryItem: (item) =>
      `наценка ${item.repairWorkOrderMarkupPercent ?? 'из договора'} %, налог ${
        item.repairWorkOrderTaxPercent ?? 'из договора'
      } %`,
  },
  WINDOWS: productKindConfig('WINDOWS', 'Окна'),
  DOORS: productKindConfig('DOORS', 'Двери'),
  BLINDS: productKindConfig('BLINDS', 'Жалюзи'),
  CEILINGS: productKindConfig('CEILINGS', 'Натяжные потолки', { cornerPrice: true }),
};
