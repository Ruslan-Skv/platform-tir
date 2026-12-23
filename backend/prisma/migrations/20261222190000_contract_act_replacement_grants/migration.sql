-- Замена неверного акта в договоре — по просьбе менеджера: супер-админ открывает замену
-- для конкретного акта (начала работ / сдачи-приёмки) конкретного договора, после чего
-- акт можно один раз заменить (новая дата и файл). Разрешение расходуется после замены.
-- actReplacementGrants — JSON: { workStart?: { grantedById, grantedAt },
--                                contractClose?: { grantedById, grantedAt } } либо NULL.

-- AlterTable
ALTER TABLE "contract_document_packages" ADD COLUMN "actReplacementGrants" JSONB;
