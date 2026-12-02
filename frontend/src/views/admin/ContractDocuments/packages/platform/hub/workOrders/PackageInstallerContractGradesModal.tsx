'use client';

import { formatIsoDateRu } from '@/shared/lib/effective-periods';
import {
  INSTALLER_GRADE_OVERRIDE_OPTIONS,
  type ResolvedInstallerGrade,
  installerGradeOn,
} from '@/shared/lib/installer-grades';
import { Modal } from '@/shared/ui/Modal';

import cdBase from '../../../../styles/base.module.css';
import { parseInstallerGradePercent } from '../../editor/shared/finalEstimateSummary';
import { usePackageWorkOrderHub } from './PackageWorkOrderHubContext';
import hubStyles from './PackageWorkOrdersHubModal.module.css';

type Props = {
  isOpen: boolean;
  onClose: () => void;
};

/** Надбавка заказ-наряда: 4 разряд — без надбавки, 5 — +5%, 6 — +10%. */
function gradeBonusLabel(grade: string): string {
  const percent = parseInstallerGradePercent(grade);
  return percent > 0 ? `+${percent}%` : 'без надбавки';
}

/** Откуда в договоре взята дата разряда мастера. */
function gradeSourceLabel(resolved: ResolvedInstallerGrade): string {
  const date = formatIsoDateRu(resolved.anchorDate);
  switch (resolved.source) {
    case 'attached':
      return `прикреплён ${date}`;
    case 'sheet':
      return `дата прикрепления не записана — по ведомости от ${date}`;
    case 'contract':
      return `дата прикрепления не записана — по дате договора ${date}`;
    default:
      return 'изменён для этого договора';
  }
}

/**
 * Разряды прикреплённых мастеров по договору (доступ — только супер-админ, проверено и на
 * бэкенде). Заказ-наряд считает разряд на дату прикрепления мастера к заказ-наряду; здесь
 * разряду можно задать своё значение для этого договора — справочник мастеров не меняется.
 */
export function PackageInstallerContractGradesModal({ isOpen, onClose }: Props) {
  const {
    selectedInstallers,
    installerGradesById,
    setInstallerGradeOverride,
    formatInstallerGradeShort,
  } = usePackageWorkOrderHub();

  return (
    <Modal
      isOpen={isOpen}
      onClose={onClose}
      title="Разряды мастеров по договору"
      size="md"
      compactOnMobile
    >
      <div data-modal-form data-modal-density="compact">
        <p data-modal-form-hint>
          Заказ-наряд считает разряд мастера на дату прикрепления его к договору. Здесь разряд можно
          изменить только для этого договора — в справочнике мастер останется с прежним разрядом.
          Изменения сохраняются вместе с договором.
        </p>

        {selectedInstallers.length === 0 ? (
          <p data-modal-form-hint>Мастера ещё не прикреплены к договору.</p>
        ) : (
          <div className={cdBase.paymentsTableWrap}>
            <table className={cdBase.paymentsTable}>
              <thead>
                <tr>
                  <th>Мастер</th>
                  <th>Разряд в договоре</th>
                  <th>Дата разряда</th>
                  <th>Разряд по договору</th>
                </tr>
              </thead>
              <tbody>
                {selectedInstallers.map((installer) => {
                  const resolved = installerGradesById.get(installer.id) ?? null;
                  const directoryGrade = resolved
                    ? installerGradeOn(installer.gradePeriods, resolved.anchorDate)
                    : null;
                  const directoryLabel = directoryGrade
                    ? formatInstallerGradeShort(directoryGrade)
                    : 'не указан';
                  return (
                    <tr key={installer.id}>
                      <td>{installer.fullName}</td>
                      <td>
                        {resolved
                          ? `${formatInstallerGradeShort(resolved.grade)} (${gradeBonusLabel(resolved.grade)})`
                          : 'по полю заказ-наряда'}
                      </td>
                      <td className={hubStyles.tableCellMeta}>
                        {resolved ? gradeSourceLabel(resolved) : '—'}
                      </td>
                      <td>
                        <select
                          aria-label={`Разряд мастера ${installer.fullName} по договору`}
                          value={resolved?.source === 'override' ? resolved.grade : ''}
                          onChange={(e) =>
                            setInstallerGradeOverride(installer.id, e.target.value || null)
                          }
                        >
                          <option value="">По справочнику — {directoryLabel}</option>
                          {INSTALLER_GRADE_OVERRIDE_OPTIONS.map((option) => (
                            <option key={option.value} value={option.value}>
                              {option.label} ({gradeBonusLabel(option.value)})
                            </option>
                          ))}
                        </select>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}

        <div data-modal-form-actions>
          <button type="button" data-modal-btn="secondary" onClick={onClose}>
            Закрыть
          </button>
        </div>
      </div>
    </Modal>
  );
}
