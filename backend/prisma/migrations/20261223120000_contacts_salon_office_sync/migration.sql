-- Контакты публичного сайта: режим работы салона — по графику офиса и менеджеров
-- (синхронизация с «Рабочими днями», admin/settings/work-days) либо вручную.
-- workingHoursMode — OFFICE (по умолчанию) или MANUAL:
--   OFFICE  — недельный график офиса, индивидуальные графики менеджеров, согласованные заявки
--             (плавающий выходной, поздний выход, ранний уход), больничные, отпуска и праздники;
--   MANUAL  — три строки режима и временные периоды, введённые вручную.
-- officeId — офис, чей график задаёт режим салона на сайте.
-- contact_salon_managers.userId — аккаунт сотрудника, по которому на сайте показываются
-- график, выходные и поздние выходы этого менеджера. Имя на сайте (name) — отдельное поле.

-- CreateEnum
CREATE TYPE "ContactWorkingHoursMode" AS ENUM ('OFFICE', 'MANUAL');

-- AlterTable
ALTER TABLE "contact_salons"
  ADD COLUMN "officeId" TEXT,
  ADD COLUMN "workingHoursMode" "ContactWorkingHoursMode" NOT NULL DEFAULT 'OFFICE';

-- AlterTable
ALTER TABLE "contact_salon_managers" ADD COLUMN "userId" TEXT;

-- CreateIndex
CREATE INDEX "contact_salons_officeId_idx" ON "contact_salons"("officeId");

-- CreateIndex
CREATE INDEX "contact_salon_managers_userId_idx" ON "contact_salon_managers"("userId");

-- AddForeignKey
ALTER TABLE "contact_salons" ADD CONSTRAINT "contact_salons_officeId_fkey" FOREIGN KEY ("officeId") REFERENCES "offices"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "contact_salon_managers" ADD CONSTRAINT "contact_salon_managers_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
