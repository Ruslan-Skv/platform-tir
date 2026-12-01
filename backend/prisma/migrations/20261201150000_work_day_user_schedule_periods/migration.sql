-- Индивидуальные графики сотрудников становятся периодами с датами действия,
-- чтобы смена графика не пересчитывала учёт рабочих дней за прошлые периоды.
-- Прежние «свои графики» (флаг useCustomWorkSchedule на users) переносятся
-- одним периодом без границ («с начала учёта, бессрочно») — история считается
-- так же, как до миграции. Порядок операций важен: сначала перенос, потом удаление.

-- CreateTable
CREATE TABLE "work_day_user_schedule_periods" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "dateFrom" DATE,
    "dateTo" DATE,
    "weeklySchedule" JSONB NOT NULL,
    "createdById" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "work_day_user_schedule_periods_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "work_day_user_schedule_periods_userId_dateFrom_idx" ON "work_day_user_schedule_periods"("userId", "dateFrom");

-- CreateIndex
CREATE INDEX "work_day_user_schedule_periods_dateTo_idx" ON "work_day_user_schedule_periods"("dateTo");

-- AddForeignKey
ALTER TABLE "work_day_user_schedule_periods" ADD CONSTRAINT "work_day_user_schedule_periods_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "work_day_user_schedule_periods" ADD CONSTRAINT "work_day_user_schedule_periods_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Перенос прежних «своих графиков» в периоды. Недельный график собирается так же,
-- как это делал резолв: день берётся из сохранённого JSON, а отсутствующие дни
-- и поля дополняются из старых плоских полей (пустой список дней = пн–пт,
-- допуск по умолчанию — из общих настроек).
WITH "legacy" AS (
    SELECT
        u."id",
        COALESCE(u."workDayWeeklySchedule", '{}'::jsonb) AS "weekly",
        u."workDayStartTime",
        u."workDayEndTime",
        CASE
            WHEN COALESCE(cardinality(u."workDaysOfWeek"), 0) = 0 THEN ARRAY[1, 2, 3, 4, 5]::INTEGER[]
            ELSE u."workDaysOfWeek"
        END AS "days",
        COALESCE(
            u."gracePeriodMinutes",
            (SELECT s."defaultGracePeriodMinutes" FROM "work_day_settings" s WHERE s."id" = 'main'),
            10
        ) AS "grace"
    FROM "users" u
    WHERE u."useCustomWorkSchedule" = true
),
"built" AS (
    SELECT
        l."id",
        jsonb_build_object(
            '1', jsonb_build_object('enabled', COALESCE((l."weekly"->'1'->>'enabled')::boolean, 1 = ANY(l."days")), 'startTime', COALESCE(l."weekly"->'1'->>'startTime', l."workDayStartTime", '09:00'), 'endTime', COALESCE(l."weekly"->'1'->>'endTime', l."workDayEndTime", '18:00'), 'gracePeriodMinutes', COALESCE((l."weekly"->'1'->>'gracePeriodMinutes')::integer, l."grace")),
            '2', jsonb_build_object('enabled', COALESCE((l."weekly"->'2'->>'enabled')::boolean, 2 = ANY(l."days")), 'startTime', COALESCE(l."weekly"->'2'->>'startTime', l."workDayStartTime", '09:00'), 'endTime', COALESCE(l."weekly"->'2'->>'endTime', l."workDayEndTime", '18:00'), 'gracePeriodMinutes', COALESCE((l."weekly"->'2'->>'gracePeriodMinutes')::integer, l."grace")),
            '3', jsonb_build_object('enabled', COALESCE((l."weekly"->'3'->>'enabled')::boolean, 3 = ANY(l."days")), 'startTime', COALESCE(l."weekly"->'3'->>'startTime', l."workDayStartTime", '09:00'), 'endTime', COALESCE(l."weekly"->'3'->>'endTime', l."workDayEndTime", '18:00'), 'gracePeriodMinutes', COALESCE((l."weekly"->'3'->>'gracePeriodMinutes')::integer, l."grace")),
            '4', jsonb_build_object('enabled', COALESCE((l."weekly"->'4'->>'enabled')::boolean, 4 = ANY(l."days")), 'startTime', COALESCE(l."weekly"->'4'->>'startTime', l."workDayStartTime", '09:00'), 'endTime', COALESCE(l."weekly"->'4'->>'endTime', l."workDayEndTime", '18:00'), 'gracePeriodMinutes', COALESCE((l."weekly"->'4'->>'gracePeriodMinutes')::integer, l."grace")),
            '5', jsonb_build_object('enabled', COALESCE((l."weekly"->'5'->>'enabled')::boolean, 5 = ANY(l."days")), 'startTime', COALESCE(l."weekly"->'5'->>'startTime', l."workDayStartTime", '09:00'), 'endTime', COALESCE(l."weekly"->'5'->>'endTime', l."workDayEndTime", '18:00'), 'gracePeriodMinutes', COALESCE((l."weekly"->'5'->>'gracePeriodMinutes')::integer, l."grace")),
            '6', jsonb_build_object('enabled', COALESCE((l."weekly"->'6'->>'enabled')::boolean, 6 = ANY(l."days")), 'startTime', COALESCE(l."weekly"->'6'->>'startTime', l."workDayStartTime", '09:00'), 'endTime', COALESCE(l."weekly"->'6'->>'endTime', l."workDayEndTime", '18:00'), 'gracePeriodMinutes', COALESCE((l."weekly"->'6'->>'gracePeriodMinutes')::integer, l."grace")),
            '7', jsonb_build_object('enabled', COALESCE((l."weekly"->'7'->>'enabled')::boolean, 7 = ANY(l."days")), 'startTime', COALESCE(l."weekly"->'7'->>'startTime', l."workDayStartTime", '09:00'), 'endTime', COALESCE(l."weekly"->'7'->>'endTime', l."workDayEndTime", '18:00'), 'gracePeriodMinutes', COALESCE((l."weekly"->'7'->>'gracePeriodMinutes')::integer, l."grace"))
        ) AS "weeklySchedule"
    FROM "legacy" l
)
INSERT INTO "work_day_user_schedule_periods" (
    "id",
    "userId",
    "dateFrom",
    "dateTo",
    "weeklySchedule",
    "createdAt",
    "updatedAt"
)
SELECT
    md5(random()::text || clock_timestamp()::text),
    b."id",
    NULL,
    NULL,
    b."weeklySchedule",
    NOW(),
    NOW()
FROM "built" b;

-- AlterTable: старые поля графика сотрудника больше не используются
ALTER TABLE "users" DROP COLUMN "gracePeriodMinutes",
DROP COLUMN "useCustomWorkSchedule",
DROP COLUMN "workDayEndTime",
DROP COLUMN "workDayStartTime",
DROP COLUMN "workDayWeeklySchedule",
DROP COLUMN "workDaysOfWeek";
