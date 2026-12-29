/**
 * Привязка карточки клиента к договору (см. usePackageProfileDirectoryHandlers):
 * флажок «Только привязать карточку, не меняя данные договора».
 */
import { act, renderHook } from '@testing-library/react';

import type { CrmCustomerDetail } from '@/shared/api/admin-crm';

import { defaultPackageFormData } from '../../form/defaults';
import { usePackageProfileDirectoryHandlers } from './usePackageProfileDirectoryHandlers';

/** Карточка с другими адресом и форматом телефона — как в CRM, не как в договоре. */
const CUSTOMER = {
  id: 'cm_customer_1',
  firstName: 'Наталья',
  lastName: 'Фомина',
  phone: '8(902)-130-26-05',
  phones: ['8(902)-130-26-05'],
  extendedProfile: {
    type: 'PERSON',
    address: 'г. Мурманск, З.Космодемьянской, д. 26, кв. 41',
    objectAddresses: ['г. Мурманск, З.Космодемьянской, д. 26, кв. 41'],
  },
} as unknown as CrmCustomerDetail;

function mount({ signedDocsLocked = false } = {}) {
  const form = defaultPackageFormData();
  form.customer.fullName = 'Фомина Наталья Викторовна';
  form.object.objectAddress = 'Г.Мурманск ул З.Космодемьянской 26-41';
  const setForm = jest.fn();
  const touchPackageData = jest.fn();
  const setLinkedCrmCustomerId = jest.fn();
  const { result } = renderHook(() =>
    usePackageProfileDirectoryHandlers({
      form,
      setForm,
      formRef: { current: form },
      signedDocsLocked,
      touchPackageData,
      executorProfiles: [],
      signatoryProfiles: [],
      setLinkedCrmCustomerId,
    })
  );
  return { result, form, setForm, touchPackageData, setLinkedCrmCustomerId };
}

describe('usePackageProfileDirectoryHandlers — «Только привязать карточку»', () => {
  it('ставит привязку и планирует сохранение, не трогая данные договора', () => {
    const { result, form, setForm, touchPackageData, setLinkedCrmCustomerId } = mount();

    act(() => result.current.handleCrmCustomerLinkOnly(CUSTOMER));

    expect(setLinkedCrmCustomerId).toHaveBeenCalledWith('cm_customer_1');
    expect(touchPackageData).toHaveBeenCalledTimes(1);
    expect(setForm).not.toHaveBeenCalled();
    expect(form.customer.fullName).toBe('Фомина Наталья Викторовна');
    expect(form.object.objectAddress).toBe('Г.Мурманск ул З.Космодемьянской 26-41');
  });

  it('подписанный договор закрыт и для привязки', () => {
    const { result, setForm, touchPackageData, setLinkedCrmCustomerId } = mount({
      signedDocsLocked: true,
    });

    act(() => result.current.handleCrmCustomerLinkOnly(CUSTOMER));

    expect(setLinkedCrmCustomerId).not.toHaveBeenCalled();
    expect(touchPackageData).not.toHaveBeenCalled();
    expect(setForm).not.toHaveBeenCalled();
  });
});
