-- Уведомление «Невыход на работу»: рабочий день не открыт спустя 60 минут после начала по графику.
-- Записи WorkDay за такой день нет, поэтому событие хранится отдельной таблицей.

-- AlterTable
ALTER TABLE "admin_notifications_block" ADD COLUMN "notifyOnWorkDayNoShow" BOOLEAN NOT NULL DEFAULT true;
ALTER TABLE "user_admin_notification_override" ADD COLUMN "notifyOnWorkDayNoShow" BOOLEAN NOT NULL DEFAULT true;

-- CreateTable
CREATE TABLE "work_day_no_show_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "workDate" DATE NOT NULL,
    "expectedStart" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "work_day_no_show_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "work_day_no_show_events_userId_workDate_key" ON "work_day_no_show_events"("userId", "workDate");

-- CreateIndex
CREATE INDEX "work_day_no_show_events_createdAt_idx" ON "work_day_no_show_events"("createdAt");

-- AddForeignKey
ALTER TABLE "work_day_no_show_events" ADD CONSTRAINT "work_day_no_show_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
