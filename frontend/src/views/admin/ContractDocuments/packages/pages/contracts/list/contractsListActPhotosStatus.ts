import type { ContractDocumentPackageKind } from '@/shared/api/admin-contract-document-packages';

import actPhotosStyles from '../../../../styles/act-photos-attached.module.css';
import { isProductDirectionPackageKind } from '../../../config/productDirectionPackageKind';
import type { ContractsListActPhotoItem } from './contractsListActPhotos';

/**
 * Загруженность фото актов договора: 'full' — все акты направления загружены,
 * 'partial' — только один из двух, null — актов нет.
 *
 * У товарных направлений (Окна, Двери, Жалюзи, Потолки) есть только
 * «Акт сдачи-приёмки», поэтому для них жёлтого («частично») не бывает:
 * акт загружен — зелёный, не загружен — неокрашенная иконка.
 */
export type ContractsListActPhotosAttach = 'full' | 'partial' | null;

export type ContractsListActPhotosAttachInfo = {
  status: ContractsListActPhotosAttach;
  /** В направлении есть «Акт начала работ» (Ремонт/Мебель; товарные — нет). */
  hasWorkStartAct: boolean;
  /** Фото «Акта начала работ» (только направления с двумя актами). */
  workStartAttached: boolean;
  /** Фото «Акта сдачи-приёмки». */
  contractCloseAttached: boolean;
};

export function getContractsListActPhotosAttachInfo(
  items: ContractsListActPhotoItem[],
  packageKind: ContractDocumentPackageKind | undefined | null
): ContractsListActPhotosAttachInfo {
  // Товарные направления подписывают только «Акт сдачи-приёмки».
  const hasWorkStartAct = !isProductDirectionPackageKind(packageKind);
  const workStartAttached = hasWorkStartAct && items.some((it) => it.key === 'work-start');
  const contractCloseAttached = items.some((it) => it.key === 'contract-close');
  const status: ContractsListActPhotosAttach = hasWorkStartAct
    ? workStartAttached && contractCloseAttached
      ? 'full'
      : workStartAttached || contractCloseAttached
        ? 'partial'
        : null
    : // Единственный акт направления загружен — уже «полностью».
      contractCloseAttached
      ? 'full'
      : null;
  return { status, hasWorkStartAct, workStartAttached, contractCloseAttached };
}

/** Класс фона иконки «Фото актов»: зелёный — все акты направления, жёлтый — один из двух. */
export function contractsListActPhotosAttachClassName(
  status: ContractsListActPhotosAttach
): string | undefined {
  if (status === 'full') return actPhotosStyles.actPhotosAttachedFull;
  if (status === 'partial') return actPhotosStyles.actPhotosAttachedPartial;
  return undefined;
}

/** Дополнение тултипа иконки «Фото актов» о загруженных актах. */
export function contractsListActPhotosAttachTitleSuffix(
  info: ContractsListActPhotosAttachInfo
): string {
  if (info.status === 'full') {
    // У товарных направлений full = единственный акт сдачи-приёмки.
    return info.workStartAttached
      ? ' — загружены оба акта (начала работ и сдачи-приёмки)'
      : ' — загружен акт сдачи-приёмки';
  }
  if (info.workStartAttached) return ' — загружен только акт начала работ';
  if (info.contractCloseAttached) return ' — загружен только акт сдачи-приёмки';
  return '';
}

/** Тултип иконки «Фото актов», когда ни одного акта не загружено. */
export function contractsListActPhotosEmptyTitle(info: ContractsListActPhotosAttachInfo): string {
  return info.hasWorkStartAct
    ? 'Фото актов не загружены (появляются при установке статусов «В работе» и «Договор закрыт»)'
    : 'Фото акта сдачи-приёмки не загружены (появляются при установке статуса «Договор закрыт»)';
}
