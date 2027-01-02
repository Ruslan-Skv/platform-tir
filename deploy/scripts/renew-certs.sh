#!/usr/bin/env bash
# Продление сертификатов Let's Encrypt всех экземпляров (certbot renew через webroot внешнего прокси)
# и перезагрузка nginx. В cron — дважды в сутки:
#
#   0 3,15 * * *  /путь/к/platform-tir/deploy/scripts/renew-certs.sh >> /var/log/platform-renew.log 2>&1
set -Eeuo pipefail
source "$(dirname "$0")/lib.sh"
require_cmd docker

docker run --rm \
  -v "$EDGE_CERTBOT_VOLUME:/etc/letsencrypt" \
  -v "$EDGE_WWW_VOLUME:/var/www/certbot" \
  "$CERTBOT_IMAGE" renew --webroot -w /var/www/certbot --quiet

# Сертификаты смонтированы в прокси только на чтение: после обновления достаточно перечитать их
reload_edge
log "Сертификаты продлены при необходимости, nginx перечитан"
