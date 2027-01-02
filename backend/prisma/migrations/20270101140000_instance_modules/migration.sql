-- Модули экземпляра: какие направления бизнеса и инструменты админки включены.
-- Строка с enabled=false скрывает модуль (ресурсы админки и публичные разделы); нет строки — модуль включён.
-- Для работающего экземпляра ничего не меняется: все модули включены.

-- CreateTable
CREATE TABLE "instance_modules" (
    "code" TEXT NOT NULL,
    "enabled" BOOLEAN NOT NULL DEFAULT true,
    "updatedAt" TIMESTAMP(3) NOT NULL,
    "updatedById" TEXT,

    CONSTRAINT "instance_modules_pkey" PRIMARY KEY ("code")
);

-- AddForeignKey
ALTER TABLE "instance_modules" ADD CONSTRAINT "instance_modules_updatedById_fkey" FOREIGN KEY ("updatedById") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;
