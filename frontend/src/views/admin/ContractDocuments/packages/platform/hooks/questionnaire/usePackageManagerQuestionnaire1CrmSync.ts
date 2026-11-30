import { useCallback, useRef } from 'react';

import type { PackageManagerQuestionnaire1Block } from '../../form/packageForm';
import { persistManagerQuestionnaire1ToCrmCustomer } from '../../questionnaires/crmManagerQuestionnaire1';

export type UsePackageManagerQuestionnaire1CrmSyncOptions = {
  linkedCrmCustomerIdRef: React.MutableRefObject<string | null>;
};

/**
 * Синхронизация опросника с карточкой клиента CRM — только по кнопке
 * «Сохранить» (автосохранения анкет нет): правки запоминаются и уходят
 * в CRM при сохранении вместе с формой пакета.
 */
export function usePackageManagerQuestionnaire1CrmSync({
  linkedCrmCustomerIdRef,
}: UsePackageManagerQuestionnaire1CrmSyncOptions) {
  const mq1CrmSyncBlockRef = useRef<PackageManagerQuestionnaire1Block | null>(null);

  /** Запомнить правку опросника — блок уйдёт в CRM при «Сохранить». */
  const captureManagerQuestionnaire1ForCrmSync = useCallback(
    (block: PackageManagerQuestionnaire1Block) => {
      mq1CrmSyncBlockRef.current = block;
    },
    []
  );

  /** Отправить накопленные правки опросника в карточку клиента (при «Сохранить»). */
  const flushManagerQuestionnaire1CrmSync = useCallback(async () => {
    const customerId = linkedCrmCustomerIdRef.current?.trim();
    const block = mq1CrmSyncBlockRef.current;
    if (!customerId || !block) return;
    mq1CrmSyncBlockRef.current = null;
    await persistManagerQuestionnaire1ToCrmCustomer(customerId, block);
  }, [linkedCrmCustomerIdRef]);

  /** Сбросить накопленные правки (форма перезагружена с сервера). */
  const resetManagerQuestionnaire1CrmSync = useCallback(() => {
    mq1CrmSyncBlockRef.current = null;
  }, []);

  return {
    captureManagerQuestionnaire1ForCrmSync,
    flushManagerQuestionnaire1CrmSync,
    resetManagerQuestionnaire1CrmSync,
  };
}
