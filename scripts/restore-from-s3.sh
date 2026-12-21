#!/bin/bash
# Скачивает копию из S3 (Selectel) и расшифровывает в backups/restore/<…>/
# Использование:
#   ./scripts/restore-from-s3.sh --list              — какие копии есть в S3
#   ./scripts/restore-from-s3.sh latest              — последняя дневная
#   ./scripts/restore-from-s3.sh daily/2026-12-17    — конкретная дневная
#   ./scripts/restore-from-s3.sh monthly/2026-12     — месячная
#
# Базу и загрузки восстанавливает scripts/restore-backup.sh, конфигурацию — распаковкой архива;
# готовые команды печатает этот скрипт. Запущенные контейнеры приложения не нужны — только rclone
# и ключи из .env (окружение имеет приоритет). Восстановление на новом сервере — см. DEPLOYMENT.md.

set -Eeo pipefail
cd "$(dirname "$0")/.."

env_value() {
  local value="${!1}"
  if [ -z "$value" ] && [ -f .env ]; then
    value=$(grep "^$1=" .env 2>/dev/null | cut -d= -f2- | tr -d '\r"' | head -1)
  fi
  printf '%s' "$value"
}
die() { echo "Ошибка: $*" >&2; exit 1; }

# Читает подкаталоги CRYPT в переменную DIRS (по одному в строке). Если имена не расшифровываются —
# пароль шифрования не тот, которым созданы копии
list_dirs() {
  local out
  out=$(rclone --s3-no-check-bucket --retries 1 --low-level-retries 2 --contimeout 15s lsf --dirs-only "$1" 2>&1) \
    || { printf '%s\n' "$out" >&2; die "нет доступа к S3 — проверьте ключи, имя бакета и пул (BACKUP_S3_REGION)"; }
  printf '%s' "$out" | grep -qi 'undecryptable' \
    && die "имена копий в S3 не расшифровываются: BACKUP_S3_PASSWORD не совпадает с паролем, которым созданы копии"
  DIRS=$(printf '%s\n' "$out" | sed 's#/$##' | grep . || true)
}

command -v rclone >/dev/null 2>&1 || die "rclone не установлен — см. DEPLOYMENT.md, «Резервное копирование»"

