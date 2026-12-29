'use client';

import { formatAddendumObjectMismatchHint } from '../../hooks/estimate/addendumObjectMismatch';
import {
  PACKAGE_TAB_CARD,
  PACKAGE_TAB_FIELD,
  PACKAGE_TAB_FIELD_DATE,
  PACKAGE_TAB_FIELD_DAYS,
  PACKAGE_TAB_FIELD_DISCOUNT_WIDE,
  PACKAGE_TAB_FIELD_HINT,
  PACKAGE_TAB_FIELD_ROW,
  PACKAGE_TAB_HINT_STACK,
  PACKAGE_TAB_INPUT_SUFFIX,
  PACKAGE_TAB_INPUT_WRAP,
  PACKAGE_TAB_TITLE,
} from '../../ui/packageTabClassNames';
import { PackageEstimateCreateModal } from '../estimateTab/PackageEstimateCreateModal';
import {
  PackageAddendumSlotDiscountControls,
  PackageDiscountHint,
} from '../shared/PackageDiscountControls';
import { PackageLockNotice, packageLockNoticeMessage } from '../shared/packageLockNoticeUi';
import { PackageAddendumAdditionalWorksSection } from './PackageAddendumAdditionalWorksSection';
import type { PackageAddendumEstimateBlockProps } from './PackageAddendumEstimateBlockProps';
import { PackageAddendumExcludedWorksSection } from './PackageAddendumExcludedWorksSection';
import {
  ADDENDUM_BLOCK,
  ADDENDUM_DATA_COMPACT,
  ADDENDUM_FIELD,
  ADDENDUM_FORM_GRID,
  ADDENDUM_SECTION_CARD,
  ADDENDUM_SECTION_FIELDS,
  ADDENDUM_SECTION_HEADER,
  ADDENDUM_TAB_COMPACT,
} from './packageAddendumEstimateBlockStyles';

