-- Контакты публичного сайта (админка: Контент → Контакты; страница /contacts):
-- * менеджер — «Чем занимается» (responsibilities) и фото (photoUrl);
-- * салон — несколько фото (images, JSON-массив string[]) вместо единственного imageUrl.
--   Первое фото — основное.
-- Единственное фото, загруженное раньше, переносится в список первым. Колонку «imageUrl»
-- не удаляем: данные из неё перенесены, сама колонка больше не используется.

-- AlterTable
ALTER TABLE "contact_salons" ADD COLUMN "images" JSONB NOT NULL DEFAULT '[]';
ALTER TABLE "contact_salon_managers" ADD COLUMN "responsibilities" TEXT, ADD COLUMN "photoUrl" TEXT;

-- Ранее загруженное одиночное фото — первым в списке
UPDATE "contact_salons"
SET "images" = to_jsonb(ARRAY["imageUrl"])
WHERE "imageUrl" IS NOT NULL AND btrim("imageUrl") <> '';
