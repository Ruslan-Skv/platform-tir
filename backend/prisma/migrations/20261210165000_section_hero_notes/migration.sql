-- Пункты с иконками в шапке разделов «Мебель», «Окна» и «Натяжные потолки»
-- («Бесплатный замер», «Гарантия до 15 лет» и т.п.) редактируются из админки.
-- Раньше они были зашиты в шаблоны страниц.

-- AlterTable
ALTER TABLE "furniture_page_block" ADD COLUMN     "heroNotes" JSONB;

-- AlterTable
ALTER TABLE "stretch_ceilings_page_block" ADD COLUMN     "heroNotes" JSONB;

-- AlterTable
ALTER TABLE "windows_page_block" ADD COLUMN     "heroNotes" JSONB;

-- Пункты, которые до этого были зашиты в шаблоны, переносятся в новые колонки,
-- чтобы вид страниц не изменился. icon — имя иконки из общего справочника
-- (serviceCatalogIconMap на фронтенде).
UPDATE "furniture_page_block" SET
  "heroNotes" = $notes$[{"icon":"ClipboardDocumentCheck","text":"Бесплатный замер и 3D-проект"},{"icon":"WrenchScrewdriver","text":"Собственное производство"},{"icon":"Clock","text":"Изготовление от 14 дней"},{"icon":"ShieldCheck","text":"Гарантия до 5 лет"},{"icon":"CurrencyDollar","text":"Рассрочка"}]$notes$::jsonb
WHERE "id" = 'main' AND "heroNotes" IS NULL;

UPDATE "windows_page_block" SET
  "heroNotes" = $notes$[{"icon":"ShieldCheck","text":"Монтаж по стандартам"},{"icon":"Clock","text":"Бесплатный замер"},{"icon":"CheckBadge","text":"Гарантия на окна и работы"}]$notes$::jsonb
WHERE "id" = 'main' AND "heroNotes" IS NULL;

UPDATE "stretch_ceilings_page_block" SET
  "heroNotes" = $notes$[{"icon":"Clock","text":"Бесплатный замер"},{"icon":"Truck","text":"Монтаж за 1 день"},{"icon":"ShieldCheck","text":"Гарантия до 15 лет"},{"icon":"CurrencyDollar","text":"Без предоплаты"}]$notes$::jsonb
WHERE "id" = 'main' AND "heroNotes" IS NULL;
