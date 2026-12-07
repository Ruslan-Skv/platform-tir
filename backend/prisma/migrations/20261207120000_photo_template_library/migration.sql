-- Библиотека шаблонов рамки для фото «Наши работы»: вместо единственной строки
-- photo_template_settings — любое число шаблонов; у фото — ссылка на шаблон, в который оно вставлено.

-- CreateTable
CREATE TABLE "photo_templates" (
    "id" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "document" JSONB NOT NULL,
    "isEnabled" BOOLEAN NOT NULL DEFAULT true,
    "isDefault" BOOLEAN NOT NULL DEFAULT false,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    CONSTRAINT "photo_templates_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photo_template_fonts" (
    "id" TEXT NOT NULL,
    "family" TEXT NOT NULL,
    "weight" INTEGER NOT NULL DEFAULT 400,
    "style" TEXT NOT NULL DEFAULT 'normal',
    "url" TEXT NOT NULL,
    "fileName" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "photo_template_fonts_pkey" PRIMARY KEY ("id")
);

-- AlterTable
ALTER TABLE "photos" ADD COLUMN "templateId" TEXT;

-- Перенос прежнего единственного шаблона (строка main) в библиотеку.
-- Выключенный шаблон (enabled = false в конфиге) остаётся выключенным.
INSERT INTO "photo_templates" (
    "id", "name", "document", "isEnabled", "isDefault", "sortOrder", "createdAt", "updatedAt"
)
SELECT
    'legacy-main',
    'Шаблон фото',
    s."config",
    CASE WHEN s."config"->>'enabled' = 'false' THEN false ELSE true END,
    true,
    0,
    s."updatedAt",
    s."updatedAt"
FROM "photo_template_settings" s
WHERE s."id" = 'main'
ON CONFLICT ("id") DO NOTHING;

-- Шрифты, загруженные в прежний раздел, — в общую библиотеку шрифтов.
INSERT INTO "photo_template_fonts" (
    "id", "family", "weight", "style", "url", "fileName", "createdAt"
)
SELECT
    'legacy-font-' || (f."value"->>'id'),
    btrim(f."value"->>'family'),
    CASE WHEN (f."value"->'weight')::text ~ '^[0-9]{3,4}$' THEN (f."value"->>'weight')::integer ELSE 400 END,
    CASE WHEN f."value"->>'style' = 'italic' THEN 'italic' ELSE 'normal' END,
    f."value"->>'url',
    COALESCE(f."value"->>'fileName', ''),
    s."updatedAt"
FROM "photo_template_settings" s,
    jsonb_array_elements(
        CASE
            WHEN jsonb_typeof(s."config"->'fonts') = 'array' THEN s."config"->'fonts'
            ELSE '[]'::jsonb
        END
    ) AS f("value")
WHERE s."id" = 'main'
  AND btrim(COALESCE(f."value"->>'family', '')) <> ''
  AND COALESCE(f."value"->>'url', '') <> ''
ON CONFLICT ("id") DO NOTHING;

-- Фото, вставленные в рамку до библиотеки, ссылаются на перенесённый шаблон —
-- иначе «Подогнать кадр» не узнает, каким шаблоном собран кадр.
UPDATE "photos"
SET "templateId" = 'legacy-main'
WHERE "framing" IS NOT NULL
  AND "originalImageUrl" IS NOT NULL
  AND EXISTS (SELECT 1 FROM "photo_template_settings" WHERE "id" = 'main');

-- DropTable
DROP TABLE "photo_template_settings";
