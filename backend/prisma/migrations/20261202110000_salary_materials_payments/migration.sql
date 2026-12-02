-- Расчёт з/п за оплаты «Материалов»: записи журнала ДП с направлением «Материалы» (договоров
-- у них нет, поэтому «Материалы» не направление). Менеджеру и ведущему специалисту начисляется
-- % от суммы оплаты — ставки действуют по периодам, как остальные общие параметры, и берутся
-- на дату оплаты. Налог к «Материалам» по умолчанию не применяется.
-- Существующие периоды получают нулевые ставки: начислений не было и не появится, пока
-- суперадмин не задаст проценты.

-- AlterTable: ставки «Материалов» в периодах общих параметров
ALTER TABLE "salary_global_params" ADD COLUMN     "materialsManagerPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "materialsVsPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
ADD COLUMN     "materialsTaxEnforced" BOOLEAN NOT NULL DEFAULT false;

-- AlterTable: ведущий специалист по «Материалам» (назначение, не датировано — как бригадир)
ALTER TABLE "salary_global_settings" ADD COLUMN     "materialsLeadSpecialistUserId" TEXT;

-- AddForeignKey
ALTER TABLE "salary_global_settings" ADD CONSTRAINT "salary_global_settings_materialsLeadSpecialistUserId_fkey" FOREIGN KEY ("materialsLeadSpecialistUserId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
