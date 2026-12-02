'use client';

import { useCallback, useEffect, useMemo } from 'react';

import type { ContractDocumentPackageKind } from '@/shared/api/admin-contract-document-packages';
import type { InstallerMaster } from '@/shared/api/admin-crm';
import { getMoscowTodayIso } from '@/shared/lib/effective-periods';
import {
  type ResolvedInstallerGrade,
  installerForContract,
  resolveInstallerGrade,
} from '@/shared/lib/installer-grades';

import { isProductDirectionPackageKind } from '../../../config/productDirectionPackageKind';
import type { PackageFormData } from '../../form/packageForm';

export type UsePackageContractInstallersOptions = {
  packageKind: ContractDocumentPackageKind;
  contractInstallers: InstallerMaster[];
  /** Даты самых ранних ведомостей мастеров по договору — запасная дата разряда для старых назначений. */
  installerSheetDates?: Record<string, string> | null;
  form: PackageFormData;
  setForm: React.Dispatch<React.SetStateAction<PackageFormData>>;
  activeInstallerId: string;
  setActiveInstallerId: (installerId: string) => void;
  touchPackageData: () => void;
};

/** Словарь без ключей вне selected; исходная ссылка — если удалять нечего. */
function pruneStringMap(
  map: Record<string, string> | undefined,
  selected: Set<string>
): Record<string, string> {
  const source = map ?? {};
  const keys = Object.keys(source);
  if (keys.every((key) => selected.has(key))) return source;
  return Object.fromEntries(
    keys.filter((key) => selected.has(key)).map((key) => [key, source[key]!])
  );
}

