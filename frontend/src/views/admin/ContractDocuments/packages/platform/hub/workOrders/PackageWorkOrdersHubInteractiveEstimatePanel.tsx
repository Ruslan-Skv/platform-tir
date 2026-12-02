'use client';

import { useMemo } from 'react';

import cdDocPreview from '../../../../styles/documents-preview.module.css';
import cdEstimatesList from '../../../../styles/estimates-list.module.css';
import cdWorkspace from '../../../../styles/estimates-workspace.module.css';
import { packageKindUiLabel } from '../../../config';
import {
  PACKAGE_TAB_BTN,
  PACKAGE_TAB_BTN_SECONDARY,
  PACKAGE_TAB_CARD,
  PACKAGE_TAB_HEAD_ROW,
  PACKAGE_TAB_HEAD_ROW_ACTIONS,
  PACKAGE_TAB_TITLE,
} from '../../ui/packageTabClassNames';
import { PackageInstallerContractGradeControl } from './PackageInstallerContractGradeControl';
import { PackageInteractiveInstallerPicker } from './PackageInteractiveInstallerPicker';
import { usePackageWorkOrderHub } from './PackageWorkOrderHubContext';
import {
  WO_FORM_GRID,
  WO_INTERACTIVE_TAB,
  WO_SECTION_CARD,
  interactiveEstimateRowClassName,
  woPanelRootClass,
} from './packageWorkOrdersHubPanelStyles';

