#!/bin/bash
# Уведомление администраторам о сбое на сервере: email, Telegram и MAX
# Использование: ./scripts/notify.sh "Тема" "Текст"
#
# Адресаты задаются в админке: «Настройки → Каналы уведомлений → Резервные копии» (строка 'main' таблицы
# external_notify_settings, колонки backupNotify*). Скрипт читает их напрямую из PostgreSQL.
# Когда база недоступна (типичная причина сбоя бэкапа), берутся последние успешно прочитанные адресаты —
# backups/.notify-channels.json. Если нет и его — адресаты из .env (окружение имеет приоритет над .env):
#   Telegram: BACKUP_ALERT_TELEGRAM_CHAT_ID, MAX: BACKUP_ALERT_MAX_CHAT_ID, email: DISK_ALERT_EMAIL
# Токены ботов и почта — из .env, те же, что у сайта: TELEGRAM_BOT_TOKEN, MAX_BOT_TOKEN, MAX_API_BASE_URL,
# MAIL_FROM, SMTP_HOST, SMTP_PORT, SMTP_USER, SMTP_PASS.
# Сообщение всегда дублируется в stdout (попадает в журнал cron). Код выхода всегда 0: уведомление
# не должно маскировать ошибку, из-за которой его вызвали.

cd "$(dirname "$0")/.."

SUBJECT="${1:?Укажите тему}"
BODY="${2:?Укажите текст}"

# Значение переменной: из окружения, иначе из .env
env_value() {
  local value="${!1}"
  if [ -z "$value" ] && [ -f .env ]; then
    value=$(grep "^$1=" .env 2>/dev/null | cut -d= -f2- | tr -d '\r"' | head -1)
  fi
  printf '%s' "$value"
}

COMPOSE_FILES="-f docker-compose.infra.yml -f docker-compose.prod.yml"
if [ -f docker-compose.ssl.yml ]; then
  COMPOSE_FILES="$COMPOSE_FILES -f docker-compose.ssl.yml"
fi

HOST=$(hostname 2>/dev/null || echo "server")
TEXT="[${HOST}] ${SUBJECT}
${BODY}"

BACKUP_DIR="backups"
CACHE="$BACKUP_DIR/.notify-channels.json"
TMP_DIR=$(mktemp -d "${TMPDIR:-/tmp}/platform-tir-notify.XXXXXX")
trap 'rm -rf "$TMP_DIR"' EXIT

