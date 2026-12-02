'use client';

import { formatIsoDateRu } from '@/shared/lib/effective-periods';
import {
  INSTALLER_GRADE_OVERRIDE_OPTIONS,
  type InstallerGradeSource,
  installerGradeOn,
} from '@/shared/lib/installer-grades';

import { parseInstallerGradePercent } from '../../editor/shared/finalEstimateSummary';
import {
  PACKAGE_TAB_FIELD_HINT,
  PACKAGE_TAB_FIELD_ROW,
  PACKAGE_TAB_HEAD_ROW,
  PACKAGE_TAB_PANEL,
  PACKAGE_TAB_PANEL_TITLE,
} from '../../ui/packageTabClassNames';
import { usePackageWorkOrderHub } from './PackageWorkOrderHubContext';
import { WO_FIELD } from './packageWorkOrdersHubPanelStyles';

/** Какая надбавка у разряда в заказ-наряде: 4 разряд — без надбавки, 5 — +5%, 6 — +10%. */
function gradeBonusLabel(grade: string): string {
  const percent = parseInstallerGradePercent(grade);
  return percent > 0 ? `+${percent}%` : 'без надбавки';
}

/** Откуда в договоре взят разряд мастера — расшифровка под полем. */
function gradeSourceHint(source: InstallerGradeSource, anchorDate: string): string {
  switch (source) {
    case 'attached':
      return `разряд справочника на дату прикрепления к заказ-наряду — ${formatIsoDateRu(anchorDate)}`;
    case 'sheet':
      return `дата прикрепления не записана — разряд справочника на дату первой ведомости по договору, ${formatIsoDateRu(anchorDate)}`;
    case 'contract':
      return `дата прикрепления не записана — разряд справочника на дату договора, ${formatIsoDateRu(anchorDate)}`;
    default:
      return 'разряд изменён для этого договора, в справочнике мастер не изменился';
  }
}

/**
 * Разряд активного мастера по договору. По умолчанию — разряд справочника на дату прикрепления
 * мастера к заказ-наряду (смена разряда в справочнике не пересчитывает этот заказ-наряд);
 * при необходимости для договора можно установить свой разряд — только для этого мастера
 * и только в этом договоре.
 */
export function PackageInstallerContractGradeControl() {
  const {
    isWindowsPackage,
    selectedInstallers,
    activeInstallerId,
    installerGradesById,
    setInstallerGradeOverride,
    formatInstallerGradeShort,
  } = usePackageWorkOrderHub();

  if (isWindowsPackage) return null;

  const installer = selectedInstallers.find((item) => item.id === activeInstallerId) ?? null;
  const resolved = installer ? (installerGradesById.get(installer.id) ?? null) : null;
  const anchorDate = resolved?.anchorDate ?? '';
  const directoryGrade = installer ? installerGradeOn(installer.gradePeriods, anchorDate) : null;
  const directoryLabel = directoryGrade
    ? formatInstallerGradeShort(directoryGrade)
    : 'разряд не указан';

  return (
    <div className={PACKAGE_TAB_PANEL}>
      <div className={PACKAGE_TAB_HEAD_ROW}>
        <h3 className={PACKAGE_TAB_PANEL_TITLE}>Разряд мастера по договору</h3>
      </div>
      <p className={PACKAGE_TAB_FIELD_HINT}>
        Заказ-наряд считает разряд мастера на дату прикрепления его к договору — смена разряда в
        справочнике не пересчитывает этот заказ-наряд. Здесь можно установить свой разряд только для
        этого договора.
      </p>
      {installer ? (
        <div className={PACKAGE_TAB_FIELD_ROW}>
          <div className={WO_FIELD}>
            <label htmlFor="package_installer_contract_grade_installer">Мастер</label>
            <input
              id="package_installer_contract_grade_installer"
              type="text"
              value={installer.fullName}
              readOnly
            />
            <span className={PACKAGE_TAB_FIELD_HINT}>
              {resolved
                ? resolved.source === 'override'
                  ? `В справочнике на дату прикрепления — ${directoryLabel}`
                  : `Разряд в договоре — ${formatInstallerGradeShort(resolved.grade)} (${gradeBonusLabel(resolved.grade)})`
                : 'В справочнике у мастера нет разряда — позициям применяется разряд из поля заказ-наряда'}
            </span>
          </div>
          <div className={WO_FIELD}>
            <label htmlFor="package_installer_contract_grade">Разряд по договору</label>
            <select
              id="package_installer_contract_grade"
              value={resolved?.source === 'override' ? resolved.grade : ''}
              onChange={(e) => setInstallerGradeOverride(installer.id, e.target.value || null)}
            >
              <option value="">По справочнику — {directoryLabel}</option>
              {INSTALLER_GRADE_OVERRIDE_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label} ({gradeBonusLabel(option.value)})
                </option>
              ))}
            </select>
            <span className={PACKAGE_TAB_FIELD_HINT}>
              {resolved ? gradeSourceHint(resolved.source, anchorDate) : null}
            </span>
          </div>
        </div>
      ) : (
        <p className={PACKAGE_TAB_FIELD_HINT}>
          Выберите мастера выше (клик по карточке мастера), чтобы посмотреть или изменить его разряд
          по этому договору.
        </p>
      )}
    </div>
  );
}
