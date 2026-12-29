#!/bin/bash
# Выгрузка локальных бэкапов в S3 (Selectel) с шифрованием на сервере (rclone crypt)
# Обычно вызывается из scripts/backup.sh. Вручную — повтор после сбоя:
#   ./scripts/backup-offsite.sh backups/postgres_20261217_0200.sql backups/uploads_20261217_0200.tar.gz backups/config_20261217_0200.tar.gz
# Проверка rclone, ключей, доступа к бакету и права удаления:
#   ./scripts/backup-offsite.sh --check
#
# Настройка — в .env (окружение имеет приоритет), см. DEPLOYMENT.md, «Резервное копирование»:
#   BACKUP_S3_BUCKET, BACKUP_S3_ACCESS_KEY, BACKUP_S3_SECRET_KEY, BACKUP_S3_PASSWORD (пароль шифрования),
#   BACKUP_S3_REGION, BACKUP_S3_ENDPOINT, BACKUP_S3_KEEP_DAYS, BACKUP_S3_KEEP_MONTHS
# Без BACKUP_S3_BUCKET — только сообщение и код 0 (копия остаётся локальной).
#
# В бакете (имена тоже зашифрованы):
#   <prefix>/daily/<ГГГГ-ММ-ДД>/    каждая выгрузка
#   <prefix>/monthly/<ГГГГ-ММ>/     первым запуском каждого месяца

set -Eeo pipefail
cd "$(dirname "$0")/.."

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
  log "ОШИБКА: $*" >&2
  exit 1
}

MIN_RCLONE_VERSION=1.69  # более старые версии не совместимы с Selectel
BACKUP_DIR="backups"
REASON=""
FILES="$*"
STAGE=""
NOTIFY=1
CHECK_PROBE=".check-delete-permission"  # файл, которым --check проверяет право удалять
COPIED=""  # дата дневной копии, когда она уже в S3 и проверена
FAILED=""  # что не завершено после этого
HINT=""

# Сбой любой команды — уведомление администратору (scripts/notify.sh) и ненулевой код выхода
trap 'REASON="строка $LINENO: $BASH_COMMAND"' ERR
on_exit() {
  rc=$?
  [ -n "$STAGE" ] && rm -rf "$STAGE" "$STAGE.check.log"
  if [ "$rc" -ne 0 ] && [ "$NOTIFY" = 1 ]; then
    if [ -n "$COPIED" ]; then
      # Копия за сегодня уже в S3 и проверена: сбой дальше (месячная копия, удаление старых) её не отменяет
      scripts/notify.sh "Внешняя копия platform-tir за $COPIED создана, но $FAILED" "Причина: $REASON (код $rc).
Копия за $COPIED в S3 и проверена. $HINT
После устранения причины повторить:
  ./scripts/backup-offsite.sh $FILES" || true
    else
      scripts/notify.sh "Внешняя копия platform-tir не создана" "Причина: $REASON (код $rc).
Локальные копии в backups/ не затронуты. Повторить выгрузку:
  ./scripts/backup-offsite.sh $FILES" || true
    fi
  fi
  exit "$rc"
}
trap on_exit EXIT

check_rclone() {
  command -v rclone >/dev/null 2>&1 || die "rclone не установлен (нужна версия не ниже $MIN_RCLONE_VERSION) — см. DEPLOYMENT.md"
  local version
  version=$(rclone version 2>/dev/null | head -1 | sed -E 's/^rclone v//')
  [ "$(printf '%s\n%s\n' "$MIN_RCLONE_VERSION" "$version" | sort -V | head -1)" = "$MIN_RCLONE_VERSION" ] \
    || die "нужен rclone не ниже $MIN_RCLONE_VERSION, установлен $version — обновите с сайта rclone"
}

# Конфиг rclone целиком из переменных окружения (файл rclone.conf не нужен):
# remote S3 — бакет, remote CRYPT — шифрование поверх него
configure_rclone() {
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
  # В конфиге rclone пароль должен быть в «obscured»-виде
  export RCLONE_CONFIG_CRYPT_PASSWORD="$(rclone obscure "$BACKUP_S3_PASSWORD")"
}

# --s3-no-check-bucket     бакет создан в панели с классом «Ледяное»: опечатка в имени не должна создавать новый
# --s3-chunk-size          крупные сегменты = мало запросов PUT (в «Ледяном» они самые дорогие)
# --low-level-retries      по умолчанию 10: на недоступном бакете rclone молча ждёт десятки минут, с тремя —
#                          отказывает за секунды (высокоуровневые повторы --retries остаются)
RCLONE_FLAGS=(
  --s3-no-check-bucket
  --s3-chunk-size 64Mi
  --s3-upload-concurrency 2
  --low-level-retries 3
  --transfers 1
  --stats 2m
)