export function usePackageContractInstallers({
  packageKind,
  contractInstallers,
  installerSheetDates,
  form,
  setForm,
  activeInstallerId,
  setActiveInstallerId,
  touchPackageData,
}: UsePackageContractInstallersOptions) {
  const installersForContract = useMemo(() => {
    const direction = isProductDirectionPackageKind(packageKind) ? packageKind : 'REPAIR';
    return contractInstallers.filter((installer) => installer.directions?.includes(direction));
  }, [contractInstallers, packageKind]);

  /** Данные договора, по которым берётся разряд мастера (без остальной формы — чтобы не пересчитывать лишнее). */
  const gradeForm = useMemo(
    () => ({
      contract: form.contract,
      contractConcludedAt: form.contractConcludedAt,
      installerAttachedAt: form.installerAttachedAt,
      installerGradeOverrides: form.installerGradeOverrides,
    }),
    [
      form.contract,
      form.contractConcludedAt,
      form.installerAttachedAt,
      form.installerGradeOverrides,
    ]
  );

  /**
   * Прикреплённые мастера — такими, какими они считаются в этом договоре: разряд берётся
   * на дату прикрепления к заказ-наряду (или переопределён для договора), поэтому смена
   * разряда в справочнике не пересчитывает заказ-наряд.
   */
  const selectedInstallers = useMemo(() => {
    const selectedIds = new Set(form.selectedRepairInstallerIds ?? []);
    return installersForContract
      .filter((installer) => selectedIds.has(installer.id))
      .map((installer) => installerForContract(installer, gradeForm, installerSheetDates));
  }, [installersForContract, form.selectedRepairInstallerIds, gradeForm, installerSheetDates]);

  const selectedInstallersById = useMemo(
    () => new Map(selectedInstallers.map((installer) => [installer.id, installer])),
    [selectedInstallers]
  );

  /** Разряд каждого прикреплённого мастера: значение, источник и дата справочника. */
  const installerGradesById = useMemo(() => {
    const map = new Map<string, ResolvedInstallerGrade>();
    for (const installer of selectedInstallers) {
      const resolved = resolveInstallerGrade({
        installer: { id: installer.id, gradePeriods: installer.gradePeriods },
        form: gradeForm,
        sheetDates: installerSheetDates,
      });
      if (resolved) map.set(installer.id, resolved);
    }
    return map;
  }, [selectedInstallers, gradeForm, installerSheetDates]);

  useEffect(() => {
    const selected = form.selectedRepairInstallerIds ?? [];
    if (selected.length === 0) {
      if (activeInstallerId) setActiveInstallerId('');
      return;
    }
    if (!selected.includes(activeInstallerId)) {
      setActiveInstallerId(selected[0] ?? '');
    }
  }, [form.selectedRepairInstallerIds, activeInstallerId, setActiveInstallerId]);

  useEffect(() => {
    const allowedIds = new Set(installersForContract.map((installer) => installer.id));
    setForm((p) => {
      const selected = (p.selectedRepairInstallerIds ?? []).filter((id) => allowedIds.has(id));
      const selectedSet = new Set(selected);
      const assignments = Object.fromEntries(
        Object.entries(p.finalEstimateInstallerAssignments ?? {}).filter(([, assignment]) =>
          selectedSet.has(assignment.installerId)
        )
      );
      const attachedAt = pruneStringMap(p.installerAttachedAt, selectedSet);
      const gradeOverrides = pruneStringMap(p.installerGradeOverrides, selectedSet);
      if (
        selected.length === (p.selectedRepairInstallerIds ?? []).length &&
        Object.keys(assignments).length ===
          Object.keys(p.finalEstimateInstallerAssignments ?? {}).length &&
        attachedAt === p.installerAttachedAt &&
        gradeOverrides === p.installerGradeOverrides
      ) {
        return p;
      }
      return {
        ...p,
        selectedRepairInstallerIds: selected,
        finalEstimateInstallerAssignments: assignments,
        installerAttachedAt: attachedAt,
        installerGradeOverrides: gradeOverrides,
      };
    });
  }, [installersForContract, setForm]);

  const toggleInstallerForContract = useCallback(
    (installerId: string, checked: boolean) => {
      setForm((p) => {
        const selected = new Set(p.selectedRepairInstallerIds ?? []);
        if (checked) selected.add(installerId);
        else selected.delete(installerId);

        const nextAssignments: PackageFormData['finalEstimateInstallerAssignments'] = {};
        for (const [rowKey, assignment] of Object.entries(
          p.finalEstimateInstallerAssignments ?? {}
        )) {
          if (!selected.has(assignment.installerId)) continue;
          nextAssignments[rowKey] = assignment;
        }
        // Дата прикрепления к заказ-наряду — на неё договор берёт разряд мастера из справочника.
        // При убирании мастера дата и персональный разряд по договору снимаются.
        const nextAttachedAt = { ...(p.installerAttachedAt ?? {}) };
        const nextGradeOverrides = { ...(p.installerGradeOverrides ?? {}) };
        delete nextGradeOverrides[installerId];
        if (checked) nextAttachedAt[installerId] = getMoscowTodayIso();
        else delete nextAttachedAt[installerId];
        return {
          ...p,
          selectedRepairInstallerIds: [...selected],
          finalEstimateInstallerAssignments: nextAssignments,
          installerAttachedAt: nextAttachedAt,
          installerGradeOverrides: nextGradeOverrides,
        };
      });
      touchPackageData();
    },
    [setForm, touchPackageData]
  );

  const addInstallerToContract = useCallback(
    (installerId: string) => {
      toggleInstallerForContract(installerId, true);
      setActiveInstallerId(installerId);
    },
    [toggleInstallerForContract, setActiveInstallerId]
  );

  const removeInstallerFromContract = useCallback(
    (installerId: string) => {
      toggleInstallerForContract(installerId, false);
    },
    [toggleInstallerForContract]
  );

  const activateOrToggleInstaller = useCallback(
    (installerId: string) => {
      const isSelected = (form.selectedRepairInstallerIds ?? []).includes(installerId);
      if (!isSelected) {
        addInstallerToContract(installerId);
        return;
      }
      if (activeInstallerId === installerId) {
        removeInstallerFromContract(installerId);
        return;
      }
      setActiveInstallerId(installerId);
    },
    [
      activeInstallerId,
      form.selectedRepairInstallerIds,
      addInstallerToContract,
      removeInstallerFromContract,
      setActiveInstallerId,
    ]
  );

  /**
   * Персональный разряд мастера по этому договору (null — по справочнику на дату прикрепления).
   * Действует только на этот договор; разряд справочника не меняется.
   */
  const setInstallerGradeOverride = useCallback(
    (installerId: string, grade: string | null) => {
      setForm((p) => {
        const current = p.installerGradeOverrides ?? {};
        if (grade ? current[installerId] === grade : !(installerId in current)) return p;
        const next = { ...current };
        if (grade) next[installerId] = grade;
        else delete next[installerId];
        return { ...p, installerGradeOverrides: next };
      });
      touchPackageData();
    },
    [setForm, touchPackageData]
  );

  const assignInstallerToFinalEstimateRow = useCallback(
    (rowKey: string, installerId: string) => {
      setForm((p) => {
        const selected = new Set(p.selectedRepairInstallerIds ?? []);
        const nextAssignments = { ...(p.finalEstimateInstallerAssignments ?? {}) };
        if (!installerId || !selected.has(installerId)) {
          delete nextAssignments[rowKey];
        } else {
          nextAssignments[rowKey] = { installerId };
        }
        return { ...p, finalEstimateInstallerAssignments: nextAssignments };
      });
      touchPackageData();
    },
    [setForm, touchPackageData]
  );

  const assignInstallerToFinalEstimateRows = useCallback(
    (rowKeys: string[], installerId: string) => {
      if (!installerId) return;
      if (rowKeys.length === 0) return;
      setForm((p) => {
        const selected = new Set(p.selectedRepairInstallerIds ?? []);
        if (!selected.has(installerId)) return p;
        const nextAssignments = { ...(p.finalEstimateInstallerAssignments ?? {}) };
        const allAssignedToActive = rowKeys.every(
          (rowKey) => nextAssignments[rowKey]?.installerId === installerId
        );
        if (allAssignedToActive) {
          for (const rowKey of rowKeys) {
            delete nextAssignments[rowKey];
          }
        } else {
          for (const rowKey of rowKeys) {
            nextAssignments[rowKey] = { installerId };
          }
        }
        return { ...p, finalEstimateInstallerAssignments: nextAssignments };
      });
      touchPackageData();
    },
    [setForm, touchPackageData]
  );

  return {
    installersForContract,
    selectedInstallers,
    selectedInstallersById,
    installerGradesById,
    setInstallerGradeOverride,
    addInstallerToContract,
    removeInstallerFromContract,
    activateOrToggleInstaller,
    assignInstallerToFinalEstimateRow,
    assignInstallerToFinalEstimateRows,
  };
}
