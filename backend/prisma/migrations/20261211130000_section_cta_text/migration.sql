-- Заголовок и текст блока «Поможем …» управляются из админки во всех разделах.
-- В «Ремонт квартир» (service_catalog_block) эти поля были и раньше; здесь добавляем их
-- в «Окна», «Натяжные потолки», «Жалюзи» и «Мебель». Пока поля пустые (NULL),
-- на странице показываются прежние стандартные заголовок и текст.

-- AlterTable
ALTER TABLE "windows_page_block" ADD COLUMN     "ctaTitle" TEXT,
    ADD COLUMN     "ctaText" TEXT;

-- AlterTable
ALTER TABLE "stretch_ceilings_page_block" ADD COLUMN     "ctaTitle" TEXT,
    ADD COLUMN     "ctaText" TEXT;

-- AlterTable
ALTER TABLE "blinds_page_block" ADD COLUMN     "ctaTitle" TEXT,
    ADD COLUMN     "ctaText" TEXT;

-- AlterTable
ALTER TABLE "furniture_page_block" ADD COLUMN     "ctaTitle" TEXT,
    ADD COLUMN     "ctaText" TEXT;
