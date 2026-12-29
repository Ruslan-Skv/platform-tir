'use client';

import { AdminTableIconButton } from '@/shared/ui/admin/AdminTableIconButton';
import { DeleteIcon } from '@/shared/ui/icons/DeleteIcon';
import { EditIcon } from '@/shared/ui/icons/EditIcon';

import cdEstimateTab from '../../../../styles/estimate-tab.module.css';
import cdProduct from '../../../../styles/product-package.module.css';
import { formatWindowsAddendumMoney } from '../../../families/product-like/addendum/addendumSpecification';
import {
  PACKAGE_TAB_BTN,
  PACKAGE_TAB_BTN_PRIMARY,
  PACKAGE_TAB_BTN_SECONDARY,
  PACKAGE_TAB_CAPTION,
  PACKAGE_TAB_FIELD,
  PACKAGE_TAB_FIELD_HINT,
  PACKAGE_TAB_FIELD_WIDE,
} from '../../ui/packageTabClassNames';
import attachStyles from '../estimateTab/PackageEstimateAttach.module.css';
import { DetachEstimateIcon } from '../shared/DetachEstimateIcon';
import type { PackageAddendumEstimateBlockProps } from './PackageAddendumEstimateBlockProps';
import { ADDENDUM_FIELD } from './packageAddendumEstimateBlockStyles';

type PackageAddendumExcludedWorksSectionProps = Pick<
  PackageAddendumEstimateBlockProps,
  | 'slotOrdinal'
  | 'slot'
  | 'isWindowsPackage'
  | 'contractEstimateObjectLabel'
  | 'addendumExcludedAttachablePresets'
  | 'excludedPresetToAttach'
  | 'setExcludedPresetToAttach'
  | 'onAttachExcludedPreset'
  | 'onRemoveExcludedPreset'
  | 'onReorderExcludedPresets'
  | 'estimateCreate'
  | 'onDeleteEmbeddedPreset'
  | 'estimatePresets'
  | 'estimateUsageById'
  | 'draggingExcludedPresetId'
  | 'setDraggingExcludedPresetId'
>;

