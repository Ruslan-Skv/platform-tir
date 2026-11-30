-- Привязка карточек «Наши направления» к разделам навигации + переключатель счётчика товаров

ALTER TABLE "home_direction_images" ADD COLUMN "navigation_item_id" TEXT;
ALTER TABLE "home_direction_images" ADD COLUMN "navigation_dropdown_item_id" TEXT;
ALTER TABLE "home_direction_images" ADD COLUMN "navigation_dropdown_sub_item_id" TEXT;
ALTER TABLE "home_direction_images" ADD COLUMN "show_product_count" BOOLEAN NOT NULL DEFAULT false;

ALTER TABLE "home_direction_images" ADD CONSTRAINT "home_direction_images_navigation_item_id_fkey" FOREIGN KEY ("navigation_item_id") REFERENCES "navigation_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "home_direction_images" ADD CONSTRAINT "home_direction_images_navigation_dropdown_item_id_fkey" FOREIGN KEY ("navigation_dropdown_item_id") REFERENCES "navigation_dropdown_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "home_direction_images" ADD CONSTRAINT "home_direction_images_navigation_dropdown_sub_item_id_fkey" FOREIGN KEY ("navigation_dropdown_sub_item_id") REFERENCES "navigation_dropdown_sub_items"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Гарантируем наличие строк для всех направлений (картинку могли не загружать)
INSERT INTO "home_direction_images" ("id", "slug", "imageUrl", "updatedAt")
VALUES
  (md5(random()::text || clock_timestamp()::text || 'furniture'), 'furniture', '', now()),
  (md5(random()::text || clock_timestamp()::text || 'repair'), 'repair', '', now()),
  (md5(random()::text || clock_timestamp()::text || 'doors'), 'doors', '', now()),
  (md5(random()::text || clock_timestamp()::text || 'windows'), 'windows', '', now()),
  (md5(random()::text || clock_timestamp()::text || 'ceilings'), 'ceilings', '', now()),
  (md5(random()::text || clock_timestamp()::text || 'blinds'), 'blinds', '', now())
ON CONFLICT ("slug") DO NOTHING;

-- Автопривязка по совпадению URL раздела навигации (только верхний уровень)
UPDATE "home_direction_images" d SET "navigation_item_id" = n."id" FROM "navigation_items" n WHERE d."slug" = 'furniture' AND n."href" = '/furniture';
UPDATE "home_direction_images" d SET "navigation_item_id" = n."id" FROM "navigation_items" n WHERE d."slug" = 'repair' AND n."href" = '/catalog/services';
UPDATE "home_direction_images" d SET "navigation_item_id" = n."id" FROM "navigation_items" n WHERE d."slug" = 'windows' AND n."href" = '/windows';
UPDATE "home_direction_images" d SET "navigation_item_id" = n."id" FROM "navigation_items" n WHERE d."slug" = 'ceilings' AND n."href" = '/stretch-ceilings';
UPDATE "home_direction_images" d SET "navigation_item_id" = n."id" FROM "navigation_items" n WHERE d."slug" = 'blinds' AND n."href" = '/blinds';
