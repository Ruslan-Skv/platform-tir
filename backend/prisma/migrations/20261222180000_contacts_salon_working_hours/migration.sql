-- Контакты публичного сайта: режим работы каждого салона — свой (может отличаться от общего
-- режима в подвале сайта) и временные режимы на период (отпуск, праздники).
-- workingHoursWeekdays / Saturday / Sunday — строки стандартного режима («пн-пт: 11-19»);
-- пустые — на сайте берётся общий режим из подвала (FooterBlock).
-- temporaryWorkingHours — JSON-массив временных режимов:
--   { title, dateFrom, dateTo, weekdays, saturday, sunday } — период включительно, даты ГГГГ-ММ-ДД.
-- Пока временный режим действует, на сайте показываются и он, и стандартный режим салона.

-- AlterTable
ALTER TABLE "contact_salons"
  ADD COLUMN "workingHoursWeekdays" TEXT,
  ADD COLUMN "workingHoursSaturday" TEXT,
  ADD COLUMN "workingHoursSunday" TEXT,
  ADD COLUMN "temporaryWorkingHours" JSONB NOT NULL DEFAULT '[]';