# Читает подкаталоги CRYPT в переменную DIRS (по одному в строке). Если имена не расшифровываются —
# BACKUP_S3_PASSWORD не совпадает с паролем, которым созданы копии: писать новые копии рядом со старыми нельзя
list_dirs() {
  local out
  out=$(rclone "${RCLONE_FLAGS[@]}" lsf --dirs-only "$1" 2>&1) \
    || { printf '%s\n' "$out" >&2; die "нет доступа к бакету ($1) — проверьте ключи, имя бакета и пул (BACKUP_S3_REGION)"; }
  printf '%s' "$out" | grep -qi 'undecryptable' \
    && die "имена копий в S3 не расшифровываются: BACKUP_S3_PASSWORD не совпадает с паролем, которым созданы копии"
  DIRS=$(printf '%s\n' "$out" | sed 's#/$##' | grep . || true)
}

BACKUP_S3_BUCKET=$(env_value BACKUP_S3_BUCKET)
BACKUP_S3_ACCESS_KEY=$(env_value BACKUP_S3_ACCESS_KEY)
BACKUP_S3_SECRET_KEY=$(env_value BACKUP_S3_SECRET_KEY)
BACKUP_S3_PASSWORD=$(env_value BACKUP_S3_PASSWORD)
BACKUP_S3_REGION=$(env_value BACKUP_S3_REGION)
BACKUP_S3_REGION=${BACKUP_S3_REGION:-ru-3}  # «Ледяное» есть только в ru-3 (Санкт-Петербург) и ru-7 (Москва)
BACKUP_S3_ENDPOINT=$(env_value BACKUP_S3_ENDPOINT)
BACKUP_S3_ENDPOINT=${BACKUP_S3_ENDPOINT:-https://s3.${BACKUP_S3_REGION}.storage.selcloud.ru}
BACKUP_S3_PROVIDER=$(env_value BACKUP_S3_PROVIDER)
BACKUP_S3_PROVIDER=${BACKUP_S3_PROVIDER:-Selectel}
BACKUP_S3_PREFIX=$(env_value BACKUP_S3_PREFIX)
BACKUP_S3_PREFIX=${BACKUP_S3_PREFIX:-platform-tir}
BACKUP_S3_KEEP_DAYS=$(env_value BACKUP_S3_KEEP_DAYS)
BACKUP_S3_KEEP_DAYS=${BACKUP_S3_KEEP_DAYS:-7}
BACKUP_S3_KEEP_MONTHS=$(env_value BACKUP_S3_KEEP_MONTHS)
BACKUP_S3_KEEP_MONTHS=${BACKUP_S3_KEEP_MONTHS:-6}

if [ "${1:-}" = "--check" ]; then
  NOTIFY=0
  check_rclone
  for v in BACKUP_S3_BUCKET BACKUP_S3_ACCESS_KEY BACKUP_S3_SECRET_KEY BACKUP_S3_PASSWORD; do
    [ -n "${!v}" ] || die "не задана переменная $v в .env"
  done
  configure_rclone
  echo "rclone $(rclone version | head -1 | sed 's/rclone v//'), провайдер: $BACKUP_S3_PROVIDER, регион: $BACKUP_S3_REGION"
  echo "Подключение к s3://${BACKUP_S3_BUCKET} (${BACKUP_S3_ENDPOINT})..."
  # --retries и --low-level-retries: при проверке лучше сразу увидеть ошибку, а не ждать повторов
  DIRS=$(rclone "${RCLONE_FLAGS[@]}" --retries 1 --low-level-retries 2 --contimeout 15s lsf --dirs-only CRYPT: 2>&1) \
    || { printf '%s\n' "$DIRS" >&2; die "нет доступа к бакету — проверьте ключи, имя бакета и пул (BACKUP_S3_REGION)"; }
  printf '%s' "$DIRS" | grep -qi 'undecryptable' \
    && die "имена копий в S3 не расшифровываются: BACKUP_S3_PASSWORD не совпадает с паролем, которым созданы копии"
  # Право удалять: без него запись и чтение работают, а удаление старых копий падает с 403 — и лишь через неделю,
  # когда появится что удалять. S3 не сообщает об отсутствии права иначе, чем самим удалением, поэтому
  # проверка — настоящий DELETE крошечного проверочного файла
  echo "Проверка права удалять объекты..."
  # (--size-only: иначе rclone сверяет контрольную сумму с уже лежащим файлом и печатает предупреждение)
  echo ok | rclone "${RCLONE_FLAGS[@]}" --size-only rcat "CRYPT:$CHECK_PROBE" \
    || die "не удалось записать проверочный файл в бакет (нужно право s3:PutObject)"
  rclone "${RCLONE_FLAGS[@]}" deletefile "CRYPT:$CHECK_PROBE" \
    || die "нет права удалять объекты — добавьте s3:DeleteObject в политику бакета (DEPLOYMENT.md, «Настройка внешней копии»)"
  echo "OK — доступ есть, ключи и пароль шифрования подходят, удаление разрешено."
  echo "Каталоги в бакете:"
  printf '%s\n' "$DIRS" | sed 's/^/  /'
  exit 0
fi

[ -z "$BACKUP_S3_BUCKET" ] && {
  echo "  S3 не настроен (BACKUP_S3_BUCKET в .env) — копия только локальная"
  exit 0
}
[ $# -gt 0 ] || die "укажите файлы бэкапов или --check"
check_rclone
for v in BACKUP_S3_ACCESS_KEY BACKUP_S3_SECRET_KEY BACKUP_S3_PASSWORD; do
  [ -n "${!v}" ] || die "не задана переменная $v в .env"
done
configure_rclone

# Пароль шифрования должен подходить к копиям, которые уже есть в бакете
list_dirs CRYPT:

DAY=$(date +%F)
MONTH=$(date +%Y-%m)
STAGE="$BACKUP_DIR/.offsite-$$"
mkdir -p "$BACKUP_DIR"
mkdir "$STAGE"

# Что уезжает: дамп базы — сжатым (.sql.gz), архивы — жёсткими ссылками (места на диске не занимают)
for f in "$@"; do
  [ -f "$f" ] || die "файл не найден: $f"
  name=$(basename "$f")
  case "$name" in
    *.sql) gzip -c "$f" > "$STAGE/$name.gz" ;;
    *) ln "$f" "$STAGE/$name" 2>/dev/null || cp "$f" "$STAGE/$name" ;;
  esac
