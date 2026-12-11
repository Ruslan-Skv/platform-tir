// Декораторы class-validator/class-transformer читают метаданные через Reflect —
// в приложении полифилл подключает Nest, в тесте DTO он не импортируется.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { CreateInstallerAdvanceSheetItemDto } from './installer-advance-sheet-items.dto';

/** Поля с ошибками валидации — с настройками глобального ValidationPipe. */
async function invalidFields(payload: Record<string, unknown>): Promise<string[]> {
  const dto = plainToInstance(CreateInstallerAdvanceSheetItemDto, payload);
  const errors = await validate(dto, { whitelist: true, forbidNonWhitelisted: true });
  return errors.map((error) => error.property);
}

describe('CreateInstallerAdvanceSheetItemDto', () => {
  it('сумма — со знаком: аванс и удержание проходят', async () => {
    await expect(invalidFields({ packageId: 'pkg-1', amount: 5000 })).resolves.toEqual([]);
    await expect(invalidFields({ packageId: 'pkg-1', amount: -5000.5 })).resolves.toEqual([]);
    await expect(invalidFields({ purpose: 'Удержание за брак', amount: -1500 })).resolves.toEqual(
      [],
    );
  });

  it('нулевая сумма не проходит — строка должна быть авансом или удержанием', async () => {
    await expect(invalidFields({ packageId: 'pkg-1', amount: 0 })).resolves.toEqual(['amount']);
  });

  it('сумма — не более двух знаков после запятой (как DECIMAL(12,2))', async () => {
    await expect(invalidFields({ packageId: 'pkg-1', amount: 10.005 })).resolves.toEqual([
      'amount',
    ]);
  });
});
