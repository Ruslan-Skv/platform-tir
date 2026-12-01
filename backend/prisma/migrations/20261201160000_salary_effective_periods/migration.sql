-- Настройки расчёта з/п становятся периодами с датами действия, чтобы смена налога,
-- премий, ставок направлений, правил по офисам, окладов и планов не пересчитывала
-- прошедшие месяцы: в расчёте значения берутся на дату события.
-- Текущие значения переносятся одним периодом без границ («с начала учёта, бессрочно») —
-- расчёт за прошедшие периоды считается так же, как до миграции.
-- Порядок операций важен: сначала перенос, потом удаление старых колонок.

-- CreateTable
CREATE TABLE "salary_global_params" (
    "id" TEXT NOT NULL,
    "dateFrom" DATE,
    "dateTo" DATE,
    "taxPercent" DECIMAL(5,2) NOT NULL DEFAULT 8,
    "workModeEnforced" BOOLEAN NOT NULL DEFAULT false,
    "workModePenaltyRub" DECIMAL(12,2) NOT NULL DEFAULT 50,
    "autoCloseEnforced" BOOLEAN NOT NULL DEFAULT false,
    "autoClosePenaltyRub" DECIMAL(12,2) NOT NULL DEFAULT 50,
    "cashQrBonusEnforced" BOOLEAN NOT NULL DEFAULT true,
    "cashQrBonusPercent" DECIMAL(5,2) NOT NULL DEFAULT 0.5,
    "truancyEnforced" BOOLEAN NOT NULL DEFAULT false,
    "salesBonusFirstPlace" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "salesBonusSecondPlace" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "salesBonusThirdPlace" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "salesBonusMinSales" DECIMAL(12,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_global_params_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "salary_category_rates" (
    "id" TEXT NOT NULL,
    "categoryId" TEXT NOT NULL,
    "dateFrom" DATE,
    "dateTo" DATE,
    "vsPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "splitSign" DECIMAL(4,2) NOT NULL DEFAULT 0.7,
    "splitClose" DECIMAL(4,2) NOT NULL DEFAULT 0.3,
    "managerPercent" DECIMAL(5,2) NOT NULL DEFAULT 3,
    "surveyorPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "brigadierPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "minPrepaidPercent" DECIMAL(5,2) NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_category_rates_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "salary_global_params_dateFrom_idx" ON "salary_global_params"("dateFrom");

-- CreateIndex
CREATE INDEX "salary_global_params_dateTo_idx" ON "salary_global_params"("dateTo");

-- CreateIndex
CREATE INDEX "salary_category_rates_categoryId_dateFrom_idx" ON "salary_category_rates"("categoryId", "dateFrom");

-- CreateIndex
CREATE INDEX "salary_category_rates_dateTo_idx" ON "salary_category_rates"("dateTo");

-- AddForeignKey
ALTER TABLE "salary_category_rates" ADD CONSTRAINT "salary_category_rates_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "salary_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Перенос текущих общих параметров (строка-синглтон) в первый бессрочный период.
-- Если синглтона ещё нет (БД без расчёта з/п) — период создаётся приложением при первом открытии настроек.
INSERT INTO "salary_global_params" (
    "id", "dateFrom", "dateTo",
    "taxPercent", "workModeEnforced", "workModePenaltyRub", "autoCloseEnforced", "autoClosePenaltyRub",
    "cashQrBonusEnforced", "cashQrBonusPercent", "truancyEnforced",
    "salesBonusFirstPlace", "salesBonusSecondPlace", "salesBonusThirdPlace", "salesBonusMinSales",
    "createdAt", "updatedAt"
)
SELECT
    md5(random()::text || clock_timestamp()::text), NULL, NULL,
    s."taxPercent", s."workModeEnforced", s."workModePenaltyRub", s."autoCloseEnforced", s."autoClosePenaltyRub",
    s."cashQrBonusEnforced", s."cashQrBonusPercent", s."truancyEnforced",
    s."salesBonusFirstPlace", s."salesBonusSecondPlace", s."salesBonusThirdPlace", s."salesBonusMinSales",
    s."createdAt", s."updatedAt"
FROM "salary_global_settings" s;

-- Перенос текущих ставок направлений: по одному бессрочному периоду на направление.
INSERT INTO "salary_category_rates" (
    "id", "categoryId", "dateFrom", "dateTo",
    "vsPercent", "splitSign", "splitClose", "managerPercent", "surveyorPercent", "brigadierPercent", "minPrepaidPercent",
    "createdAt", "updatedAt"
)
SELECT
    md5(random()::text || clock_timestamp()::text), c."id", NULL, NULL,
    c."vsPercent", c."splitSign", c."splitClose", c."managerPercent", c."surveyorPercent", c."brigadierPercent", c."minPrepaidPercent",
    c."createdAt", c."updatedAt"
FROM "salary_categories" c;

-- AlterTable: периоды действия у правил по офисам, окладов и планов.
-- Существующие записи получают открытые границы (NULL) — «с начала учёта, бессрочно».
ALTER TABLE "salary_rate_rules" ADD COLUMN     "dateFrom" DATE,
ADD COLUMN     "dateTo" DATE;

ALTER TABLE "salary_employee_salaries" ADD COLUMN     "dateFrom" DATE,
ADD COLUMN     "dateTo" DATE;

ALTER TABLE "salary_manager_sales_plans" ADD COLUMN     "dateFrom" DATE,
ADD COLUMN     "dateTo" DATE;

-- DropIndex: у сотрудника может быть несколько периодов оклада / плана
DROP INDEX "salary_employee_salaries_userId_key";

DROP INDEX "salary_manager_sales_plans_userId_key";

-- CreateIndex
CREATE INDEX "salary_employee_salaries_userId_dateFrom_idx" ON "salary_employee_salaries"("userId", "dateFrom");

-- CreateIndex
CREATE INDEX "salary_employee_salaries_dateTo_idx" ON "salary_employee_salaries"("dateTo");

-- CreateIndex
CREATE INDEX "salary_manager_sales_plans_userId_dateFrom_idx" ON "salary_manager_sales_plans"("userId", "dateFrom");

-- CreateIndex
CREATE INDEX "salary_manager_sales_plans_dateTo_idx" ON "salary_manager_sales_plans"("dateTo");

-- AlterTable: старые колонки параметров больше не используются (перенесены в периоды)
ALTER TABLE "salary_global_settings" DROP COLUMN "autoCloseEnforced",
DROP COLUMN "autoClosePenaltyRub",
DROP COLUMN "cashQrBonusEnforced",
DROP COLUMN "cashQrBonusPercent",
DROP COLUMN "salesBonusFirstPlace",
DROP COLUMN "salesBonusMinSales",
DROP COLUMN "salesBonusSecondPlace",
DROP COLUMN "salesBonusThirdPlace",
DROP COLUMN "taxPercent",
DROP COLUMN "truancyEnforced",
DROP COLUMN "workModeEnforced",
DROP COLUMN "workModePenaltyRub";

-- AlterTable: ставки направления перенесены в salary_category_rates
ALTER TABLE "salary_categories" DROP COLUMN "brigadierPercent",
DROP COLUMN "managerPercent",
DROP COLUMN "minPrepaidPercent",
DROP COLUMN "splitClose",
DROP COLUMN "splitSign",
DROP COLUMN "surveyorPercent",
DROP COLUMN "vsPercent";