POSTGRES_USER=$(env_value POSTGRES_USER)
POSTGRES_USER=${POSTGRES_USER:-platform_user}
POSTGRES_DB=$(env_value POSTGRES_DB)
POSTGRES_DB=${POSTGRES_DB:-platform_tir}
TELEGRAM_BOT_TOKEN=$(env_value TELEGRAM_BOT_TOKEN)
MAX_BOT_TOKEN=$(env_value MAX_BOT_TOKEN)
MAX_API_BASE_URL=$(env_value MAX_API_BASE_URL)
MAX_API_BASE_URL=${MAX_API_BASE_URL:-https://platform-api2.max.ru}
SMTP_HOST=$(env_value SMTP_HOST)
MAIL_FROM=$(env_value MAIL_FROM)
SMTP_PORT=$(env_value SMTP_PORT)
SMTP_USER=$(env_value SMTP_USER)
SMTP_PASS=$(env_value SMTP_PASS)
SMTP_PORT=${SMTP_PORT:-587}
MAIL_FROM=${MAIL_FROM:-noreply@localhost}

# Адресаты из админки: строка 'main' таблицы external_notify_settings — JSON вида
# {"emails": [...], "telegramIds": [...], "maxIds": [...]}. База недоступна или миграции ещё нет — код возврата ≠ 0
read_admin_channels() {
  local settings
  # stdin закрываем: docker compose exec -T пересылает свой stdin контейнеру. Под timeout при запуске из терминала
  # процесс оказывается в фоновой группе, и чтение терминала останавливает его (SIGTTIN) на всё время таймаута
  settings=$(timeout 20 docker compose $COMPOSE_FILES exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -At -c \
    "SELECT json_build_object('emails', \"backupNotifyEmails\", 'telegramIds', \"backupNotifyTelegramIds\", 'maxIds', \"backupNotifyMaxIds\") FROM external_notify_settings WHERE id = 'main'" 2>/dev/null < /dev/null) || return 1
  # Кэшируем только корректный JSON: ошибочный вывод не должен заменять сохранённые адресаты
  printf '%s' "$settings" | python3 -c 'import json, sys; json.loads(sys.stdin.read())' 2>/dev/null || return 1
  mkdir -p "$BACKUP_DIR"
  printf '%s' "$settings" > "$CACHE.tmp" && mv "$CACHE.tmp" "$CACHE"
  printf '%s' "$settings"
}

SETTINGS=""
SOURCE=".env"
if SETTINGS=$(read_admin_channels); then
  SOURCE="админка"
elif [ -s "$CACHE" ]; then
  SETTINGS=$(cat "$CACHE")
  SOURCE="админка, сохранённые адресаты (база недоступна)"
fi

# Адресаты — по строке «канал<TAB>адресат»
RECIPIENTS=""
if [ -n "$SETTINGS" ]; then
  RECIPIENTS=$(printf '%s' "$SETTINGS" | python3 -c '
import json, sys

try:
    data = json.loads(sys.stdin.read())
except ValueError:
    data = {}
for kind, key in (("email", "emails"), ("telegram", "telegramIds"), ("max", "maxIds")):
    for value in (data.get(key) or []) if isinstance(data, dict) else []:
        if isinstance(value, str) and value.strip():
            print(kind, value.strip(), sep="\t")
')
else
  add_env_recipient() { [ -n "$2" ] && RECIPIENTS+="$(printf '%s\t%s' "$1" "$2")"$'\n'; }
  add_env_recipient email "$(env_value DISK_ALERT_EMAIL)"
  add_env_recipient telegram "$(env_value BACKUP_ALERT_TELEGRAM_CHAT_ID)"
  add_env_recipient max "$(env_value BACKUP_ALERT_MAX_CHAT_ID)"
fi

count() { printf '%s\n' "$RECIPIENTS" | cut -f1 | grep -cx "$1"; }
echo "Адресаты ($SOURCE): email $(count email), Telegram $(count telegram), MAX $(count max)"

# Для TLS к max.ru и, если почтовый сервер использует российский сертификат, к SMTP нужен корневой сертификат
# НУЦ Минцифры — бэкенду в Docker он подключён, а в системе на хосте может отсутствовать:
# хранилище = системные сертификаты + два файла из репозитория
MAX_CA=()
CA_FILE=""
if [ -f backend/certs/russian_trusted_root_ca.pem ]; then
  cat /etc/ssl/certs/ca-certificates.crt backend/certs/russian_trusted_root_ca.pem backend/certs/russian_trusted_sub_ca.pem 2>/dev/null \
    | tr -d '\r' > "$TMP_DIR/ca-bundle.pem"
  CA_FILE="$TMP_DIR/ca-bundle.pem"
  MAX_CA=(--cacert "$CA_FILE")
fi

# Тело запроса к мессенджеру — JSON с обрезкой длинного текста, как в бэкенде:
# Telegram — {"chat_id", "text"}, MAX — {"text"}
json_body() {
  python3 -c '
import json, sys

kind, chat_id, text = sys.argv[1], sys.argv[2], sys.argv[3]
limit = 4096 if kind == "telegram" else 4000
if len(text) > limit:
    text = text[: limit - 3] + "..."
body = {"text": text}
if kind == "telegram":
    body["chat_id"] = chat_id
print(json.dumps(body, ensure_ascii=False))
' "$1" "$2" "$TEXT"
}

# Как бэкенд (nodemailer): 465 — TLS сразу, на остальных портах — STARTTLS, если сервер его предлагает.
# При ошибке пишет её причину в stderr
send_email() {
  python3 - "$1" "$MAIL_FROM" "$SMTP_HOST" "$SMTP_PORT" "$SMTP_USER" "$SMTP_PASS" "[${HOST}] ${SUBJECT}" "$BODY" "$CA_FILE" << 'PYTHON'
import sys, smtplib, ssl
from email.header import Header
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
try:
    to_addr, from_addr, host, port, user, passwd, subj, body, ca_file = sys.argv[1:10]
    port = int(port)
    msg = MIMEMultipart()
    msg['From'] = from_addr
    msg['To'] = to_addr
    msg['Subject'] = Header(subj, 'utf-8')
    msg.attach(MIMEText(body, 'plain', 'utf-8'))
    context = ssl.create_default_context(cafile=ca_file or None)
    if port == 465:
        s = smtplib.SMTP_SSL(host, port, timeout=15, context=context)
    else:
        s = smtplib.SMTP(host, port, timeout=15)
    with s:
        # Возможности сервера (EHLO) нужны до проверки STARTTLS: после подключения smtplib их ещё не запрашивал
        if port != 465:
            s.ehlo_or_helo_if_needed()
            if s.has_extn('starttls'):
                s.starttls(context=context)
        if user and passwd:
            s.login(user, passwd)
        s.send_message(msg)
except Exception as e:
    sys.stderr.write(' '.join((str(e) or repr(e)).split()))
    sys.exit(1)
PYTHON
}

# Запрос к мессенджеру: ответ пишется в файл и выводится, только если код не 2xx (текст ошибки API)
send_curl() {
  local url="$1" code
  shift
  code=$(curl -sS -m 15 -o "$TMP_DIR/response.json" -w '%{http_code}' "$url" "$@") || return 1
  case "$code" in
    2*) ;;
    *) printf 'HTTP %s: %s' "$code" "$(head -c 300 "$TMP_DIR/response.json" | tr -d '\r\n')" >&2; return 1 ;;
  esac
}

