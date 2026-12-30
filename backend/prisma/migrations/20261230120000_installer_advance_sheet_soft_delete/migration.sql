-- Мягкое удаление ошибочной ведомости авансов (без выданных строк): ведомость
-- остаётся в «Расчётниках мастеров» со статусом «Удалена» и пропадает из
-- невыплаченных (чипы план-графика ремонта, автообъединение за день).

-- AlterTable
ALTER TABLE "installer_advance_sheets" ADD COLUMN "deletedAt" TIMESTAMP(3);
ALTER TABLE "installer_advance_sheets" ADD COLUMN "deletedById" TEXT;

-- CreateIndex
CREATE INDEX "installer_advance_sheets_deletedAt_idx" ON "installer_advance_sheets"("deletedAt");

-- AddForeignKey
ALTER TABLE "installer_advance_sheets" ADD CONSTRAINT "installer_advance_sheets_deletedById_fkey" FOREIGN KEY ("deletedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
