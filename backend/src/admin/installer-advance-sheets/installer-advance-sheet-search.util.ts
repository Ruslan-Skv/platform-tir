import { Prisma } from '@prisma/client';

/** Часть where ведомости с условием поиска (ключ OR), когда запрос непустой. */
export type InstallerAdvanceSheetSearchWhere = Pick<Prisma.InstallerAdvanceSheetWhereInput, 'OR'>;

/**
 * Поиск ведомостей — общий для списка и корзины: № ведомости («42» или
 * «Ведомость № 42»), мастер, № договора, заказчик, назначение выдачи строк
 * без договора. Пустой запрос ничего не отсекает.
 */
export function installerAdvanceSheetSearchWhere(
  search: string | null | undefined,
): InstallerAdvanceSheetSearchWhere {
  const q = search?.trim();
  if (!q) return {};
  const number = Number.parseInt(q, 10);
  return {
    OR: [
      // Номер ведомости («42» или «Ведомость № 42»)
      ...(Number.isFinite(number) && String(number) === q ? [{ number }] : []),
      { installer: { fullName: { contains: q, mode: 'insensitive' } } },
      {
        items: {
          some: { package: { formData: { path: ['contract', 'number'], string_contains: q } } },
        },
      },
      {
        items: {
          some: {
            package: { formData: { path: ['customer', 'fullName'], string_contains: q } },
          },
        },
      },
      // Назначение выдачи строк без договора
      { items: { some: { purpose: { contains: q, mode: 'insensitive' } } } },
    ],
  };
}