export function PackageAddendumEstimateBlockView({
  slotOrdinal,
  slot,
  isWindowsPackage = false,
  layout = 'full',
  documentDate,
  onDocumentDateChange,
  workPeriodIncreaseDays,
  onWorkPeriodIncreaseDaysChange,
  contractDiscountLabel,
  onSlotDiscountChange,
  slotDiscountHint,
  contractEstimateObjectLabel,
  addendumPresetsBlockedByObject,
  estimateCreate,
  ...sectionProps
}: PackageAddendumEstimateBlockProps) {
  const readOnly = slot.status === 'SIGNED' || slot.status === 'PAID';
  const accountOrderOnly = layout === 'accountOrderOnly';

  // Подписанное/оплаченное Д/с не редактируется — подсказка о скрытых расчётах не нужна.
  const objectMismatchHint = readOnly
    ? null
    : formatAddendumObjectMismatchHint({
        items: addendumPresetsBlockedByObject,
        contractObjectLabel: contractEstimateObjectLabel,
      });
  const objectMismatchNode = objectMismatchHint ? (
    <p className={PACKAGE_TAB_FIELD_HINT}>{objectMismatchHint}</p>
  ) : null;

  const signedLockNotice = readOnly ? (
    <PackageLockNotice>
      {packageLockNoticeMessage('addendum', { slotOrdinal, productDirection: isWindowsPackage })}
    </PackageLockNotice>
  ) : null;

  /** Модалка создания/правки расчёта этого Д/с (рендерится в портал — место в дереве не важно). */
  const estimateCreateModal = (
    <PackageEstimateCreateModal
      model={estimateCreate}
      isProductDirectionPackage={isWindowsPackage}
      addendumSlotOrdinal={slotOrdinal}
    />
  );

  const estimateBody = (
    <>
      {!isWindowsPackage && !accountOrderOnly ? (
        <div className={PACKAGE_TAB_HINT_STACK}>
          <p className={PACKAGE_TAB_FIELD_HINT}>
            Объект задаётся только на вкладке «Смета». Здесь доступны свободные расчёты того же
            объекта, что и у договорной сметы, — или создайте расчёт прямо здесь кнопкой «+ Создать
            расчёт».
          </p>
          {contractEstimateObjectLabel ? (
            <p className={PACKAGE_TAB_FIELD_HINT}>
              Объект по смете договора: <strong>{contractEstimateObjectLabel}</strong>
            </p>
          ) : (
            <p className={PACKAGE_TAB_FIELD_HINT}>
              Сначала на вкладке «Смета» выберите объект и прикрепите расчёты к договору — иначе
              нельзя определить объект для Д/с.
            </p>
          )}
          {objectMismatchNode}
        </div>
      ) : null}
      {(isWindowsPackage || accountOrderOnly) && objectMismatchNode ? (
        <div className={PACKAGE_TAB_HINT_STACK}>{objectMismatchNode}</div>
      ) : null}
      <div className={ADDENDUM_SECTION_FIELDS}>
        <PackageAddendumAdditionalWorksSection
          slotOrdinal={slotOrdinal}
          slot={slot}
          isWindowsPackage={isWindowsPackage}
          contractEstimateObjectLabel={contractEstimateObjectLabel}
          estimateCreate={estimateCreate}
          {...sectionProps}
        />
        <PackageAddendumExcludedWorksSection
          slotOrdinal={slotOrdinal}
          slot={slot}
          isWindowsPackage={isWindowsPackage}
          contractEstimateObjectLabel={contractEstimateObjectLabel}
          estimateCreate={estimateCreate}
          {...sectionProps}
        />
      </div>
    </>
  );

  if (accountOrderOnly) {
    return (
      <>
        {estimateBody}
        {estimateCreateModal}
      </>
    );
  }

  return (
    <div className={`${ADDENDUM_BLOCK} ${ADDENDUM_DATA_COMPACT} ${ADDENDUM_TAB_COMPACT}`}>
      <div className={ADDENDUM_FORM_GRID}>
        <div className={`${ADDENDUM_SECTION_CARD} ${PACKAGE_TAB_CARD}`}>
          <div className={ADDENDUM_SECTION_HEADER}>
            <h3 className={PACKAGE_TAB_TITLE}>Дополнительное соглашение №{slotOrdinal}</h3>
          </div>
          {signedLockNotice}
          <div className={PACKAGE_TAB_FIELD_ROW}>
            <div className={`${ADDENDUM_FIELD} ${PACKAGE_TAB_FIELD} ${PACKAGE_TAB_FIELD_DATE}`}>
              <label htmlFor={`repair_addendum_date_${slotOrdinal}`}>
                Дата доп. соглашения (в шапке слева)
              </label>
              <input
                id={`repair_addendum_date_${slotOrdinal}`}
                type="text"
                value={documentDate}
                onChange={(e) => onDocumentDateChange(e.target.value)}
                placeholder="напр. 04.05.2026"
                autoComplete="off"
                disabled={readOnly}
              />
            </div>
            <div className={`${ADDENDUM_FIELD} ${PACKAGE_TAB_FIELD} ${PACKAGE_TAB_FIELD_DAYS}`}>
              <label htmlFor={`repair_addendum_work_period_increase_${slotOrdinal}`}>
                Увеличение срока по договору
              </label>
              <span className={PACKAGE_TAB_INPUT_WRAP}>
                <input
                  id={`repair_addendum_work_period_increase_${slotOrdinal}`}
                  type="number"
                  inputMode="numeric"
                  value={workPeriodIncreaseDays}
                  onChange={(e) => onWorkPeriodIncreaseDaysChange(e.target.value)}
                  placeholder="0"
                  autoComplete="off"
                  disabled={readOnly}
                  min={0}
                  step={1}
                />
                <span className={PACKAGE_TAB_INPUT_SUFFIX} aria-hidden>
                  дн.
                </span>
              </span>
            </div>
            <div
              className={`${ADDENDUM_FIELD} ${PACKAGE_TAB_FIELD} ${PACKAGE_TAB_FIELD_DISCOUNT_WIDE}`}
            >
              <label htmlFor={`repair_addendum_discount_${slotOrdinal}_mode`}>Скидка по Д/с</label>
              <PackageAddendumSlotDiscountControls
                idPrefix={`repair_addendum_discount_${slotOrdinal}`}
                mode={slot.discountType}
                percent={slot.discountPercent ?? ''}
                amount={slot.discountAmount ?? ''}
                contractDiscountLabel={contractDiscountLabel}
                disabled={readOnly}
                onChange={onSlotDiscountChange}
              />
              <PackageDiscountHint>{slotDiscountHint}</PackageDiscountHint>
            </div>
          </div>
          {estimateBody}
        </div>
      </div>
      {estimateCreateModal}
    </div>
  );
}
