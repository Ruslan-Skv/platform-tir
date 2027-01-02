#!/usr/bin/env bash
# Общие функции сценариев деплоя (deploy/scripts/*.sh). Подключается через source.
set -Eeuo pipefail

PLATFORM_ROOT="${PLATFORM_ROOT:-/opt/platform}"
INSTANCES_DIR="$PLATFORM_ROOT/instances"
EDGE_DIR="$PLATFORM_ROOT/edge"
EDGE_NETWORK="platform-edge"
EDGE_CONTAINER="platform-edge"
EDGE_CERTBOT_VOLUME="platform-edge-certbot"
EDGE_WWW_VOLUME="platform-edge-www"
CERTBOT_IMAGE="${CERTBOT_IMAGE:-certbot/certbot:latest}"
DEPLOY_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

log()  { printf '\033[1;32m[ок]\033[0m %s\n' "$*"; }
info() { printf '      %s\n' "$*"; }
warn() { printf '\033[1;33m[!]\033[0m  %s\n' "$*"; }
die()  { printf '\033[1;31m[ошибка]\033[0m %s\n' "$*" >&2; exit 1; }

require_cmd() {
  local c
  for c in "$@"; do
    command -v "$c" >/dev/null 2>&1 || die "нужна команда: $c"
  done
}

hex_secret() { openssl rand -hex "${1:-32}"; }

valid_instance_name() { [[ "$1" =~ ^[a-z0-9][a-z0-9-]{0,30}[a-z0-9]$ ]]; }
valid_domain() { [[ "$1" =~ ^([a-z0-9]([a-z0-9-]{0,61}[a-z0-9])?\.)+[a-z]{2,63}$ ]]; }

instance_dir() { printf '%s/%s' "$INSTANCES_DIR" "$1"; }

require_instance_name() {
  valid_instance_name "$1" || die "имя экземпляра «$1»: строчные латиница и цифры, дефис внутри, 2–31 символ"
}

require_instance() {
  require_instance_name "$1"
  [ -f "$(instance_dir "$1")/.env" ] || die "экземпляр «$1» не найден в $INSTANCES_DIR (создание: provision-instance.sh)"
}

# docker compose в каталоге экземпляра; имя проекта = имя экземпляра
compose() {
  local name="$1"
  shift
  (cd "$(instance_dir "$name")" && docker compose -p "$name" --env-file .env -f docker-compose.yml "$@")
}

# Значение переменной из .env экземпляра (последняя строка с таким ключом)
env_value() {
  local file key value
  file="$(instance_dir "$1")/.env"
  key="$2"
  value="$(grep -E "^${key}=" "$file" | tail -1 | cut -d= -f2- | tr -d '\r"' || true)"
  printf '%s' "$value"
}

# Заменить значение переменной в .env экземпляра (значения — без | и перевода строки)
env_set() {
  local file key value
  file="$(instance_dir "$1")/.env"
  key="$2"
  value="$3"
  if grep -qE "^${key}=" "$file"; then
    sed -i "s|^${key}=.*|${key}=${value}|" "$file"
  else
    printf '%s=%s\n' "$key" "$value" >> "$file"
  fi
}

# Ждать статус healthy у контейнера
wait_healthy() {
  local container="$1" timeout="${2:-180}" what="$3" deadline status
  [ -n "$container" ] || die "контейнер не найден: $what"
  deadline=$((SECONDS + timeout))
  while [ "$SECONDS" -lt "$deadline" ]; do
    status="$(docker inspect -f '{{.State.Health.Status}}' "$container" 2>/dev/null || true)"
    if [ "$status" = "healthy" ]; then
      log "$what: готов"
      return 0
    fi
    if [ "$(docker inspect -f '{{.State.Status}}' "$container" 2>/dev/null || true)" = "exited" ]; then
      die "$what: контейнер завершился. Логи: docker logs $container"
    fi
    sleep 5
  done
  die "не дождались готовности: $what. Логи: docker logs $container"
}

# Рендер шаблона: {{VAR}} → значение; остальные переменные шаблона — ошибка
render_template() {
  local template="$1" out="$2" content kv key value
  shift 2
  content="$(cat "$template")"
  for kv in "$@"; do
    key="${kv%%=*}"
    value="${kv#*=}"
    content="${content//\{\{${key}\}\}/$value}"
  done
  if [[ "$content" == *'{{'* ]]; then
    die "в шаблоне $template остались незаполненные переменные: $(grep -o '{{[A-Z_]*}}' <<<"$content" | sort -u | tr '\n' ' ')"
  fi
  printf '%s\n' "$content" > "$out"
}

# Проверить конфиг внешнего прокси и перезагрузить его
reload_edge() {
  docker exec "$EDGE_CONTAINER" nginx -t >/dev/null 2>&1 || {
    docker exec "$EDGE_CONTAINER" nginx -t || true
    die "конфигурация nginx не проходит проверку — смотрите conf.d/*.conf в $EDGE_DIR"
  }
  docker exec "$EDGE_CONTAINER" nginx -s reload
}

# Список доменов экземпляра (через пробел) и основной домен (первый)
instance_domains() { env_value "$1" DOMAINS; }
instance_main_domain() { local d; d="$(instance_domains "$1")"; printf '%s' "${d%% *}"; }

# Разрешается ли домен на этот хост (сравнение с адресами хоста и внешним IP)
public_ip() { curl -fsS --max-time 10 https://api.ipify.org 2>/dev/null || true; }