export function PackageAddendumExcludedWorksSection({
  slotOrdinal,
  slot,
  isWindowsPackage = false,
  contractEstimateObjectLabel,
  addendumExcludedAttachablePresets,
  excludedPresetToAttach,
  setExcludedPresetToAttach,
  onAttachExcludedPreset,
  onRemoveExcludedPreset,
  onReorderExcludedPresets,
  estimateCreate,
  onDeleteEmbeddedPreset,
  estimatePresets,
  estimateUsageById,
  draggingExcludedPresetId,
  setDraggingExcludedPresetId,
}: PackageAddendumExcludedWorksSectionProps) {
  const readOnly = slot.status === 'SIGNED' || slot.status === 'PAID';
  const excludedSectionTitle = isWindowsPackage
    ? 'Непроводимые работы'
    : 'Раздел 2: Непроводимые ремонтно-отделочные работы';
  const attachExcludedLabel = isWindowsPackage
    ? 'Добавить в раздел «Непроводимые работы»'
    : 'Добавить в раздел "Непроводимые..."';

  return (
    <div className={`${attachStyles.estimatePickAndAttachedRow} ${cdEstimateTab.fieldSpanAll}`}>
      <div className={attachStyles.estimatePickColumn}>
        <div className={attachStyles.estimateSelectsRow}>
          <div
            className={`${ADDENDUM_FIELD} ${cdEstimateTab.fieldSpanAll} ${PACKAGE_TAB_FIELD} ${PACKAGE_TAB_FIELD_WIDE}`}
          >
            <label htmlFor={`addendum_${slotOrdinal}_excluded_preset`}>
              Расчёт для непроводимых работ
            </label>
            <select
              id={`addendum_${slotOrdinal}_excluded_preset`}
              value={excludedPresetToAttach}
              disabled={readOnly || !contractEstimateObjectLabel}
              onChange={(e) => setExcludedPresetToAttach(e.target.value)}
            >
              <option value="">
                {!contractEstimateObjectLabel
                  ? isWindowsPackage
                    ? '— сначала счёт-заказ договора —'
                    : '— сначала смета договора —'
                  : '— расчёт непроводимых работ —'}
              </option>
              {addendumExcludedAttachablePresets.map((preset) => (
                <option key={preset.id} value={preset.id}>
                  {preset.title} · {preset.categoryName}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className={attachStyles.estimateAttachBlock}>
          <div className={attachStyles.estimateAttachActionsRow}>
            <button
              type="button"
              className={`${PACKAGE_TAB_BTN} ${PACKAGE_TAB_BTN_PRIMARY}`}
              disabled={readOnly || !excludedPresetToAttach}
              onClick={onAttachExcludedPreset}
            >
              {attachExcludedLabel}
            </button>
            <button
              type="button"
              className={`${PACKAGE_TAB_BTN} ${PACKAGE_TAB_BTN_SECONDARY}`}
              disabled={Boolean(estimateCreate.createBlockedReason)}
              title={
                estimateCreate.createBlockedReason ??
                'Создать новый расчёт, не уходя из Д/с: откроется окно, готовый расчёт сразу прикрепится к разделу «Непроводимые работы» этого Д/с.'
              }
              onClick={() => estimateCreate.open('excluded')}
            >
              + Создать расчёт
            </button>
          </div>
          {addendumExcludedAttachablePresets.length === 0 && contractEstimateObjectLabel ? (
            <p className={PACKAGE_TAB_FIELD_HINT}>
              Нет свободных расчётов этого объекта для раздела непроводимых работ — можно создать
              новый кнопкой «+ Создать расчёт».
            </p>
          ) : null}
        </div>
      </div>
      <aside className={attachStyles.estimateAttachedColumn}>
        <div className={`${attachStyles.estimateAttachedColumnTitle} ${PACKAGE_TAB_CAPTION}`}>
          {excludedSectionTitle}
        </div>
        {(slot.excludedSelectedPresetIds?.length ?? 0) > 0 ? (
          <div className={attachStyles.estimateAttachedPresetList}>
            {(slot.excludedSelectedPresetIds ?? []).map((presetId) => {
              const preset = estimatePresets.find((x) => x.id === presetId);
              const usageCount = estimateUsageById.get(presetId)?.length ?? 0;
              /** Правка расчёта прямо здесь (модалка Д/с); null — можно. */
              const editBlockReason = preset ? estimateCreate.editBlockReason(preset) : null;
              return (
                <div
                  key={presetId}
                  draggable={!readOnly}
                  onDragStart={() => {
                    if (!readOnly) setDraggingExcludedPresetId(presetId);
                  }}
                  onDragEnd={() => setDraggingExcludedPresetId(null)}
                  onDragOver={(e) => {
                    if (!readOnly) e.preventDefault();
                  }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (readOnly) return;
                    if (draggingExcludedPresetId) {
                      onReorderExcludedPresets(draggingExcludedPresetId, presetId);
                    }
                    setDraggingExcludedPresetId(null);
                  }}
                  className={attachStyles.estimateAttachedPresetRow}
                  style={{ opacity: draggingExcludedPresetId === presetId ? 0.6 : 1 }}
                >
                  <div className={attachStyles.estimateAttachedPresetMain}>
                    <strong>{preset?.title ?? presetId}</strong>
                    <span className={attachStyles.estimateAttachedPresetMeta}>
                      {' '}
                      · {preset?.categoryName ?? '—'}
                      {usageCount > 0 ? ` · ещё в пакетах: ${usageCount}` : null}
                    </span>
                  </div>
                  <AdminTableIconButton
                    aria-label={`Редактировать расчёт «${preset?.title ?? presetId}»`}
                    title={editBlockReason ?? 'Редактировать расчёт здесь'}
                    disabled={readOnly || Boolean(editBlockReason)}
                    onClick={() => {
                      if (!preset) return;
                      estimateCreate.openEdit(preset);
                    }}
                  >
                    <EditIcon />
                  </AdminTableIconButton>
                  {preset?.embeddedInPackage ? (
                    /* Расчёт «только в договоре»: открепление оставило бы его «нигде» —
                       удаляем целиком (из Д/с и в корзину каталога расчётов). */
                    <AdminTableIconButton
                      aria-label={`Удалить расчёт «${preset.title}»`}
                      title="Удалить расчёт: он создан для этого договора и хранится только в нём — уйдёт в корзину раздела «Расчёты» (восстановить можно оттуда в течение 30 дней)"
                      disabled={readOnly}
                      onClick={() => onDeleteEmbeddedPreset(presetId, 'excluded')}
                    >
                      <DeleteIcon />
                    </AdminTableIconButton>
                  ) : (
                    <AdminTableIconButton
                      aria-label="Убрать расчёт из раздела непроводимых работ"
                      title="Убрать"
                      disabled={readOnly}
                      onClick={() => onRemoveExcludedPreset(presetId)}
                    >
                      <DetachEstimateIcon />
                    </AdminTableIconButton>
                  )}
                </div>
              );
            })}
          </div>
        ) : (
          <p className={attachStyles.estimateAttachedEmpty}>Пока нет</p>
        )}
        {isWindowsPackage && (slot.excludedSelectedPresetIds?.length ?? 0) > 0 ? (
          <p className={cdProduct.windowsAddendumSpecSectionTotal}>
            Итого по разделу (уменьшение): −
            {formatWindowsAddendumMoney(slot.excludedSnapshot?.total ?? 0)} руб.
          </p>
        ) : null}
      </aside>
    </div>
  );
}
