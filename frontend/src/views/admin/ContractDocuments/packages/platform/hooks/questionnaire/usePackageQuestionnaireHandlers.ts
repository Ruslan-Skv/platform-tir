'use client';

import { useCallback } from 'react';

import type {
  PackageFormData,
  PackageManagerQuestionnaire1Block,
  PackagePostWorkQuestionnaire2Block,
} from '../../form/packageForm';

export type UsePackageQuestionnaireHandlersOptions = {
  setForm: React.Dispatch<React.SetStateAction<PackageFormData>>;
  formRef: React.MutableRefObject<PackageFormData>;
  /**
   * Правки анкет не автосохраняются: только помечают несохранённость
   * (кнопка «Сохранить»), без планирования дебаунс-сохранения формы.
   */
  touchQuestionnaires: () => void;
  captureManagerQuestionnaire1ForCrmSync: (block: PackageManagerQuestionnaire1Block) => void;
};

export function usePackageQuestionnaireHandlers({
  setForm,
  formRef,
  touchQuestionnaires,
  captureManagerQuestionnaire1ForCrmSync,
}: UsePackageQuestionnaireHandlersOptions) {
  const patchManagerQuestionnaire1 = useCallback(
    (patch: Partial<PackageManagerQuestionnaire1Block>) => {
      setForm((p) => {
        const nextBlock = { ...p.managerQuestionnaire1, ...patch };
        captureManagerQuestionnaire1ForCrmSync(nextBlock);
        const next = { ...p, managerQuestionnaire1: nextBlock };
        formRef.current = next;
        return next;
      });
      touchQuestionnaires();
    },
    [captureManagerQuestionnaire1ForCrmSync, formRef, setForm, touchQuestionnaires]
  );

  const patchPostWorkQuestionnaire2 = useCallback(
    (patch: Partial<PackagePostWorkQuestionnaire2Block>) => {
      setForm((p) => {
        const cur = p.postWorkQuestionnaire2;
        const next: PackagePostWorkQuestionnaire2Block = {
          ...cur,
          ...patch,
          ratingTrades: patch.ratingTrades
            ? { ...cur.ratingTrades, ...patch.ratingTrades }
            : cur.ratingTrades,
        };
        return { ...p, postWorkQuestionnaire2: next };
      });
      touchQuestionnaires();
    },
    [setForm, touchQuestionnaires]
  );

  const toggleManagerQuestionnaire1Need = useCallback(
    (id: string) => {
      setForm((p) => {
        const ids = [...p.managerQuestionnaire1.clientNeedsCheckedIds];
        const idx = ids.indexOf(id);
        if (idx >= 0) ids.splice(idx, 1);
        else ids.push(id);
        const nextBlock = { ...p.managerQuestionnaire1, clientNeedsCheckedIds: ids };
        captureManagerQuestionnaire1ForCrmSync(nextBlock);
        const next = { ...p, managerQuestionnaire1: nextBlock };
        formRef.current = next;
        return next;
      });
      touchQuestionnaires();
    },
    [captureManagerQuestionnaire1ForCrmSync, formRef, setForm, touchQuestionnaires]
  );

  const toggleManagerQuestionnaire1Traffic = useCallback(
    (id: string) => {
      setForm((p) => {
        const ids = [...p.managerQuestionnaire1.trafficSourceCheckedIds];
        const idx = ids.indexOf(id);
        if (idx >= 0) ids.splice(idx, 1);
        else ids.push(id);
        const nextBlock = { ...p.managerQuestionnaire1, trafficSourceCheckedIds: ids };
        captureManagerQuestionnaire1ForCrmSync(nextBlock);
        const next = { ...p, managerQuestionnaire1: nextBlock };
        formRef.current = next;
        return next;
      });
      touchQuestionnaires();
    },
    [captureManagerQuestionnaire1ForCrmSync, formRef, setForm, touchQuestionnaires]
  );

  const toggleManagerQuestionnaire1WhyChosen = useCallback(
    (id: string) => {
      setForm((p) => {
        const ids = [...p.managerQuestionnaire1.whyChosenCheckedIds];
        const idx = ids.indexOf(id);
        if (idx >= 0) ids.splice(idx, 1);
        else ids.push(id);
        const nextBlock = { ...p.managerQuestionnaire1, whyChosenCheckedIds: ids };
        captureManagerQuestionnaire1ForCrmSync(nextBlock);
        const next = { ...p, managerQuestionnaire1: nextBlock };
        formRef.current = next;
        return next;
      });
      touchQuestionnaires();
    },
    [captureManagerQuestionnaire1ForCrmSync, formRef, setForm, touchQuestionnaires]
  );

  return {
    patchManagerQuestionnaire1,
    patchPostWorkQuestionnaire2,
    toggleManagerQuestionnaire1Need,
    toggleManagerQuestionnaire1Traffic,
    toggleManagerQuestionnaire1WhyChosen,
  };
}
