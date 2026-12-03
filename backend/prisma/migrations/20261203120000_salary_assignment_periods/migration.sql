-- Назначения получателей фондов з/п (ведущие специалисты направлений, ведущий по «Материалам»,
-- бригадир) становятся периодами с датами действия — как ставки, налог и оклады: в расчёте
-- получатель берётся на дату события (заключение / закрытие / доп. соглашение, оплата
-- «Материалов»), поэтому смена сотрудника не пересчитывает прошедшие месяцы.
-- Текущие назначения переносятся одним периодом без границ («с начала учёта, бессрочно») —
-- расчёт за прошедшие периоды считается так же, как до миграции.
-- Порядок операций важен: сначала перенос, потом удаление старых колонок.

-- CreateEnum
CREATE TYPE "SalaryAssignmentKind" AS ENUM ('LEAD', 'MATERIALS_LEAD', 'BRIGADIER');

-- CreateTable
CREATE TABLE "salary_person_assignments" (
    "id" TEXT NOT NULL,
    "kind" "SalaryAssignmentKind" NOT NULL,
    "categoryId" TEXT,
    "userId" TEXT,
    "dateFrom" DATE,
    "dateTo" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "salary_person_assignments_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "salary_person_assignments_kind_categoryId_dateFrom_idx" ON "salary_person_assignments"("kind", "categoryId", "dateFrom");

-- CreateIndex
CREATE INDEX "salary_person_assignments_dateTo_idx" ON "salary_person_assignments"("dateTo");

-- AddForeignKey
ALTER TABLE "salary_person_assignments" ADD CONSTRAINT "salary_person_assignments_categoryId_fkey" FOREIGN KEY ("categoryId") REFERENCES "salary_categories"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "salary_person_assignments" ADD CONSTRAINT "salary_person_assignments_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Перенос ведущих специалистов направлений: по одному бессрочному периоду на назначенное направление.
INSERT INTO "salary_person_assignments" (
    "id", "kind", "categoryId", "userId", "dateFrom", "dateTo", "createdAt", "updatedAt"
)
SELECT
    md5(random()::text || clock_timestamp()::text), 'LEAD', c."id", c."leadSpecialistUserId", NULL, NULL,
    c."updatedAt", c."updatedAt"
FROM "salary_categories" c
WHERE c."leadSpecialistUserId" IS NOT NULL;

-- Перенос ведущего специалиста по «Материалам» и бригадира.
INSERT INTO "salary_person_assignments" (
    "id", "kind", "categoryId", "userId", "dateFrom", "dateTo", "createdAt", "updatedAt"
)
SELECT
    md5(random()::text || clock_timestamp()::text), 'MATERIALS_LEAD', NULL, s."materialsLeadSpecialistUserId", NULL, NULL,
    s."updatedAt", s."updatedAt"
FROM "salary_global_settings" s
WHERE s."materialsLeadSpecialistUserId" IS NOT NULL;

INSERT INTO "salary_person_assignments" (
    "id", "kind", "categoryId", "userId", "dateFrom", "dateTo", "createdAt", "updatedAt"
)
SELECT
    md5(random()::text || clock_timestamp()::text), 'BRIGADIER', NULL, s."brigadierUserId", NULL, NULL,
    s."updatedAt", s."updatedAt"
FROM "salary_global_settings" s
WHERE s."brigadierUserId" IS NOT NULL;

-- AlterTable: назначения перенесены в salary_person_assignments
ALTER TABLE "salary_categories" DROP CONSTRAINT "salary_categories_leadSpecialistUserId_fkey",
DROP COLUMN "leadSpecialistUserId";

ALTER TABLE "salary_global_settings" DROP CONSTRAINT "salary_global_settings_brigadierUserId_fkey",
DROP CONSTRAINT "salary_global_settings_materialsLeadSpecialistUserId_fkey",
DROP COLUMN "brigadierUserId",
DROP COLUMN "materialsLeadSpecialistUserId";
