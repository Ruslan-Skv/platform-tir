#!/bin/bash
# Резервное копирование PostgreSQL, загрузок и конфигурации
# Запуск: ./scripts/backup.sh
# Для cron: 0 2 * * * /home/ruslan/platform-tir/scripts/backup.sh
#
# 1) Локально в backups/ (старше RETENTION_DAYS, по умолчанию 7, — удаляются).
# 2) В S3 (Selectel), если в .env задан BACKUP_S3_BUCKET — scripts/backup-offsite.sh.
# О любом сбое — уведомление через scripts/notify.sh (адресаты — из админки: Telegram, MAX, email) и ненулевой код выхода.

set -Ee
cd "$(dirname "$0")/.."

COMPOSE_FILES="-f docker-compose.infra.yml -f docker-compose.prod.yml"
if [ -f docker-compose.ssl.yml ]; then
  COMPOSE_FILES="$COMPOSE_FILES -f docker-compose.ssl.yml"
fi

# Значение переменной: из окружения, иначе из .env
env_value() {
  local value="${!1}"
  if [ -z "$value" ] && [ -f .env ]; then
    value=$(grep "^$1=" .env 2>/dev/null | cut -d= -f2- | tr -d '\r"' | head -1)
  fi
  printf '%s' "$value"
}

log() { echo "[$(date '+%Y-%m-%d %H:%M:%S')] $*"; }
die() {
  REASON="$*"
  log "ОШИБКА: $*"
  exit 1
}

# POSTGRES_USER и POSTGRES_DB из .env
POSTGRES_USER=$(env_value POSTGRES_USER)
POSTGRES_DB=$(env_value POSTGRES_DB)
POSTGRES_USER=${POSTGRES_USER:-platform_user}
POSTGRES_DB=${POSTGRES_DB:-platform_tir}

BACKUP_DIR="backups"
RETENTION_DAYS=$(env_value RETENTION_DAYS)
RETENTION_DAYS=${RETENTION_DAYS:-7}
DATE=$(date +%Y%m%d_%H%M)

PG_FILE="$BACKUP_DIR/postgres_${DATE}.sql"
UPLOADS_FILE="$BACKUP_DIR/uploads_${DATE}.tar.gz"
CONFIG_FILE="$BACKUP_DIR/config_${DATE}.tar.gz"

mkdir -p "$BACKUP_DIR"

# Не запускать второй раз, пока идёт предыдущий: выгрузка в S3 может занять десятки минут
exec 9>"$BACKUP_DIR/.backup.lock"
if command -v flock >/dev/null 2>&1 && ! flock -n 9; then
  log "ОШИБКА: предыдущий запуск backup.sh ещё выполняется"
  scripts/notify.sh "Бэкап platform-tir не запущен" "Предыдущий запуск ещё выполняется — возможно, он завис:
  ps aux | grep -E 'backup.sh|rclone'" || true
  exit 1
fi

REASON=""
NOTIFY=1
# Сбой любой команды — уведомление администратору (scripts/notify.sh) и ненулевой код выхода
trap 'REASON="строка $LINENO: $BASH_COMMAND"' ERR
on_exit() {
  rc=$?
  rm -f "$PG_FILE.part" "$UPLOADS_FILE.part" "$CONFIG_FILE.part"
  if [ "$rc" -ne 0 ] && [ "$NOTIFY" = 1 ]; then
    log "Резервное копирование НЕ завершено (код $rc). $REASON"
    scripts/notify.sh "Бэкап platform-tir упал" "Причина: $REASON (код $rc).
Подробности — в журнале (backups/backup.log при запуске из cron)." || true
  fi
  exit "$rc"
}
trap on_exit EXIT

log "Начало резервного копирования..."

# PostgreSQL. Дамп сначала пишется во временный файл: pg_dump завершает его служебной строкой
# «PostgreSQL database dump complete» (после неё идёт ещё \unrestrict) — если строки нет, дамп оборван
# stdin у docker закрываем (< /dev/null): docker compose exec пересылает его контейнеру, а при запуске скрипта
# в фоне из терминала (./scripts/backup.sh &) чтение терминала останавливает скрипт (SIGTTIN) — он зависает
log "  → PostgreSQL..."
docker compose $COMPOSE_FILES exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" > "$PG_FILE.part" < /dev/null
if ! tail -n 10 "$PG_FILE.part" | grep -q '^-- PostgreSQL database dump complete'; then
  die "дамп PostgreSQL оборван (нет завершающей строки pg_dump)"
fi
mv "$PG_FILE.part" "$PG_FILE"

# Загрузки. Код 1 у tar — «file changed as we read it» (файл изменился во время архивации), это не ошибка
log "  → Загрузки..."
TAR_RC=0
docker compose $COMPOSE_FILES exec -T backend tar -czf - -C /app uploads > "$UPLOADS_FILE.part" < /dev/null || TAR_RC=$?
[ "$TAR_RC" -le 1 ] || die "tar завершился с кодом $TAR_RC"
gzip -t "$UPLOADS_FILE.part" || die "архив загрузок повреждён"
mv "$UPLOADS_FILE.part" "$UPLOADS_FILE"

# Конфигурация: .env, compose-файлы, nginx (вместе с SSL-сертификатами), secrets (сертификаты Сбер ID)
log "  → Конфигурация..."
CONFIG_PATHS=""
for p in .env docker-compose*.yml nginx secrets; do
  [ -e "$p" ] && CONFIG_PATHS="$CONFIG_PATHS $p"
done
[ -n "$CONFIG_PATHS" ] || die "не найдено ничего из: .env, docker-compose*.yml, nginx, secrets"
OLD_UMASK=$(umask)
umask 077  # в архиве .env — пароли и секреты
tar -czf "$CONFIG_FILE.part" $CONFIG_PATHS
umask "$OLD_UMASK"
gzip -t "$CONFIG_FILE.part" || die "архив конфигурации повреждён"
mv "$CONFIG_FILE.part" "$CONFIG_FILE"

# Удаление старых бэкапов (старше RETENTION_DAYS дней)
log "  Удаление локальных бэкапов старше $RETENTION_DAYS дней..."
find "$BACKUP_DIR" -maxdepth 1 -name 'postgres_*.sql' -mtime +$RETENTION_DAYS -delete
find "$BACKUP_DIR" -maxdepth 1 -name 'uploads_*.tar.gz' -mtime +$RETENTION_DAYS -delete
find "$BACKUP_DIR" -maxdepth 1 -name 'config_*.tar.gz' -mtime +$RETENTION_DAYS -delete

# Внешняя копия. О её сбое уведомляет сам backup-offsite.sh
log "  → Внешняя копия (S3)..."
if ! scripts/backup-offsite.sh "$PG_FILE" "$UPLOADS_FILE" "$CONFIG_FILE"; then
  # По коду выхода не видно, создана ли копия (сбой возможен и после выгрузки) — причина выше и в уведомлении
  log "Внешняя копия не завершена — подробности выше и в уведомлении. Локальные копии готовы."
  NOTIFY=0
  exit 1
fi

log "Резервное копирование завершено."
echo "  PostgreSQL:    $PG_FILE"
echo "  Загрузки:      $UPLOADS_FILE"
echo "  Конфигурация:  $CONFIG_FILE"