done

# Выгрузка в CRYPT:<путь>/ и проверка, что файлы на месте нужного размера (без скачивания).
# rclone сам учитывает шифрование при сравнении размеров; его вывод нужен только при несовпадении
upload() {
  local dest="$1"
  log "Выгрузка в S3: $dest/"
  rclone "${RCLONE_FLAGS[@]}" copy "$STAGE/" "CRYPT:$dest/"
  if ! rclone "${RCLONE_FLAGS[@]}" check --size-only --one-way "$STAGE/" "CRYPT:$dest/" 2>"$STAGE.check.log"; then
    cat "$STAGE.check.log"
    die "файлы в S3 ($dest/) отличаются от локальных"
  fi
  log "Сверка размеров с S3 пройдена: $dest/"
}

upload "daily/$DAY"

# Проверка восстановления: дамп базы скачивается обратно, расшифровывается и сверяется по хешу
for gz in "$STAGE"/*.sql.gz; do
  [ -f "$gz" ] || continue
  local_sha=$(sha256sum "$gz" | cut -d' ' -f1)
  remote_sha=$(rclone "${RCLONE_FLAGS[@]}" cat "CRYPT:daily/$DAY/$(basename "$gz")" | sha256sum | cut -d' ' -f1)
  [ "$local_sha" = "$remote_sha" ] || die "дамп в S3 отличается от локального: $(basename "$gz")"
  log "Проверка восстановления: $(basename "$gz") скачан из S3, расшифрован, sha256 совпадает"
done
COPIED="$DAY"

# Месячная копия — первым запуском каждого месяца
FAILED="месячная копия не создана"
HINT="Повтор запуска создаст месячную копию за $MONTH."
list_dirs CRYPT:monthly/
if ! printf '%s\n' "$DIRS" | grep -qx "$MONTH"; then
  upload "monthly/$MONTH"
fi

# Удаление старых копий (запросы DELETE в Selectel не тарифицируются)
FAILED="старые копии в S3 не удалены"
HINT="Если в журнале 403 AccessDenied — в политике бакета нет права s3:DeleteObject (DEPLOYMENT.md, «Настройка внешней копии»)."
log "Удаление копий старше ${BACKUP_S3_KEEP_DAYS} дн. (daily) и ${BACKUP_S3_KEEP_MONTHS} мес. (monthly)..."
rclone "${RCLONE_FLAGS[@]}" delete CRYPT:daily --min-age "${BACKUP_S3_KEEP_DAYS}d"
rclone "${RCLONE_FLAGS[@]}" delete CRYPT:monthly --min-age "${BACKUP_S3_KEEP_MONTHS}M"

log "Готово. В S3 сейчас:"
rclone "${RCLONE_FLAGS[@]}" size CRYPT: | sed 's/^/  /'
