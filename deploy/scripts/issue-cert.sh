#!/usr/bin/env bash
# Сертификат Let's Encrypt для экземпляра: все домены из .env (DOMAINS, основной — первым) в одном
# сертификате, проверка через webroot внешнего прокси. После выпуска — конфиг HTTPS в conf.d/<имя>.conf.
#
#   deploy/scripts/issue-cert.sh <имя>            # выпуск или продление набора доменов
#   FORCE=1 deploy/scripts/issue-cert.sh <имя>    # перевыпустить принудительно (лимит Let's Encrypt — 5/неделю)
#
# До запуска домены должны указывать на этот сервер: сценарий проверяет разрешение имён и предупреждает
# при расхождении; продолжить всё равно — CONFIRM_DNS=1.
# Продление по расписанию — deploy/scripts/renew-certs.sh (cron).
set -Eeuo pipefail
source "$(dirname "$0")/lib.sh"
require_cmd docker

[ $# -eq 1 ] || die "использование: $0 <имя>"
NAME="$1"
require_instance "$NAME"

DOMAINS="$(instance_domains "$NAME")"
MAIN_DOMAIN="$(instance_main_domain "$NAME")"
ACME_EMAIL="$(env_value "$NAME" ACME_EMAIL)"
[ -n "$DOMAINS" ] || die "в .env экземпляра не задан DOMAINS"
valid_domain "$MAIN_DOMAIN" || die "основной домен «$MAIN_DOMAIN» в .env некорректен"

# --- проверка DNS -----------------------------------------------------------------------
HOST_PUBLIC_IP="$(public_ip)"
DNS_OK=1
RESOLVED=""
for d in $DOMAINS; do
  ip="$(getent ahostsv4 "$d" 2>/dev/null | awk '{ print $1 }' | head -1 || true)"
  RESOLVED="$RESOLVED
      $d → ${ip:-не разрешается}"
  if [ -z "$ip" ]; then
    DNS_OK=0
  elif [ -n "$HOST_PUBLIC_IP" ] && [ "$ip" != "$HOST_PUBLIC_IP" ] && ! ip -o addr show 2>/dev/null | grep -qw "$ip"; then
    DNS_OK=0
  fi
done
printf 'Разрешение доменов:%s\n' "$RESOLVED"
printf 'Внешний адрес сервера: %s\n' "${HOST_PUBLIC_IP:-не определён (нет доступа к api.ipify.org)}"
if [ "$DNS_OK" -ne 1 ] && [ "${CONFIRM_DNS:-}" != "1" ]; then
  die "домены указывают не на этот сервер (или ещё не делегированы). Let's Encrypt откажет. После правки DNS повторите; продолжить принудительно — CONFIRM_DNS=1"
fi

# --- выпуск сертификата -----------------------------------------------------------------
CERTBOT_ARGS=(certonly --webroot -w /var/www/certbot --non-interactive --agree-tos --keep-until-expiring
  -m "$ACME_EMAIL" --cert-name "$MAIN_DOMAIN")
for d in $DOMAINS; do
  CERTBOT_ARGS+=(-d "$d")
done
[ "${FORCE:-}" = "1" ] && CERTBOT_ARGS+=(--force-renewal)

log "certbot: ${DOMAINS}"
docker run --rm \
  -v "$EDGE_CERTBOT_VOLUME:/etc/letsencrypt" \
  -v "$EDGE_WWW_VOLUME:/var/www/certbot" \
  "$CERTBOT_IMAGE" "${CERTBOT_ARGS[@]}"

# --- конфиг HTTPS во внешнем прокси ------------------------------------------------------
render_template "$DEPLOY_DIR/edge/templates/instance.conf.template" "$EDGE_DIR/conf.d/$NAME.conf" \
  "INSTANCE=$NAME" "DOMAINS=$DOMAINS" "CERT_NAME=$MAIN_DOMAIN"
reload_edge
log "HTTPS включён: https://$MAIN_DOMAIN (конфиг $EDGE_DIR/conf.d/$NAME.conf)"
