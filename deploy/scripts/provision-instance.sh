#!/usr/bin/env bash
# Новый экземпляр платформы: /opt/platform/instances/<имя> — .env со сгенерированными секретами,
# запуск (миграции применяются при старте backend), системный сид, супер-администратор и конфиг
# во внешнем прокси (пока по HTTP). Сертификат Let's Encrypt — issue-cert.sh, когда домены указывают на сервер.
#
#   deploy/scripts/provision-instance.sh <имя> <основной-домен> [домены…]
#
# Необязательные переменные окружения:
#   GHCR_IMAGE_PREFIX (по умолчанию ghcr.io/ruslan-skv), IMAGE_TAG (latest), ACME_EMAIL,
#   SUPER_ADMIN_EMAIL, SUPER_ADMIN_PASSWORD (иначе случайный — печатается один раз), TWO_FACTOR_ISSUER
# До запуска: deploy/scripts/setup-edge.sh и docker login ghcr.io.
set -Eeuo pipefail
source "$(dirname "$0")/lib.sh"
require_cmd docker openssl

[ $# -ge 2 ] || die "использование: $0 <имя> <основной-домен> [домены…]"
NAME="$1"
shift
DOMAINS="$*"

require_instance_name "$NAME"
for d in $DOMAINS; do
  valid_domain "$d" || die "«$d» не похож на домен (строчные буквы, цифры, точки и дефисы)"
done
[ ! -e "$(instance_dir "$NAME")" ] || die "экземпляр «$NAME» уже существует: $(instance_dir "$NAME")"
docker network inspect "$EDGE_NETWORK" >/dev/null 2>&1 || die "нет сети $EDGE_NETWORK — сначала deploy/scripts/setup-edge.sh"
[ "$(docker inspect -f '{{.State.Status}}' "$EDGE_CONTAINER" 2>/dev/null || true)" = "running" ] \
  || die "внешний прокси не запущен — deploy/scripts/setup-edge.sh"

MAIN_DOMAIN="${DOMAINS%% *}"
SITE_ORIGIN="https://$MAIN_DOMAIN"
GHCR_PREFIX="${GHCR_IMAGE_PREFIX:-ghcr.io/ruslan-skv}"
IMAGE_TAG="${IMAGE_TAG:-latest}"
ACME_EMAIL="${ACME_EMAIL:-admin@$MAIN_DOMAIN}"
SUPER_ADMIN_EMAIL="${SUPER_ADMIN_EMAIL:-admin@$MAIN_DOMAIN}"
TWO_FACTOR_ISSUER="${TWO_FACTOR_ISSUER:-$MAIN_DOMAIN}"
QUIZ_DOMAINS="${QUIZ_DOMAINS:-}"

DIR="$(instance_dir "$NAME")"
mkdir -p "$DIR"
sed \
  -e "s|^INSTANCE=.*|INSTANCE=$NAME|" \
  -e "s|^DOMAINS=.*|DOMAINS=$DOMAINS|" \
  -e "s|^SITE_ORIGIN=.*|SITE_ORIGIN=$SITE_ORIGIN|" \
  -e "s|^QUIZ_DOMAINS=.*|QUIZ_DOMAINS=$QUIZ_DOMAINS|" \
  -e "s|^ACME_EMAIL=.*|ACME_EMAIL=$ACME_EMAIL|" \
  -e "s|^GHCR_IMAGE_PREFIX=.*|GHCR_IMAGE_PREFIX=$GHCR_PREFIX|" \
  -e "s|^IMAGE_TAG=.*|IMAGE_TAG=$IMAGE_TAG|" \
  -e "s|^POSTGRES_PASSWORD=.*|POSTGRES_PASSWORD=$(hex_secret 24)|" \
  -e "s|^JWT_SECRET=.*|JWT_SECRET=$(hex_secret 48)|" \
  -e "s|^TWO_FACTOR_ENCRYPTION_KEY=.*|TWO_FACTOR_ENCRYPTION_KEY=$(hex_secret 32)|" \
  -e "s|^TWO_FACTOR_ISSUER=.*|TWO_FACTOR_ISSUER=$TWO_FACTOR_ISSUER|" \
  -e "s|^REVALIDATE_SECRET=.*|REVALIDATE_SECRET=$(hex_secret 32)|" \
  -e "s|^SUPER_ADMIN_EMAIL=.*|SUPER_ADMIN_EMAIL=$SUPER_ADMIN_EMAIL|" \
  -e "s|^SUPER_ADMIN_PASSWORD=.*|SUPER_ADMIN_PASSWORD=${SUPER_ADMIN_PASSWORD:-}|" \
  "$DEPLOY_DIR/instance/.env.example" > "$DIR/.env"
chmod 600 "$DIR/.env"
cp "$DEPLOY_DIR/instance/docker-compose.yml" "$DIR/docker-compose.yml"
log "Каталог экземпляра: $DIR (.env с секретами, права 600 — сохраните ключи TWO_FACTOR_ENCRYPTION_KEY и JWT_SECRET)"

info "Скачиваю образы $GHCR_PREFIX:*:$IMAGE_TAG"
compose "$NAME" pull --quiet

log "Запускаю базу и поиск"
compose "$NAME" up -d postgres elasticsearch
log "Запускаю backend (при старте применяет миграции — до нескольких минут при первом запуске)"
compose "$NAME" up -d backend
wait_healthy "$(compose "$NAME" ps -q backend)" 600 "backend"
log "Запускаю frontend и nginx"
compose "$NAME" up -d
wait_healthy "$(compose "$NAME" ps -q nginx)" 240 "nginx экземпляра"

log "Системный сид: настройки, бейджи, мобильное меню, библиотека шаблонов документов, квизы"
compose "$NAME" exec -T backend node prisma/seed-system.cjs

log "Супер-администратор (пароль печатается один раз — сохраните)"
compose "$NAME" exec -T backend node prisma/create-super-admin.cjs

render_template "$DEPLOY_DIR/edge/templates/instance-http.conf.template" "$EDGE_DIR/conf.d/$NAME.conf" \
  "INSTANCE=$NAME" "DOMAINS=$DOMAINS"
reload_edge
log "Внешний прокси: $EDGE_DIR/conf.d/$NAME.conf (пока HTTP; домены: $DOMAINS)"

cat <<EOF

Экземпляр «$NAME» создан.
  Сайт:      http://$MAIN_DOMAIN (HTTPS — после выпуска сертификата)
  Каталог:   $DIR
  .env:      почта (SMTP), уведомления (Telegram/MAX), OAuth — по желанию; после правок —
             deploy/scripts/deploy-instance.sh $NAME

Дальше:
  1. Направьте DNS записей «$DOMAINS» на этот сервер.
  2. Выпустите сертификат:  deploy/scripts/issue-cert.sh $NAME
     (в .env при необходимости уточните SITE_ORIGIN — он уже https://$MAIN_DOMAIN).
  3. Войдите супер-администратором и пройдите мастер первого входа:
     https://$MAIN_DOMAIN/admin/settings/company/setup
EOF
