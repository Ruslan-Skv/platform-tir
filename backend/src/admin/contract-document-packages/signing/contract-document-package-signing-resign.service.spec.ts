import { ContractDocumentPackageStatus } from '@prisma/client';

import { ContractDocumentPackageSigningReSignService } from './contract-document-package-signing-resign.service';

const PACKAGE_ID = 'pkg-re-sign';
const CONCLUDED_AT = '2026-12-25T08:15:39.999Z';

/** Форма договора после отмены подписания: дата в поле прежняя, подписание сброшено. */
function revertedFormData(): Record<string, unknown> {
  return {
    contract: { number: '3742п-11', date: '25.12.2026', totalAmount: '22000' },
    contractConcludedAt: '',
    contractPaidAt: '',
    estimate: { selectedPresetIds: ['est_main'], snapshot: { total: 11000 } },
    addendumSlots: [{ status: 'OPEN', signedAt: '', paidAt: '' }],
  };
}

function signedFormData(): Record<string, unknown> {
  return {
    contract: { number: '3742п-11', date: '25.12.2026', totalAmount: '21336' },
    contractConcludedAt: CONCLUDED_AT,
    contractPaidAt: '',
    estimateFrozenAt: '2026-12-25T08:15:45.215Z',
    estimate: { selectedPresetIds: ['est_main'], snapshot: { total: 10512.6 } },
    addendumSlots: [{ status: 'PAID', signedAt: '2026-12-26T10:00:00.000Z', paidAt: '' }],
  };
}

function makeHarness(params: {
  status?: ContractDocumentPackageStatus;
  signedVersion?: Record<string, unknown> | null;
  currentFormData?: Record<string, unknown>;
}) {
  const row = {
    id: PACKAGE_ID,
    status: params.status ?? ContractDocumentPackageStatus.IN_PROGRESS,
    formData: params.currentFormData ?? revertedFormData(),
  };
  const crud = {
    findOne: jest.fn().mockImplementation(async () => ({ ...row })),
    update: jest.fn().mockResolvedValue(undefined),
  };
  const versionFindFirst = jest
    .fn()
    .mockResolvedValue(
      params.signedVersion === null
        ? null
        : { id: 'ver_1', formData: params.signedVersion ?? signedFormData() },
    );
  const prisma = { contractDocumentPackageVersion: { findFirst: versionFindFirst } };
  const service = new ContractDocumentPackageSigningReSignService(prisma as never, crud as never);
  return { service, crud, versionFindFirst };
}

describe('ContractDocumentPackageSigningReSignService.reSign', () => {
  it('подписывает договор повторно: прежняя дата и суммы из снимка, правки сохраняются', async () => {
    const current = { ...revertedFormData(), _linkedCrmCustomerId: 'cm_customer_1' };
    const { service, crud } = makeHarness({ currentFormData: current });

    await service.reSign(PACKAGE_ID, 'admin-1');

    expect(crud.update).toHaveBeenCalledTimes(1);
    const [id, dto, savedById, actorRole, extraData, options] = crud.update.mock.calls[0];
    expect(id).toBe(PACKAGE_ID);
    expect(dto).toMatchObject({
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
      recordVersion: true,
    });
    const saved = dto.formData as Record<string, unknown>;
    expect(saved.contractConcludedAt).toBe(CONCLUDED_AT);
    expect(saved.estimateFrozenAt).toBe('2026-12-25T08:15:45.215Z');
    expect(saved.estimate).toEqual(signedFormData().estimate);
    expect((saved.contract as Record<string, unknown>).totalAmount).toBe('21336');
    expect(saved.addendumSlots).toEqual(signedFormData().addendumSlots);
    expect(saved._linkedCrmCustomerId).toBe('cm_customer_1');
    expect(savedById).toBe('admin-1');
    expect(actorRole).toBe('SUPER_ADMIN');
    expect(extraData).toBeUndefined();
    expect(options).toEqual({ skipSigningDateRule: true });
  });

  it('берёт последнюю версию с состоянием «Подписан»', async () => {
    const { service, versionFindFirst } = makeHarness({});

    await service.reSign(PACKAGE_ID, 'admin-1');

    expect(versionFindFirst).toHaveBeenCalledWith({
      where: { packageId: PACKAGE_ID, status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED },
      orderBy: { versionNumber: 'desc' },
    });
  });

  it('договор не «В работе» — отказ, ничего не подписывает', async () => {
    const { service, crud } = makeHarness({
      status: ContractDocumentPackageStatus.CONTRACT_CONCLUDED,
    });

    await expect(service.reSign(PACKAGE_ID, 'admin-1')).rejects.toThrow(
      'Повторное подписание доступно только после отмены подписания',
    );
    expect(crud.update).not.toHaveBeenCalled();
  });

  it('нет снимка подписанного состояния — подписать обычным способом', async () => {
    const { service, crud } = makeHarness({ signedVersion: null });

    await expect(service.reSign(PACKAGE_ID, 'admin-1')).rejects.toThrow(
      'Нет снимка предыдущего подписания',
    );
    expect(crud.update).not.toHaveBeenCalled();
  });

  it('дата заключения изменена после отмены — отказ с прежней датой', async () => {
    const current = revertedFormData();
    current.contract = { ...(current.contract as Record<string, unknown>), date: '29.12.2026' };
    const { service, crud } = makeHarness({ currentFormData: current });

    await expect(service.reSign(PACKAGE_ID, 'admin-1')).rejects.toThrow(
      'Дата заключения изменена после отмены подписания',
    );
    expect(crud.update).not.toHaveBeenCalled();
  });
});
