-- Кнопки мобильного меню публичного сайта: нижняя панель и блок «Прочее» (ширина ≤768px).
-- Раньше состав обоих списков был зашит во фронтенде, и новые разделы (Окна, Потолки, Жалюзи,
-- Мебель…) на телефоне не были доступны вовсе. Теперь раскладкой управляет админка
-- (Меню навигации → Мобильное меню). Кнопка-ссылка на раздел меню: kind = 'nav' + navigationItemId;
-- служебная кнопка (корзина, избранное, замер…): kind = 'system' + systemCode.
-- Пункт меню без строки получает размещение по умолчанию — «Прочее» (mobile-nav-layout.ts).

-- CreateTable
CREATE TABLE "mobile_nav_items" (
    "id" TEXT NOT NULL,
    "kind" TEXT NOT NULL,
    "navigationItemId" TEXT,
    "systemCode" TEXT,
    "placement" TEXT NOT NULL,
    "sortOrder" INTEGER NOT NULL DEFAULT 0,
    "label" TEXT,
    "icon" TEXT,

    CONSTRAINT "mobile_nav_items_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "mobile_nav_items_navigationItemId_key" ON "mobile_nav_items"("navigationItemId");

-- CreateIndex
CREATE UNIQUE INDEX "mobile_nav_items_systemCode_key" ON "mobile_nav_items"("systemCode");

-- CreateIndex
CREATE INDEX "mobile_nav_items_placement_sortOrder_idx" ON "mobile_nav_items"("placement", "sortOrder");

-- AddForeignKey
ALTER TABLE "mobile_nav_items" ADD CONSTRAINT "mobile_nav_items_navigationItemId_fkey" FOREIGN KEY ("navigationItemId") REFERENCES "navigation_items"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Служебные кнопки — как в прежней зашитой панели:
-- внизу «Сравнить», «Избранное», «Корзина»; в «Прочее» — чат, замер, звонок и «Админка».
INSERT INTO "mobile_nav_items" ("id", "kind", "systemCode", "placement", "sortOrder") VALUES
  ('mobile-nav-system-compare',      'system', 'compare',      'bottom', 1000),
  ('mobile-nav-system-favorites',    'system', 'favorites',    'bottom', 1001),
  ('mobile-nav-system-cart',         'system', 'cart',         'bottom', 1002),
  ('mobile-nav-system-chat-support', 'system', 'chat-support', 'more',   1000),
  ('mobile-nav-system-measurement',  'system', 'measurement',  'more',   1001),
  ('mobile-nav-system-callback',     'system', 'callback',     'more',   1002),
  ('mobile-nav-system-admin',        'system', 'admin',        'more',   1003);

-- Кнопки-ссылки — разделы меню навигации (только видимые в шапке). Внизу остаются «Каталог» и
-- «Ремонт квартир» (sortOrder пункта меню — вслед за ними идут служебные от 1000). В «Прочее»
-- первыми, как в прежней панели, стоят блог (в мобильном меню он назывался «Полезные статьи»)
-- и «Наши работы» (10 и 11), за ними — остальные разделы (20 + sortOrder), которые раньше на
-- телефоне не показывались. Подпись и иконка для известных разделов — короткие, чтобы кнопка
-- помещалась в панель; для прочих — название пункта и иконка по умолчанию на фронте.
INSERT INTO "mobile_nav_items" ("id", "kind", "navigationItemId", "placement", "sortOrder", "label", "icon")
SELECT
  'mobile-nav-nav-' || n."id",
  'nav',
  n."id",
  CASE
    WHEN n."href" IN ('/catalog/products', '/catalog/services') THEN 'bottom'
    ELSE 'more'
  END,
  CASE
    WHEN n."href" = '/blog' THEN 10
    WHEN n."href" = '/photo' THEN 11
    WHEN n."href" IN ('/catalog/products', '/catalog/services') THEN n."sortOrder"
    ELSE 20 + n."sortOrder"
  END,
  CASE n."href"
    WHEN '/blog' THEN 'Полезные статьи'
    WHEN '/windows' THEN 'Окна'
    WHEN '/stretch-ceilings' THEN 'Потолки'
    WHEN '/blinds' THEN 'Жалюзи'
    WHEN '/furniture' THEN 'Мебель'
    ELSE NULL
  END,
  CASE n."href"
    WHEN '/catalog/products' THEN 'RectangleGroup'
    WHEN '/catalog/services' THEN 'Home'
    WHEN '/blog' THEN 'UsefulArticles'
    WHEN '/photo' THEN 'OurWorks'
    WHEN '/promotions' THEN 'Tag'
    WHEN '/windows' THEN 'Window'
    WHEN '/stretch-ceilings' THEN 'Cube'
    WHEN '/blinds' THEN 'ViewColumns'
    WHEN '/furniture' THEN 'CubeTransparent'
    ELSE NULL
  END
FROM "navigation_items" n
WHERE n."isActive" = true;
