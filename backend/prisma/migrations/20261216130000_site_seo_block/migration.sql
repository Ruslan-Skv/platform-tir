-- CreateTable
CREATE TABLE "site_seo_block" (
    "id" TEXT NOT NULL DEFAULT 'main',
    "metaTitle" TEXT NOT NULL,
    "metaDescription" TEXT NOT NULL,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "site_seo_block_pkey" PRIMARY KEY ("id")
);

-- Начальные значения — те, что были зашиты в metadata сайта
INSERT INTO "site_seo_block" ("id", "metaTitle", "metaDescription", "updatedAt")
VALUES (
    'main',
    'Территория интерьерных решений',
    'Платформа для дизайна интерьеров и покупки товаров',
    CURRENT_TIMESTAMP
);
