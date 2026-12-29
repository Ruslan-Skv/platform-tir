import { ESTIMATE_FROZEN_AT_KEY } from '../../../contract-document-signing/stage/package-estimate-freeze';
import { FROZEN_ESTIMATE_CONTRACT_FIELDS } from '../../../contract-document-signing/stage/signing-state-preservation';
import { extractEstimatePresetIds } from './contract-package-form-read';

/**
 * Повторное подписание после отмены (супер-админ). База — текущая форма: правки, внесённые
 * после отмены, сохраняются. Из снимка подписанного договора возвращается только то,
 * что сбросила отмена (`revertContractConclusionForm`): дата заключения, отметка оплаты
 * договора, фиксация осн. сметы с суммами и подписанные/оплаченные Д/с, не изменившиеся
 * с отмены. Изменённое Д/с и переприкреплённая смета остаются как есть — их подписывают
 * обычным способом.
 */

const ADDENDUM_SLOT_COUNT = 5;
const ADDENDUM_SIGNING_KEYS = ['status', 'signedAt', 'paidAt'] as const;

export type ReSignedFormDataResult =
  | { ok: true; formData: Record<string, unknown>; restored: string[] }
  | { ok: false; error: string };

function plainObject(raw: unknown): Record<string, unknown> | null {
  return raw && typeof raw === 'object' && !Array.isArray(raw)
    ? (raw as Record<string, unknown>)
    : null;
}

function trimmedString(value: unknown): string {
  return typeof value === 'string' ? value.trim() : '';
}

function contractDate(form: Record<string, unknown>): string {
  return trimmedString(plainObject(form.contract)?.date);
}

function addendumDocumentDate(form: Record<string, unknown>, index: number): string {
  const dates = form.addendumDocumentDates;
  return Array.isArray(dates) ? trimmedString(dates[index]) : '';
}

/** Одни и те же расчёты в осн. смете (порядок не важен). */
function sameEstimatePresets(
  current: Record<string, unknown>,
  signed: Record<string, unknown>,
): boolean {
  const normalize = (ids: string[]) => [...ids].sort().join('\n');
  return (
    normalize(extractEstimatePresetIds(current)) === normalize(extractEstimatePresetIds(signed))
  );
}

/** JSON с отсортированными ключами на всех уровнях — порядок полей не влияет на сравнение. */
function stableStringify(value: unknown): string {
  if (Array.isArray(value)) return `[${value.map(stableStringify).join(',')}]`;
  if (value && typeof value === 'object') {
    const entries = Object.entries(value as Record<string, unknown>)
      .filter(([, v]) => v !== undefined)
      .sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0));
    return `{${entries.map(([k, v]) => `${JSON.stringify(k)}:${stableStringify(v)}`).join(',')}}`;
  }
  return JSON.stringify(value);
}

/** Содержимое слота Д/с без признаков подписания/оплаты. */
function addendumSlotContent(slot: Record<string, unknown>): Record<string, unknown> {
  const content: Record<string, unknown> = {};
  for (const [key, value] of Object.entries(slot)) {
    if (!(ADDENDUM_SIGNING_KEYS as readonly string[]).includes(key)) content[key] = value;
  }
  return content;
}

export function buildReSignedFormData(
  currentFormData: unknown,
  signedFormData: unknown,
  options?: { now?: Date },
): ReSignedFormDataResult {
  const current = plainObject(currentFormData);
  const signed = plainObject(signedFormData);
  if (!current || !signed) {
    return { ok: false, error: 'Нет данных договора или снимка предыдущего подписания.' };
  }

  // Отмена дату заключения в поле не трогает: отличается — её изменили уже после отмены,
  // прежней датой такой договор подписывать нельзя.
  const signedDate = contractDate(signed);
  if (contractDate(current) !== signedDate) {
    return {
      ok: false,
      error: `Дата заключения изменена после отмены подписания. Верните прежнюю дату${
        signedDate ? ` («${signedDate}»)` : ''
      } на вкладке «Данные» или подпишите договор обычным способом.`,
    };
  }

  const formData: Record<string, unknown> = { ...current };
  const restored: string[] = [];

  // Дата заключения и отметка оплаты договора — как в подписанном договоре.
  formData.contractConcludedAt = signed.contractConcludedAt ?? '';
  formData.contractPaidAt = signed.contractPaidAt ?? '';
  restored.push('contractConcludedAt');

  // Фиксация осн. сметы: подписанный договор не пересобирается из расчётов.
  const signedFrozenAt = trimmedString(signed[ESTIMATE_FROZEN_AT_KEY]);
  formData[ESTIMATE_FROZEN_AT_KEY] = signedFrozenAt || (options?.now ?? new Date()).toISOString();

  // Осн. смета и суммы — как подписаны, пока расчёты не переприкрепляли: открытие договора
  // «в работе» пересчитывает их из расчётов, которые могли измениться после подписания.
  if (sameEstimatePresets(current, signed)) {
    if (plainObject(signed.estimate)) formData.estimate = signed.estimate;
    const signedContract = plainObject(signed.contract);
    const currentContract = plainObject(current.contract);
    if (signedContract && currentContract) {
      const contract = { ...currentContract };
      for (const field of FROZEN_ESTIMATE_CONTRACT_FIELDS) {
        if (field in signedContract) contract[field] = signedContract[field];
      }
      formData.contract = contract;
    }
    restored.push('estimate');
  }

  // Д/с, подписанные до отмены: содержимое и дата документа не менялись — возвращаем
  // подписание и оплату; правленое Д/с остаётся открытым.
  const signedSlots = Array.isArray(signed.addendumSlots) ? signed.addendumSlots : [];
  const currentSlots = Array.isArray(current.addendumSlots) ? [...current.addendumSlots] : [];
  let slotsChanged = false;
  for (let i = 0; i < ADDENDUM_SLOT_COUNT; i += 1) {
    const signedSlot = plainObject(signedSlots[i]);
    const currentSlot = plainObject(currentSlots[i]);
    if (!signedSlot || !currentSlot) continue;
    if (signedSlot.status !== 'SIGNED' && signedSlot.status !== 'PAID') continue;
    if ((trimmedString(currentSlot.status) || 'OPEN') !== 'OPEN') continue;
    if (addendumDocumentDate(current, i) !== addendumDocumentDate(signed, i)) continue;
    if (
      stableStringify(addendumSlotContent(signedSlot)) !==
      stableStringify(addendumSlotContent(currentSlot))
    ) {
      continue;
    }
    currentSlots[i] = {
      ...currentSlot,
      status: signedSlot.status,
      signedAt: signedSlot.signedAt ?? '',
      paidAt: signedSlot.paidAt ?? '',
    };
    slotsChanged = true;
    restored.push(`addendumSlots[${i}].status=${signedSlot.status}`);
  }
  if (slotsChanged) formData.addendumSlots = currentSlots;

  return { ok: true, formData, restored };
}
