-- Разряд мастеров направления «Ремонт» становится периодами с датами действия: заказ-наряды
-- договоров считают разряд на дату договора, и смена разряда больше не пересчитывает
-- ранее заключённые договоры.
-- Текущий разряд переносится одним периодом без границ («с начала учёта, бессрочно») —
-- начисления по всем договорам считаются так же, как до миграции.
-- Колонка grade в installer_masters остаётся: в ней хранится разряд, действующий сегодня
-- (для списков и план-графов); сервис поддерживает её актуальной.

-- CreateTable
CREATE TABLE "installer_master_grades" (
    "id" TEXT NOT NULL,
    "installerId" TEXT NOT NULL,
    "grade" TEXT NOT NULL,
    "dateFrom" DATE,
    "dateTo" DATE,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "installer_master_grades_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "installer_master_grades_installerId_dateFrom_idx" ON "installer_master_grades"("installerId", "dateFrom");

-- CreateIndex
CREATE INDEX "installer_master_grades_dateTo_idx" ON "installer_master_grades"("dateTo");

-- AddForeignKey
ALTER TABLE "installer_master_grades" ADD CONSTRAINT "installer_master_grades_installerId_fkey" FOREIGN KEY ("installerId") REFERENCES "installer_masters"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Перенос текущего разряда: по одному бессрочному периоду на мастера.
-- Заглушка «—» (разряд не используется) периодом не становится.
INSERT INTO "installer_master_grades" (
    "id", "installerId", "grade", "dateFrom", "dateTo", "createdAt", "updatedAt"
)
SELECT
    md5(random()::text || clock_timestamp()::text), m."id", m."grade", NULL, NULL,
    m."createdAt", m."updatedAt"
FROM "installer_masters" m
WHERE m."grade" <> '—';