BACKUP_S3_BUCKET=$(env_value BACKUP_S3_BUCKET)
[ -n "$BACKUP_S3_BUCKET" ] || die "не задана переменная BACKUP_S3_BUCKET в .env"
BACKUP_S3_ACCESS_KEY=$(env_value BACKUP_S3_ACCESS_KEY)
BACKUP_S3_SECRET_KEY=$(env_value BACKUP_S3_SECRET_KEY)
BACKUP_S3_PASSWORD=$(env_value BACKUP_S3_PASSWORD)
BACKUP_S3_REGION=$(env_value BACKUP_S3_REGION)
BACKUP_S3_REGION=${BACKUP_S3_REGION:-ru-3}
BACKUP_S3_ENDPOINT=$(env_value BACKUP_S3_ENDPOINT)
BACKUP_S3_ENDPOINT=${BACKUP_S3_ENDPOINT:-https://s3.${BACKUP_S3_REGION}.storage.selcloud.ru}
BACKUP_S3_PROVIDER=$(env_value BACKUP_S3_PROVIDER)
BACKUP_S3_PROVIDER=${BACKUP_S3_PROVIDER:-Selectel}
BACKUP_S3_PREFIX=$(env_value BACKUP_S3_PREFIX)
BACKUP_S3_PREFIX=${BACKUP_S3_PREFIX:-platform-tir}

# Конфиг rclone из переменных окружения — тот же, что в scripts/backup-offsite.sh
export RCLONE_CONFIG=/dev/null  # не читать ~/.config/rclone/rclone.conf
export RCLONE_CONFIG_S3_TYPE=s3
export RCLONE_CONFIG_S3_PROVIDER="$BACKUP_S3_PROVIDER"
export RCLONE_CONFIG_S3_ACCESS_KEY_ID="$BACKUP_S3_ACCESS_KEY"
export RCLONE_CONFIG_S3_SECRET_ACCESS_KEY="$BACKUP_S3_SECRET_KEY"
export RCLONE_CONFIG_S3_REGION="$BACKUP_S3_REGION"
export RCLONE_CONFIG_S3_ENDPOINT="$BACKUP_S3_ENDPOINT"
export RCLONE_CONFIG_CRYPT_TYPE=crypt
export RCLONE_CONFIG_CRYPT_REMOTE="S3:${BACKUP_S3_BUCKET}/${BACKUP_S3_PREFIX}"
export RCLONE_CONFIG_CRYPT_FILENAME_ENCRYPTION=standard
export RCLONE_CONFIG_CRYPT_DIRECTORY_NAME_ENCRYPTION=true
export RCLONE_CONFIG_CRYPT_PASSWORD="$(rclone obscure "$BACKUP_S3_PASSWORD")"

# Пароль шифрования должен подходить к копиям, которые есть в бакете
list_dirs CRYPT:

if [ "${1:-}" = "--list" ]; then
  echo "Дневные копии в S3:"
  list_dirs CRYPT:daily/
  [ -n "$DIRS" ] && printf '%s\n' "$DIRS" | sed 's#^#  daily/#'
  echo "Месячные копии в S3:"
  list_dirs CRYPT:monthly/
  [ -n "$DIRS" ] && printf '%s\n' "$DIRS" | sed 's#^#  monthly/#'
  exit 0
fi

COPY="${1:?Укажите копию: latest, daily/<дата> или monthly/<месяц>. Список копий — --list}"
if [ "$COPY" = "latest" ]; then
  list_dirs CRYPT:daily/
  COPY=$(printf '%s\n' "$DIRS" | sort | tail -1)
  [ -n "$COPY" ] || die "в S3 нет дневных копий"
  COPY="daily/$COPY"
fi
case "$COPY" in
  daily/[0-9][0-9][0-9][0-9]-[0-9][0-9]-[0-9][0-9] | monthly/[0-9][0-9][0-9][0-9]-[0-9][0-9]) ;;
  *) die "неожиданный путь копии: $COPY (ожидается daily/ГГГГ-ММ-ДД или monthly/ГГГГ-ММ)" ;;
esac

DEST="backups/restore/$(echo "$COPY" | tr '/' '-')"
mkdir -p "$DEST"
echo "Скачивание и расшифровка $COPY → $DEST/"
rclone --s3-no-check-bucket copy "CRYPT:$COPY/" "$DEST/"
rmdir "$DEST" 2>/dev/null && die "копия $COPY не найдена в S3 или пуста — список копий: --list"

# Дамп базы хранится сжатым — раскладываем рядом, чтобы его принял restore-backup.sh
for gz in "$DEST"/*.sql.gz; do
  [ -f "$gz" ] || continue
  gunzip -kf "$gz"
done

PG_FILE=$(ls "$DEST"/postgres_*.sql 2>/dev/null | tail -1 || true)
UPLOADS_FILE=$(ls "$DEST"/uploads_*.tar.gz 2>/dev/null | tail -1 || true)
CONFIG_FILE=$(ls "$DEST"/config_*.tar.gz 2>/dev/null | tail -1 || true)

echo
echo "Файлы скачаны. Дальше:"
if [ -n "$PG_FILE" ] && [ -n "$UPLOADS_FILE" ]; then
  echo "  1) База и загрузки (--clean — удалить базу и создать заново; без него — загрузить в существующую):"
  echo "       ./scripts/restore-backup.sh $PG_FILE $UPLOADS_FILE --clean"
else
  echo "  1) В этой копии нет дампа базы или архива загрузок — файлы в $DEST/:"
  ls -1 "$DEST" | sed 's/^/       /'
fi
if [ -n "$CONFIG_FILE" ]; then
  echo "  2) Конфигурация (.env, docker-compose*.yml, nginx/ с сертификатами, secrets/):"
  echo "       mkdir -p /tmp/platform-tir-config && tar -xzf $CONFIG_FILE -C /tmp/platform-tir-config"
  echo "     Скопируйте из /tmp/platform-tir-config недостающее в каталог проекта."
fi
