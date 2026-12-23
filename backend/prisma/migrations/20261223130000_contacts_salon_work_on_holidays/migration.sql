-- Контакты публичного сайта: индивидуальный режим салона в праздники.
-- Праздничные дни объявляются в «Рабочих днях» (work_day_holidays) и по умолчанию закрывают
-- все салоны. workOnHolidays = true — этот салон в праздники работает по своему обычному графику.
-- Особые периоды на отдельные даты (например, салон работает 2 января) задаются
-- в temporaryWorkingHours — они действуют и для режима по офису, и для ручного.

-- AlterTable
ALTER TABLE "contact_salons" ADD COLUMN "workOnHolidays" BOOLEAN NOT NULL DEFAULT false;
