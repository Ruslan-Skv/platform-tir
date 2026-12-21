-- Внешние каналы (email/Telegram/MAX) для уведомлений о сбоях резервного копирования на сервере (scripts/backup.sh)

ALTER TABLE "external_notify_settings" ADD COLUMN "backupNotifyEmails" JSONB,
ADD COLUMN "backupNotifyTelegramIds" JSONB,
ADD COLUMN "backupNotifyMaxIds" JSONB;
