import { Prisma } from '@prisma/client';

import { searchLookalikeVariants } from '../../common/utils/search-text.util';

/**
 * Условия `where.OR` поиска журнала ДП.
 *
 * По снимкам записи: номер договора, заказчик, основание, примечание, получатель з/п —
 * журнал ищет по ним без чтения пакетов. Снимок мог устареть (номер договора сменили
 * после оплаты), поэтому записи-оплаты ищутся и по актуальным номеру и заказчику пакета.
 *
 * Буквы-двойники («р»/«p») в номере набирают в обеих раскладках, а колонки БД
 * не нормализовать — ищем по всем вариантам строки с двойниками в обоих алфавитах.
 */
export async function moneyMovementSearchConditions(input: {
  search: string;
  /** Id пакетов, у которых актуальные номер или заказчик содержат строку поиска. */
  findLivePackageIds: (query: string) => Promise<string[]>;
}): Promise<Prisma.MoneyMovementWhereInput[]> {
  const variants = searchLookalikeVariants(input.search);
  const livePackageIds = [
    ...new Set((await Promise.all(variants.map(input.findLivePackageIds))).flat()),
  ];
  const bySnapshotFields = (variant: string): Prisma.MoneyMovementWhereInput[] => [
    { contractNumber: { contains: variant, mode: 'insensitive' } },
    { customerName: { contains: variant, mode: 'insensitive' } },
    { basis: { contains: variant, mode: 'insensitive' } },
    { notes: { contains: variant, mode: 'insensitive' } },
    { salaryRecipientName: { contains: variant, mode: 'insensitive' } },
  ];
  return [
    ...variants.flatMap(bySnapshotFields),
    ...(livePackageIds.length
      ? [{ packageId: { in: livePackageIds }, sourceId: { not: null } }]
      : []),
  ];
}
