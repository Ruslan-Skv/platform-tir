#!/bin/bash
# Уведомление администратора в Telegram и/или на email. Каждый канал отправляет, если заданы его переменные.
# Использование: ./scripts/notify.sh "Тема" "Текст"
# Переменные (окружение имеет приоритет, недостающие берутся из .env):
#   Telegram: TELEGRAM_BOT_TOKEN, BACKUP_ALERT_TELEGRAM_CHAT_ID
#   Email:    SMTP_HOST, DISK_ALERT_EMAIL (+ MAIL_FROM, SMTP_PORT, SMTP_USER, SMTP_PASS — как у disk-monitor.sh)
# Сообщение всегда дублируется в stdout (попадает в журнал cron). Если не задан ни один канал — это единственное
# место, где оно останется. Код выхода всегда 0: уведомление не должно маскировать ошибку, из-за которой его вызвали.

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

HOST=$(hostname 2>/dev/null || echo "server")
TEXT="[${HOST}] ${SUBJECT}
${BODY}"

TELEGRAM_BOT_TOKEN=$(env_value TELEGRAM_BOT_TOKEN)
TELEGRAM_CHAT_ID=$(env_value BACKUP_ALERT_TELEGRAM_CHAT_ID)
SMTP_HOST=$(env_value SMTP_HOST)
DISK_ALERT_EMAIL=$(env_value DISK_ALERT_EMAIL)

CONFIGURED=0
SENT=0

if [ -n "$TELEGRAM_BOT_TOKEN" ] && [ -n "$TELEGRAM_CHAT_ID" ]; then
  CONFIGURED=1
  if curl -fsS -m 15 "https://api.telegram.org/bot${TELEGRAM_BOT_TOKEN}/sendMessage" \
    --data-urlencode "chat_id=${TELEGRAM_CHAT_ID}" \
    --data-urlencode "text=${TEXT}" >/dev/null; then
    echo "Уведомление отправлено в Telegram"
    SENT=1
  else
    echo "Не удалось отправить уведомление в Telegram" >&2
  fi
fi

if [ -n "$SMTP_HOST" ] && [ -n "$DISK_ALERT_EMAIL" ]; then
  CONFIGURED=1
  MAIL_FROM=$(env_value MAIL_FROM)
  SMTP_PORT=$(env_value SMTP_PORT)
  SMTP_USER=$(env_value SMTP_USER)
  SMTP_PASS=$(env_value SMTP_PASS)
  SMTP_PORT=${SMTP_PORT:-587}
  MAIL_FROM=${MAIL_FROM:-noreply@localhost}

  if python3 - "$DISK_ALERT_EMAIL" "$MAIL_FROM" "$SMTP_HOST" "$SMTP_PORT" "$SMTP_USER" "$SMTP_PASS" "[${HOST}] ${SUBJECT}" "$BODY" << 'PYTHON'
import sys, smtplib
from email.mime.text import MIMEText
from email.mime.multipart import MIMEMultipart
try:
    to_addr, from_addr, host, port, user, passwd, subj, body = sys.argv[1:9]
    port = int(port)
    msg = MIMEMultipart()
    msg['From'] = from_addr
    msg['To'] = to_addr
    msg['Subject'] = subj
    msg.attach(MIMEText(body, 'plain', 'utf-8'))
    with smtplib.SMTP(host, port, timeout=15) as s:
        if port == 587:
            s.starttls()
        if user and passwd:
            s.login(user, passwd)
        s.send_message(msg)
except Exception:
    sys.exit(1)
PYTHON
  then
    echo "Уведомление отправлено на email"
    SENT=1
  else
    echo "Не удалось отправить уведомление на email" >&2
  fi
fi

[ "$SENT" = 0 ] && echo "Не удалось отправить уведомление ни по одному каналу" >&2
if [ "$CONFIGURED" = 0 ]; then
  echo "Каналы уведомлений не настроены (TELEGRAM_BOT_TOKEN + BACKUP_ALERT_TELEGRAM_CHAT_ID или SMTP_HOST + DISK_ALERT_EMAIL) — сообщение только в журнал:"
fi
echo "$TEXT"

exit 0
