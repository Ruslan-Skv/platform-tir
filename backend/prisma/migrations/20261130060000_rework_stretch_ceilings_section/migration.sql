-- Переработка раздела «Натяжные потолки»: уход от привязки к производителям и ценам.
-- Вместо колонок таблицы сравнения — универсальные JSON-блоки (преимущества,
-- сравнение с альтернативами, конструкции, световые решения).
-- Калькулятор по умолчанию выключен (включается в админке).

-- AlterTable
ALTER TABLE "stretch_ceilings_page_block" DROP COLUMN "comparisonShowTexture",
DROP COLUMN "comparisonShowWidth",
DROP COLUMN "comparisonShowPrice",
DROP COLUMN "comparisonShowCountry";
ALTER TABLE "stretch_ceilings_page_block" ADD COLUMN "advantagesShow" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "advantagesTitle" TEXT,
ADD COLUMN "advantages" JSONB,
ADD COLUMN "comparisonItems" JSONB,
ADD COLUMN "constructionsShow" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "constructionsTitle" TEXT,
ADD COLUMN "constructions" JSONB,
ADD COLUMN "lightingShow" BOOLEAN NOT NULL DEFAULT true,
ADD COLUMN "lightingTitle" TEXT,
ADD COLUMN "lighting" JSONB;
ALTER TABLE "stretch_ceilings_page_block" ALTER COLUMN "calcShow" SET DEFAULT false;

-- Калькулятор отключаем: страница больше не привязана к конкретным ценам
UPDATE "stretch_ceilings_page_block" SET "calcShow" = false;
