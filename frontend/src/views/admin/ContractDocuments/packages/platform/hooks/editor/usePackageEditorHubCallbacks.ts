import { useCallback } from 'react';

import type { PackageFormData } from '../../form/packageForm';

export type UsePackageEditorHubCallbacksOptions = {
  formRef: React.MutableRefObject<PackageFormData>;
  linkedCrmCustomerIdRef: React.MutableRefObject<string | null>;
  flushPersistDebounced: () => Promise<void>;
  load: (options: { mode: 'refresh' }) => Promise<void>;
  setError: (message: string | null) => void;
  setPackageHubOpen: (open: boolean) => void;
  workOrdersHubListSurface: boolean;
  onWorkOrdersHubListClose?: () => void;
  setWorkOrdersHubOpen: (open: boolean) => void;
  questionnairesHubListSurface: boolean;
  onQuestionnairesHubListClose?: () => void;
  onQuestionnairesHubListUpdated?: () => void;
  setQuestionnairesHubOpen: (open: boolean) => void;
};

export function usePackageEditorHubCallbacks({
  formRef,
  linkedCrmCustomerIdRef,
  flushPersistDebounced,
  load,
  setError,
  setPackageHubOpen,
  workOrdersHubListSurface,
  onWorkOrdersHubListClose,
  setWorkOrdersHubOpen,
  questionnairesHubListSurface,
  onQuestionnairesHubListClose,
  onQuestionnairesHubListUpdated,
  setQuestionnairesHubOpen,
}: UsePackageEditorHubCallbacksOptions) {
  const getLiveFormForHub = useCallback(() => formRef.current, [formRef]);

  const getLivePersistOptionsForHub = useCallback(
    () => ({ linkedCrmCustomerId: linkedCrmCustomerIdRef.current }),
    [linkedCrmCustomerIdRef]
  );

  const openPackageHub = useCallback(() => {
    setPackageHubOpen(true);
    void flushPersistDebounced().catch((e) => {
      setError(e instanceof Error ? e.message : 'Не удалось сохранить данные пакета');
    });
  }, [flushPersistDebounced, setError, setPackageHubOpen]);

  const handlePackageHubUpdated = useCallback(() => {
    void flushPersistDebounced()
      .then(() => load({ mode: 'refresh' }))
      .catch((e) => {
        setError(e instanceof Error ? e.message : 'Не удалось обновить данные пакета');
      });
  }, [flushPersistDebounced, load, setError]);

  const closeWorkOrdersHub = useCallback(() => {
    if (workOrdersHubListSurface) {
      onWorkOrdersHubListClose?.();
      return;
    }
    setWorkOrdersHubOpen(false);
  }, [workOrdersHubListSurface, onWorkOrdersHubListClose, setWorkOrdersHubOpen]);

  /**
   * Закрытие «Анкет» из списка: сначала сбрасываем отложенное сохранение анкет
   * (иначе правки за последние 300 мс теряются при анмаунте), затем уведомляем
   * список (перезагрузка — чтобы обновились цвета заполненности анкет).
   */
  const closeQuestionnairesHub = useCallback(() => {
    if (questionnairesHubListSurface) {
      void flushPersistDebounced()
        .catch((e) => {
          setError(e instanceof Error ? e.message : 'Не удалось сохранить данные пакета');
        })
        .finally(() => {
          onQuestionnairesHubListUpdated?.();
        });
      onQuestionnairesHubListClose?.();
      return;
    }
    setQuestionnairesHubOpen(false);
  }, [
    questionnairesHubListSurface,
    flushPersistDebounced,
    onQuestionnairesHubListClose,
    onQuestionnairesHubListUpdated,
    setError,
    setQuestionnairesHubOpen,
  ]);

  return {
    getLiveFormForHub,
    getLivePersistOptionsForHub,
    openPackageHub,
    handlePackageHubUpdated,
    closeWorkOrdersHub,
    closeQuestionnairesHub,
  };
}