send_telegram() {
  send_curl "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
    -H 'Content-Type: application/json' \
    --data-binary "$(json_body telegram "$1")"
}

# Тот же запрос, что делает бэкенд (ExternalNotifyService): POST /messages?chat_id=…, токен в Authorization
send_max() {
  local chat_id
  chat_id=$(python3 -c 'import sys, urllib.parse; print(urllib.parse.quote(sys.argv[1], safe=""))' "$1")
  send_curl "${MAX_API_BASE_URL%/}/messages?chat_id=${chat_id}" "${MAX_CA[@]}" \
    -X POST \
    -H "Authorization: $MAX_BOT_TOKEN" \
    -H 'Content-Type: application/json' \
    --data-binary "$(json_body max "$1")"
}

SENT=0
FAILED=0
UNCONFIGURED=0
while IFS=$'\t' read -r kind recipient; do
  [ -n "$recipient" ] || continue
  case "$kind" in
    email)
      if [ -z "$SMTP_HOST" ]; then UNCONFIGURED=$((UNCONFIGURED + 1)); continue; fi
      channel="email ($recipient)"; send_command=(send_email "$recipient") ;;
    telegram)
      if [ -z "$TELEGRAM_BOT_TOKEN" ]; then UNCONFIGURED=$((UNCONFIGURED + 1)); continue; fi
      channel="Telegram ($recipient)"; send_command=(send_telegram "$recipient") ;;
    max)
      if [ -z "$MAX_BOT_TOKEN" ]; then UNCONFIGURED=$((UNCONFIGURED + 1)); continue; fi
      channel="MAX ($recipient)"; send_command=(send_max "$recipient") ;;
    *)
      continue ;;
  esac
  if reason=$("${send_command[@]}" 2>&1); then
    echo "Уведомление отправлено: $channel"
    SENT=$((SENT + 1))
  else
    reason=${reason//$'\n'/; }
    echo "Не удалось отправить уведомление: $channel: ${reason:-код $?}" >&2
    FAILED=$((FAILED + 1))
  fi
done <<< "$RECIPIENTS"

if [ "$UNCONFIGURED" -gt 0 ]; then
  echo "Пропущено адресатов без настройки в .env: $UNCONFIGURED (TELEGRAM_BOT_TOKEN, MAX_BOT_TOKEN или SMTP_HOST)" >&2
fi
if [ -z "$RECIPIENTS" ]; then
  echo "Адресаты не заданы: админка → Настройки → Каналы уведомлений → «Резервные копии»" >&2
elif [ "$SENT" = 0 ]; then
  echo "Не удалось отправить уведомление ни по одному каналу" >&2
fi
echo "$TEXT"

exit 0
