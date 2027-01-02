#!/usr/bin/env bash
# Обновить экземпляр: актуальный compose из репозитория, новые образы, перезапуск (миграции применяются
# при старте backend), системный сид (идемпотентен — докладывает новые шаблоны и настройки после обновления).
#
#   deploy/scripts/deploy-instance.sh <имя> [тег-образов]
#   deploy/scripts/deploy-instance.sh <имя> sha-abc1234   # откат на конкретную сборку
set -Eeuo pipefail
source "$(dirname "$0")/lib.sh"
require_cmd docker

[ $# -ge 1 ] && [ $# -le 2 ] || die "использование: $0 <имя> [тег-образов]"
NAME="$1"
require_instance "$NAME"
[ -z "${2:-}" ] || env_set "$NAME" IMAGE_TAG "$2"

DIR="$(instance_dir "$NAME")"
cp "$DEPLOY_DIR/instance/docker-compose.yml" "$DIR/docker-compose.yml"

info "Образы $(env_value "$NAME" GHCR_IMAGE_PREFIX)/…:$(env_value "$NAME" IMAGE_TAG)"
compose "$NAME" pull --quiet
log "Перезапускаю сервисы (backend на старте применяет миграции)"
compose "$NAME" up -d --remove-orphans
wait_healthy "$(compose "$NAME" ps -q backend)" 600 "backend"
wait_healthy "$(compose "$NAME" ps -q nginx)" 240 "nginx экземпляра"

log "Системный сид (идемпотентен)"
compose "$NAME" exec -T backend node prisma/seed-system.cjs

# Конфиг внешнего прокси — по текущему набору доменов из .env (домены могли добавить)
DOMAINS="$(instance_domains "$NAME")"
if grep -q "server_name ${DOMAINS};" "$EDGE_DIR/conf.d/$NAME.conf" 2>/dev/null; then
  log "Экземпляр «$NAME» обновлён: тег $(env_value "$NAME" IMAGE_TAG)"
else
  render_template "$DEPLOY_DIR/edge/templates/instance-http.conf.template" "$EDGE_DIR/conf.d/$NAME.conf" \
    "INSTANCE=$NAME" "DOMAINS=$DOMAINS"
  reload_edge
  log "Экземпляр «$NAME» обновлён; домены изменились — конфиг прокси пересобран по HTTP, выпустите сертификат: issue-cert.sh $NAME"
fi
