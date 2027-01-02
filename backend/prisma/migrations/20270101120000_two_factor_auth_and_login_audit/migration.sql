-- Двухфакторная аутентификация (TOTP) и журнал входов.
--
-- user_two_factor: секрет приложения-аутентификатора (зашифрован на уровне приложения),
--   последний принятый шаг TOTP (защита от повтора кода) и хеши резервных кодов.
-- auth_two_factor_challenges: промежуточный шаг входа — пароль/OAuth приняты, ждём код 2FA
--   (или обязательную настройку 2FA для роли).
-- auth_login_events: журнал успешных и неудачных попыток входа (пароль, регистрация, OAuth, 2FA).
-- auth_settings.twoFactorRequiredRoles: роли, для которых 2FA обязательна (по умолчанию —
--   SUPER_ADMIN и ADMIN; при первом входе таким пользователям предлагается настроить 2FA).

-- CreateEnum
CREATE TYPE "AuthTwoFactorChallengeKind" AS ENUM ('VERIFY', 'ENROLL');

-- CreateEnum
CREATE TYPE "AuthLoginMethod" AS ENUM ('PASSWORD', 'REGISTER', 'YANDEX', 'SBER');

-- AlterTable
ALTER TABLE "auth_settings" ADD COLUMN     "twoFactorRequiredRoles" TEXT[] DEFAULT ARRAY['SUPER_ADMIN', 'ADMIN']::TEXT[];

-- CreateTable
CREATE TABLE "user_two_factor" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "secret" TEXT NOT NULL,
    "lastUsedStep" INTEGER NOT NULL DEFAULT 0,
    "backupCodes" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "enabledAt" TIMESTAMP(3),
    "lastUsedAt" TIMESTAMP(3),

    CONSTRAINT "user_two_factor_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_two_factor_challenges" (
    "id" TEXT NOT NULL,
    "userId" TEXT NOT NULL,
    "tokenHash" TEXT NOT NULL,
    "kind" "AuthTwoFactorChallengeKind" NOT NULL,
    "loginMethod" "AuthLoginMethod" NOT NULL,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "expiresAt" TIMESTAMP(3) NOT NULL,
    "consumedAt" TIMESTAMP(3),
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_two_factor_challenges_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "auth_login_events" (
    "id" TEXT NOT NULL,
    "userId" TEXT,
    "email" TEXT,
    "method" "AuthLoginMethod" NOT NULL,
    "success" BOOLEAN NOT NULL,
    "failureReason" TEXT,
    "twoFactor" BOOLEAN NOT NULL DEFAULT false,
    "ip" TEXT,
    "userAgent" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "auth_login_events_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "user_two_factor_userId_key" ON "user_two_factor"("userId");

-- CreateIndex
CREATE UNIQUE INDEX "auth_two_factor_challenges_tokenHash_key" ON "auth_two_factor_challenges"("tokenHash");

-- CreateIndex
CREATE INDEX "auth_two_factor_challenges_userId_idx" ON "auth_two_factor_challenges"("userId");

-- CreateIndex
CREATE INDEX "auth_two_factor_challenges_expiresAt_idx" ON "auth_two_factor_challenges"("expiresAt");

-- CreateIndex
CREATE INDEX "auth_login_events_userId_createdAt_idx" ON "auth_login_events"("userId", "createdAt");

-- CreateIndex
CREATE INDEX "auth_login_events_createdAt_idx" ON "auth_login_events"("createdAt");

-- AddForeignKey
ALTER TABLE "user_two_factor" ADD CONSTRAINT "user_two_factor_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_two_factor_challenges" ADD CONSTRAINT "auth_two_factor_challenges_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "auth_login_events" ADD CONSTRAINT "auth_login_events_userId_fkey" FOREIGN KEY ("userId") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE;

