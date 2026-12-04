-- Шаблон рамки для фото раздела «Наши работы» и параметры кадра у фото.
-- config шаблона — единственная строка `main`; framing/originalImageUrl заполняются
-- при загрузке фото через шаблон, у старых фото остаются NULL.

-- AlterTable
ALTER TABLE "photos" ADD COLUMN     "framing" JSONB,
ADD COLUMN     "originalImageUrl" TEXT;

-- CreateTable
CREATE TABLE "photo_template_settings" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "config" JSONB NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "photo_template_settings_pkey" PRIMARY KEY ("id")
);
