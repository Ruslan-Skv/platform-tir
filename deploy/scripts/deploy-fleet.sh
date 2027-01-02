#!/usr/bin/env bash
# Обновить все экземпляры на сервере по очереди (каждый — deploy-instance.sh: образы, миграции, сид).
# Один упавший экземпляр не останавливает остальные; в конце — сводка.
#
#   deploy/scripts/deploy-fleet.sh [тег-образов]
set -Eeuo pipefail
source "$(dirname "$0")/lib.sh"
TAG="${1:-}"
FAILED=()
DONE=()

[ -d "$INSTANCES_DIR" ] || die "нет каталога $INSTANCES_DIR — экземпляры ещё не создавались"
mapfile -t INSTANCES < <(find "$INSTANCES_DIR" -mindepth 1 -maxdepth 1 -type d -name '[a-z0-9]*' | sort)

[ "${#INSTANCES[@]}" -gt 0 ] || die "в $INSTANCES_DIR нет экземпляров"

for dir in "${INSTANCES[@]}"; do
  name="$(basename "$dir")"
  [ -f "$dir/.env" ] || continue
  printf '\n=== %s ===\n' "$name"
  if "$DEPLOY_DIR/scripts/deploy-instance.sh" "$name" $TAG; then
    DONE+=("$name")
  else
    warn "экземпляр «$name» не обновлён — продолжаю со следующим"
    FAILED+=("$name")
  fi
done

printf '\nГотово: %s\n' "${DONE[*]:-—}"
if [ "${#FAILED[@]}" -gt 0 ]; then
  warn "с ошибками: ${FAILED[*]}"
  exit 1
fi
