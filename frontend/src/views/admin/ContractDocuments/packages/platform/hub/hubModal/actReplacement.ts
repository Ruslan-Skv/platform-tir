import type {
  ContractActKind,
  ContractActReplacementGrants,
  ContractDocumentPackageKind,
} from '@/shared/api/admin-contract-document-packages';

import { parseContractDate } from '../../../../core/contractDateFormat';
import { isProductDirectionPackageKind } from '../../../config/productDirectionPackageKind';
import { formatPackagePipelineActDate } from './packageHubUtils';

/**
 * Замена актов договора, прикреплённых ошибочно (чистые функции): супер-админ
 * открывает замену акта по просьбе менеджера, после чего акт один раз заменяют.
 */

/** Прикреплённый к договору акт: вид, название, дата и файл. */
export type PackageAttachedActPhoto = {
  kind: ContractActKind;
  title: string;
  dateLabel: string;
  /** Дата акта для `<input type="date">` (ГГГГ-ММ-ДД); пусто — дата не распознана. */
  dateInput: string;
  src: string;
};

const ACT_TITLES: Record<ContractActKind, { nominative: string; genitive: string }> = {
  workStart: { nominative: 'Акт начала работ', genitive: 'акта начала работ' },
  contractClose: {
    nominative: 'Акт сдачи-приёмки',
    genitive: 'акта сдачи-приёмки',
  },
};

const PRODUCT_ACT_TITLES: Record<ContractActKind, { nominative: string; genitive: string }> = {
  workStart: ACT_TITLES.workStart,
  contractClose: { nominative: 'Акт приёмки-передачи', genitive: 'акта приёмки-передачи' },
};

function actTitles(kind: ContractActKind, packageKind: ContractDocumentPackageKind) {
  return isProductDirectionPackageKind(packageKind) ? PRODUCT_ACT_TITLES[kind] : ACT_TITLES[kind];
}

/** Название акта в списке прикреплённых — «Акт начала работ», «Акт сдачи-приёмки (закрытие договора)». */
export function packageActTitle(
  kind: ContractActKind,
  packageKind: ContractDocumentPackageKind
): string {
  return kind === 'contractClose' && !isProductDirectionPackageKind(packageKind)
    ? `${actTitles(kind, packageKind).nominative} (закрытие договора)`
    : actTitles(kind, packageKind).nominative;
}

/** Название акта для заголовка и кнопок замены — без уточнения в скобках. */
export function packageActShortTitle(
  kind: ContractActKind,
  packageKind: ContractDocumentPackageKind
): string {
  return actTitles(kind, packageKind).nominative;
}

/** Название акта в родительном падеже — «замена акта начала работ». */
export function packageActGenitiveTitle(
  kind: ContractActKind,
  packageKind: ContractDocumentPackageKind
): string {
  return actTitles(kind, packageKind).genitive;
}

function toDateInputValue(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

/** Дата акта для `<input type="date">`: читает ГГГГ-ММ-ДД, дд.мм.гггг и дд-мм-гггг; иначе поле пустое. */
export function packageActDateInputValue(raw: string | null | undefined): string {
  const parsed = parseContractDate(raw);
  return parsed ? toDateInputValue(parsed) : '';
}

/** Сегодня для `max` у поля даты акта (ГГГГ-ММ-ДД): акт не может быть подписан в будущем. */
export function packageActTodayInputValue(now: Date = new Date()): string {
  return toDateInputValue(now);
}

/** Акт подписан по ЭП: вместо фото — PDF с отметкой подписи из сессии ЭП, заменить его нельзя. */
export function isPackageActSignedByEp(src: string): boolean {
  return src.trim().split(/[?#]/)[0].toLowerCase().endsWith('.pdf');
}

/** Открытые разрешения из ответа API (нет колонки или старый ответ — разрешений нет). */
export function packageActReplacementGrants(raw: unknown): ContractActReplacementGrants {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return {};
  const grants: ContractActReplacementGrants = {};
  for (const kind of ['workStart', 'contractClose'] as const) {
    const grant = (raw as Record<string, unknown>)[kind];
    if (!grant || typeof grant !== 'object') continue;
    grants[kind] = grant as ContractActReplacementGrants[ContractActKind];
  }
  return grants;
}

export type PackageActReplacementState = 'replaceable' | 'unlockable' | 'locked';

/**
 * Что можно сделать с прикреплённым актом:
 * - `replaceable` — замена открыта супер-админом, акт можно заменить;
 * - `unlockable` — замена закрыта, супер-админ может её открыть;
 * - `locked` — заменить нельзя (акт подписан по ЭП: файл принадлежит подписи).
 */
export function packageActReplacementState(
  act: Pick<PackageAttachedActPhoto, 'kind' | 'src'>,
  grants: ContractActReplacementGrants
): PackageActReplacementState {
  if (isPackageActSignedByEp(act.src)) return 'locked';
  return grants[act.kind] ? 'replaceable' : 'unlockable';
}

/** Прикреплённые к форме акты в порядке этапов: начала работ (только «Ремонт»), затем сдачи-приёмки. */
export function packageAttachedActPhotos(
  input: {
    packageKind: ContractDocumentPackageKind;
    repairWorkStartActSignedAt: string;
    repairWorkStartActPhotoUrl: string;
    repairContractCloseActSignedAt: string;
    repairContractCloseActPhotoUrl: string;
  },
  publicUploadUrl: (path: string) => string
): PackageAttachedActPhoto[] {
  const items: PackageAttachedActPhoto[] = [];
  const workPhoto = input.repairWorkStartActPhotoUrl.trim();
  if (workPhoto) {
    items.push({
      kind: 'workStart',
      title: packageActTitle('workStart', input.packageKind),
      dateLabel: formatPackagePipelineActDate(input.repairWorkStartActSignedAt),
      dateInput: packageActDateInputValue(input.repairWorkStartActSignedAt),
      src: publicUploadUrl(workPhoto),
    });
  }
  const closePhoto = input.repairContractCloseActPhotoUrl.trim();
  if (closePhoto) {
    items.push({
      kind: 'contractClose',
      title: packageActTitle('contractClose', input.packageKind),
      dateLabel: formatPackagePipelineActDate(input.repairContractCloseActSignedAt),
      dateInput: packageActDateInputValue(input.repairContractCloseActSignedAt),
      src: publicUploadUrl(closePhoto),
    });
  }
  return items;
}
