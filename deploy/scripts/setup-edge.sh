#!/usr/bin/env bash
# Внешний прокси платформы: сеть platform-edge и контейнер platform-edge (порты 80/443) в /opt/platform/edge.
# Один раз на сервер. Экземпляры подключаются к сети и получают конфиги в /opt/platform/edge/conf.d.
set -Eeuo pipefail
source "$(dirname "$0")/lib.sh"
require_cmd docker

if ! docker network inspect "$EDGE_NETWORK" >/dev/null 2>&1; then
  docker network create "$EDGE_NETWORK" >/dev/null
  log "сеть $EDGE_NETWORK создана"
fi

mkdir -p "$EDGE_DIR/conf.d"
for file in nginx.conf docker-compose.yml; do
  if [ -f "$EDGE_DIR/$file" ]; then
    if ! cmp -s "$DEPLOY_DIR/edge/$file" "$EDGE_DIR/$file"; then
      warn "$EDGE_DIR/$file отличается от репозитория — оставляю ваш (сверьте с deploy/edge/$file)"
    fi
  else
    cp "$DEPLOY_DIR/edge/$file" "$EDGE_DIR/$file"
  fi
done

(cd "$EDGE_DIR" && docker compose up -d)
wait_healthy "$EDGE_CONTAINER" 60 "внешний прокси"
log "Готово: $EDGE_DIR (конфиги экземпляров — conf.d/<имя>.conf)"