export function PackageWorkOrdersHubInteractiveEstimatePanel() {
  const {
    packageKind,
    isWindowsPackage,
    form,
    contractInstallers,
    selectedInstallers,
    selectedInstallersById,
    installerGradesById,
    activeInstallerId,
    addInstallerToContract,
    removeInstallerFromContract,
    setActiveInstallerId,
    assignInstallerToFinalEstimateRow,
    assignInstallerToFinalEstimateRows,
    interactiveFinalEstimateSections,
    unassignedInteractiveRowsCount,
    formatMoneyValue,
    formatInstallerGradeShort,
  } = usePackageWorkOrderHub();

  const installerAssignedCounts = useMemo(() => {
    const counts = new Map<string, number>();
    for (const assignment of Object.values(form.finalEstimateInstallerAssignments ?? {})) {
      const installerId = assignment.installerId?.trim() ?? '';
      if (!installerId) continue;
      counts.set(installerId, (counts.get(installerId) ?? 0) + 1);
    }
    return counts;
  }, [form.finalEstimateInstallerAssignments]);

  const allInteractiveRowKeys = useMemo(
    () =>
      interactiveFinalEstimateSections.flatMap((section) =>
        section.rooms.flatMap((room) => room.lines.map((line) => line.key))
      ),
    [interactiveFinalEstimateSections]
  );

  const allInteractiveRowsAssignedToActive =
    Boolean(activeInstallerId) &&
    allInteractiveRowKeys.length > 0 &&
    allInteractiveRowKeys.every(
      (rowKey) => form.finalEstimateInstallerAssignments[rowKey]?.installerId === activeInstallerId
    );

  const directionLabel = packageKindUiLabel(packageKind);

  return (
    <div className={woPanelRootClass(isWindowsPackage, WO_INTERACTIVE_TAB)}>
      <div className={WO_FORM_GRID}>
        <div className={`${WO_SECTION_CARD} ${PACKAGE_TAB_CARD}`}>
          <div className={PACKAGE_TAB_HEAD_ROW}>
            <h3 className={PACKAGE_TAB_TITLE}>
              {isWindowsPackage ? 'Интерактивный счёт-заказ' : 'Интерактивная итоговая смета'}
            </h3>
            <div className={PACKAGE_TAB_HEAD_ROW_ACTIONS}>
              <button
                type="button"
                className={`${PACKAGE_TAB_BTN} ${PACKAGE_TAB_BTN_SECONDARY}`}
                disabled={!activeInstallerId || allInteractiveRowKeys.length === 0}
                onClick={() =>
                  assignInstallerToFinalEstimateRows(allInteractiveRowKeys, activeInstallerId)
                }
              >
                {allInteractiveRowsAssignedToActive
                  ? 'Снять активного со всех позиций'
                  : 'Назначить активного на все позиции'}
              </button>
              <span
                className={`${cdEstimatesList.interactiveUnassignedBadge} ${
                  unassignedInteractiveRowsCount === 0
                    ? cdEstimatesList.interactiveUnassignedBadgeDone
                    : cdEstimatesList.interactiveUnassignedBadgePending
                }`}
                title="Количество неприкреплённых позиций"
              >
                {unassignedInteractiveRowsCount}
              </span>
            </div>
          </div>
          <PackageInteractiveInstallerPicker
            allInstallers={contractInstallers}
            emptyListHint={`Нет мастеров по направлению «${directionLabel}». Добавьте их в CRM → Мастера.`}
            selectedInstallers={selectedInstallers}
            installerGradesById={installerGradesById}
            activeInstallerId={activeInstallerId}
            installerAssignedCounts={installerAssignedCounts}
            onAddInstaller={addInstallerToContract}
            onRemoveInstaller={removeInstallerFromContract}
            onActivateInstaller={setActiveInstallerId}
            formatInstallerGradeShort={formatInstallerGradeShort}
          />

          <PackageInstallerContractGradeControl />

          {interactiveFinalEstimateSections.length === 0 ? (
            <p className={cdDocPreview.estimateA4Empty}>Нет данных для назначения мастеров.</p>
          ) : (
            interactiveFinalEstimateSections.map((section) => (
              <section
                key={`interactive-section-${section.categoryName}`}
                className={`${cdDocPreview.estimateA4CategorySection} ${cdEstimatesList.interactiveEstimateCategorySection}`}
              >
                {(() => {
                  const sectionRowKeys = section.rooms.flatMap((room) =>
                    room.lines.map((line) => line.key)
                  );
                  const isSectionAssignedToActive =
                    Boolean(activeInstallerId) &&
                    sectionRowKeys.length > 0 &&
                    sectionRowKeys.every(
                      (rowKey) =>
                        form.finalEstimateInstallerAssignments[rowKey]?.installerId ===
                        activeInstallerId
                    );
                  return (
                    <div className={cdEstimatesList.interactiveEstimateCategoryHeader}>
                      <p
                        className={`${cdDocPreview.estimateA4Meta} ${cdEstimatesList.interactiveEstimateCategoryMeta}`}
                      >
                        Категория работ: <strong>{section.categoryName}</strong>
                        ;&nbsp;&nbsp;&nbsp;&nbsp;Помещений: {section.rooms.length}
                      </p>
                      <button
                        type="button"
                        className={`${PACKAGE_TAB_BTN} ${PACKAGE_TAB_BTN_SECONDARY}`}
                        disabled={!activeInstallerId}
                        onClick={() =>
                          assignInstallerToFinalEstimateRows(sectionRowKeys, activeInstallerId)
                        }
                      >
                        {isSectionAssignedToActive
                          ? 'Снять активного с категории'
                          : 'Назначить активного на категорию'}
                      </button>
                    </div>
                  );
                })()}
                {section.rooms.map((room, roomIndex) => (
                  <section
                    key={`interactive-room-${section.categoryName}-${room.name}-${roomIndex}`}
                    className={`${cdDocPreview.estimateA4Room} ${cdEstimatesList.interactiveEstimateRoom}`}
                  >
                    <div
                      className={`${cdDocPreview.estimateA4RoomHeader} ${cdEstimatesList.interactiveEstimateRoomHeader}`}
                    >
                      <span>
                        {roomIndex + 1}. {room.name}
                      </span>
                      <button
                        type="button"
                        className={`${PACKAGE_TAB_BTN} ${PACKAGE_TAB_BTN_SECONDARY}`}
                        disabled={!activeInstallerId}
                        onClick={() =>
                          assignInstallerToFinalEstimateRows(
                            room.lines.map((line) => line.key),
                            activeInstallerId
                          )
                        }
                      >
                        {Boolean(activeInstallerId) &&
                        room.lines.length > 0 &&
                        room.lines.every(
                          (line) =>
                            form.finalEstimateInstallerAssignments[line.key]?.installerId ===
                            activeInstallerId
                        )
                          ? 'Снять активного с помещения'
                          : 'Назначить активного на помещение'}
                      </button>
                    </div>
                    <table
                      className={`${cdDocPreview.estimateA4Table} ${cdEstimatesList.interactiveEstimateTable}`}
                    >
                      <thead>
                        <tr>
                          <th>№</th>
                          <th>Работа</th>
                          <th>Кол-во</th>
                          <th className={cdEstimatesList.interactiveEstimateInstallerCol}>
                            Мастер
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {room.lines.map((line, lineIndex) => (
                          <tr
                            key={line.key}
                            className={interactiveEstimateRowClassName(
                              line.installerId,
                              activeInstallerId,
                              cdEstimatesList
                            )}
                            onClick={() => {
                              if (!activeInstallerId) return;
                              assignInstallerToFinalEstimateRow(line.key, activeInstallerId);
                            }}
                            title={
                              activeInstallerId
                                ? 'Нажмите, чтобы назначить активного мастера на позицию'
                                : 'Сначала выберите активного мастера'
                            }
                          >
                            <td>{lineIndex + 1}</td>
                            <td>{line.workName}</td>
                            <td>{formatMoneyValue(line.quantity)}</td>
                            <td className={cdEstimatesList.interactiveEstimateInstallerCol}>
                              {line.installerId ? (
                                <div className={cdEstimatesList.interactiveAssignedInstaller}>
                                  <span
                                    className={cdEstimatesList.interactiveAssignedInstallerName}
                                  >
                                    {selectedInstallersById.get(line.installerId)?.fullName ??
                                      'Назначен'}
                                  </span>
                                  <button
                                    type="button"
                                    className={`${cdWorkspace.secondaryBtn} ${cdEstimatesList.interactiveAssignedInstallerClearBtn}`}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      assignInstallerToFinalEstimateRow(line.key, '');
                                    }}
                                  >
                                    Снять
                                  </button>
                                </div>
                              ) : (
                                <span
                                  className={cdEstimatesList.interactiveEstimateUnassignedLabel}
                                >
                                  Не назначен
                                </span>
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </section>
                ))}
              </section>
            ))
          )}
        </div>
      </div>
    </div>
  );
}
