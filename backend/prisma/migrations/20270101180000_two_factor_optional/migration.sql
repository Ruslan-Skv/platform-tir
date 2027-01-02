-- 2FA по умолчанию никому не обязательна: вход работает как прежде.
-- Обязательность по ролям включается вручную: «Настройки → Авторизация и безопасность».
-- Строки, получившие прежний дефолт (SUPER_ADMIN, ADMIN), сбрасываем — чтобы работающий
-- экземпляр не начал требовать настройку 2FA после обновления.
ALTER TABLE "auth_settings" ALTER COLUMN "twoFactorRequiredRoles" SET DEFAULT ARRAY[]::TEXT[];

UPDATE "auth_settings"
SET "twoFactorRequiredRoles" = ARRAY[]::TEXT[]
WHERE "twoFactorRequiredRoles" = ARRAY['SUPER_ADMIN', 'ADMIN']::TEXT[];
