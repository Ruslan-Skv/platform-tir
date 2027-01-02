-- Профиль компании — владельца экземпляра (singleton-строка id='main').
-- Название, короткое название, город, телефон, email, домен и логотипы берутся из этой таблицы
-- вместо вшитых в код строк: так один и тот же код запускается для разных компаний.
-- Существующему экземпляру профиль заполняется прежними значениями — ничего не меняется.

-- CreateTable
CREATE TABLE "company_profile" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "name" TEXT NOT NULL DEFAULT '',
    "shortName" TEXT NOT NULL DEFAULT '',
    "city" TEXT NOT NULL DEFAULT '',
    "phone" TEXT NOT NULL DEFAULT '',
    "email" TEXT NOT NULL DEFAULT '',
    "domain" TEXT NOT NULL DEFAULT '',
    "logoUrl" TEXT,
    "logoDarkUrl" TEXT,
    "icon192Url" TEXT,
    "icon512Url" TEXT,
    "faviconUrl" TEXT,
    "ogImageUrl" TEXT,
    "yandexMetrikaCounterId" TEXT,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "company_profile_pkey" PRIMARY KEY ("id")
);

-- AddForeignKey
ALTER TABLE "company_profile" ADD CONSTRAINT "company_profile_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- Пресет встроенных фирменных материалов: «tir» — логотип и фото-макет, вшитые в интерфейс
-- (для экземпляра, который работал до появления профиля компании); пусто — логотип
-- берётся из logoUrl, а без него показывается короткое название.
ALTER TABLE "company_profile" ADD COLUMN "brandPreset" TEXT NOT NULL DEFAULT '';

-- Начальное заполнение: бренд, который раньше был вшит в код, подставляется только
-- уже работающему экземпляру (в базе есть пользователи) — на сайте ничего не меняется,
-- включая встроенные фирменные материалы и значки (файлы лежат в frontend/public/brand).
-- Новый экземпляр начинает с пустым профилем: его заполняет
-- мастер первого входа.
INSERT INTO "company_profile" ("id", "name", "shortName", "city", "phone", "email", "domain", "brandPreset",
    "faviconUrl", "icon192Url", "icon512Url", "ogImageUrl", "updatedAt")
SELECT 'main', 'Территория интерьерных решений', 'ТИР', 'Мурманск', '8 (8152) 60-12-70', 'skvirya@mail.ru', '601270.ru', 'tir',
    '/brand/favicon.ico', '/brand/icon-192.png', '/brand/icon-512.png', '/brand/og-default.jpg', NOW()
WHERE EXISTS (SELECT 1 FROM "users")
ON CONFLICT ("id") DO NOTHING;
