// Декораторы class-validator/class-transformer читают метаданные через Reflect —
// в приложении полифилл подключает Nest, в тесте DTO он не импортируется.
import 'reflect-metadata';
import { plainToInstance } from 'class-transformer';
import { validate } from 'class-validator';

import { QueryReconciliationDto } from './reconciliation.dto';

/** Разбор запроса с настройками глобального ValidationPipe. */
function parseQuery(payload: Record<string, unknown>): QueryReconciliationDto {
  return plainToInstance(QueryReconciliationDto, payload, { enableImplicitConversion: true });
}

/** Поля с ошибками валидации — с настройками глобального ValidationPipe. */
async function invalidFields(query: QueryReconciliationDto): Promise<string[]> {
  const errors = await validate(query, { whitelist: true, forbidNonWhitelisted: true });
  return errors.map((error) => error.property);
}

describe('QueryReconciliationDto', () => {
  it('пустая «дата до» — это открытый период, а не некорректная дата', async () => {
    const query = parseQuery({ dateFrom: '2026-12-01', dateTo: '' });

    await expect(invalidFields(query)).resolves.toEqual([]);
    expect(query.dateTo).toBeUndefined();
  });

  it('«дата до» необязательна, «дата от» обязательна', async () => {
    await expect(invalidFields(parseQuery({ dateFrom: '2026-12-01' }))).resolves.toEqual([]);
    await expect(invalidFields(parseQuery({ dateTo: '2026-12-31' }))).resolves.toEqual([
      'dateFrom',
    ]);
    await expect(
      invalidFields(parseQuery({ dateFrom: '', dateTo: '2026-12-31' })),
    ).resolves.toEqual(['dateFrom']);
  });

  it('некорректная дата не проходит валидацию', async () => {
    const query = parseQuery({ dateFrom: '2026-12-01', dateTo: 'завтра' });

    await expect(invalidFields(query)).resolves.toEqual(['dateTo']);
  });

  it('лаг приходит числом', async () => {
    const query = parseQuery({ dateFrom: '2026-12-01', dateTo: '2026-12-31', lagDays: '5' });

    await expect(invalidFields(query)).resolves.toEqual([]);
    expect(query.lagDays).toBe(5);
  });
});
