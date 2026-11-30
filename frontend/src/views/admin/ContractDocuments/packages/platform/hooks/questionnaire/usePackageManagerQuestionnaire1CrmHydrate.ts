import { useEffect } from 'react';

import type { PackageFormData } from '../../form/packageForm';
import { hydrateManagerQuestionnaire1FromLinkedCrmCustomer } from '../../questionnaires/crmManagerQuestionnaire1';

export type UsePackageManagerQuestionnaire1CrmHydrateOptions = {
  questionnairesHubOpen: boolean;
  linkedCrmCustomerId: string | null;
  formRef: React.MutableRefObject<PackageFormData>;
  setForm: React.Dispatch<React.SetStateAction<PackageFormData>>;
  /** Есть несохранённые правки анкет — копия из CRM не должна их затирать. */
  questionnairesDirtyRef: React.MutableRefObject<boolean>;
};

/** Refreshes manager questionnaire 1 from CRM when the questionnaires hub opens. */
export function usePackageManagerQuestionnaire1CrmHydrate({
  questionnairesHubOpen,
  linkedCrmCustomerId,
  formRef,
  setForm,
  questionnairesDirtyRef,
}: UsePackageManagerQuestionnaire1CrmHydrateOptions): void {
  useEffect(() => {
    if (!questionnairesHubOpen || !linkedCrmCustomerId) return;
    // Несохранённые правки анкет живут только в форме — гидратация из CRM
    // (автосохранения больше нет) перезаписала бы их устаревшей копией.
    if (questionnairesDirtyRef.current) return;
    void (async () => {
      try {
        const hydrated = await hydrateManagerQuestionnaire1FromLinkedCrmCustomer(
          linkedCrmCustomerId,
          formRef.current
        );
        setForm((prev) => {
          if (
            JSON.stringify(prev.managerQuestionnaire1) ===
            JSON.stringify(hydrated.form.managerQuestionnaire1)
          ) {
            return prev;
          }
          const next = { ...prev, managerQuestionnaire1: hydrated.form.managerQuestionnaire1 };
          formRef.current = next;
          return next;
        });
      } catch {
        /* keep local copy */
      }
    })();
  }, [questionnairesHubOpen, linkedCrmCustomerId, formRef, setForm, questionnairesDirtyRef]);
}
