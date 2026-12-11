// Декораторы class-validator/class-transformer читают метаданные через Reflect —
// в приложении полифилл подключает Nest, в тесте DTO он не импортируется.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateContractDocumentPackageInstallerAdvanceDto } from './create-contract-document-package-installer-advance.dto';
import { UpdateContractDocumentPackageInstallerAdvanceDto } from './update-contract-document-package-installer-advance.dto';

const AMOUNT_PAYLOAD = {
  installerId: 'installer-1',
  paidAt: '2026-12-11',
  paymentMethod: 'CASH',
} as const;

/** Поля с ошибками валидации — с настройками глобального ValidationPipe. */
async function invalidFields<T extends object>(cls: new () => T, payload: Record<string, unknown>) {
  const dto = plainToInstance(cls, payload);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return errors.map((error) => error.property);
}

describe('CreateContractDocumentPackageInstallerAdvanceDto', () => {
  it('сумма — со знаком: аванс и удержание проходят', async () => {
    await expect(
      invalidFields(CreateContractDocumentPackageInstallerAdvanceDto, {
        ...AMOUNT_PAYLOAD,
        amount: 15000,
      }),
    ).resolves.toEqual([]);
    await expect(
      invalidFields(CreateContractDocumentPackageInstallerAdvanceDto, {
        ...AMOUNT_PAYLOAD,
        amount: -1500.5,
      }),
    ).resolves.toEqual([]);
  });

  it('нулевая сумма не проходит — запись должна быть авансом или удержанием', async () => {
    await expect(
      invalidFields(CreateContractDocumentPackageInstallerAdvanceDto, {
        ...AMOUNT_PAYLOAD,
        amount: 0,
      }),
    ).resolves.toEqual(['amount']);
  });

  it('сумма — не более двух знаков после запятой (как DECIMAL(12,2))', async () => {
    await expect(
      invalidFields(CreateContractDocumentPackageInstallerAdvanceDto, {
        ...AMOUNT_PAYLOAD,
        amount: 10.005,
      }),
    ).resolves.toEqual(['amount']);
  });
});

describe('UpdateContractDocumentPackageInstallerAdvanceDto', () => {
  it('сумма необязательна, но если передана — со знаком и не ноль', async () => {
    await expect(
      invalidFields(UpdateContractDocumentPackageInstallerAdvanceDto, {}),
    ).resolves.toEqual([]);
    await expect(
      invalidFields(UpdateContractDocumentPackageInstallerAdvanceDto, { amount: -1500 }),
    ).resolves.toEqual([]);
    await expect(
      invalidFields(UpdateContractDocumentPackageInstallerAdvanceDto, { amount: 0 }),
    ).resolves.toEqual(['amount']);
  });
});
