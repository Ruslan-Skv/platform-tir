#!/usr/bin/env bash
# Управление экземпляром платформы.
#
#   deploy/scripts/instance.sh <имя> status            состояние сервисов, домены, тег образов
#   deploy/scripts/instance.sh <имя> logs [сервис]     хвост логов (backend|frontend|nginx|postgres|elasticsearch)
#   deploy/scripts/instance.sh <имя> shell [сервис]    интерактивный терминал в контейнере (по умолчанию backend)
#   deploy/scripts/instance.sh <имя> seed              системный сид (идемпотентен)
#   deploy/scripts/instance.sh <имя> superadmin        пересоздать супер-администратора (пароль из .env или случайный)
#   deploy/scripts/instance.sh <имя> backup            дамп базы + архив загрузок в backups/ (хранение BACKUP_KEEP, по умолчанию 14)
#   deploy/scripts/instance.sh <имя> restore <файл.sql.gz>   восстановить базу из дампа (экземпляр останавливается)
#   deploy/scripts/instance.sh <имя> remove            остановить и удалить экземпляр со всеми данными (спрашивает подтверждение)
set -Eeuo pipefail
source "$(dirname "$0")/lib.sh"
require_cmd docker

[ $# -ge 2 ] || die "использование: $0 <имя> status|logs|shell|seed|superadmin|backup|restore|remove"
NAME="$1"
COMMAND="$2"
shift 2
require_instance "$NAME"
DIR="$(instance_dir "$NAME")"

case "$COMMAND" in
  status)
    printf 'Экземпляр «%s»: %s\n' "$NAME" "$DIR"
    printf 'Домены: %s\n' "$(instance_domains "$NAME")"
    printf 'Образы: %s/*:%s\n' "$(env_value "$NAME" GHCR_IMAGE_PREFIX)" "$(env_value "$NAME" IMAGE_TAG)"
    compose "$NAME" ps
    ;;

  logs)
    compose "$NAME" logs --tail=200 -f "${1:-backend}"
    ;;

  shell)
    compose "$NAME" exec "${1:-backend}" sh
    ;;

  seed)
    compose "$NAME" exec -T backend node prisma/seed-system.cjs
    ;;

  superadmin)
    compose "$NAME" exec -T backend node prisma/create-super-admin.cjs
    ;;

  backup)
    POSTGRES_USER="$(env_value "$NAME" POSTGRES_USER)"
    POSTGRES_DB="$(env_value "$NAME" POSTGRES_DB)"
    STAMP="$(date +%F-%H%M)"
    mkdir -p "$DIR/backups"
    compose "$NAME" exec -T postgres pg_dump -U "$POSTGRES_USER" "$POSTGRES_DB" | gzip > "$DIR/backups/$NAME-$STAMP.sql.gz"
    docker run --rm -v "${NAME}_uploads:/data:ro" -v "$DIR/backups:/backup" alpine \
      tar czf "/backup/$NAME-uploads-$STAMP.tgz" -C /data . >/dev/null
    find "$DIR/backups" -name "$NAME-*.sql.gz" -mtime "+${BACKUP_KEEP:-14}" -delete
    find "$DIR/backups" -name "$NAME-uploads-*.tgz" -mtime "+${BACKUP_KEEP:-14}" -delete
    log "Копия: $DIR/backups/$NAME-$STAMP.sql.gz и $NAME-uploads-$STAMP.tgz (хранение ${BACKUP_KEEP:-14} дней)"
    ;;

  restore)
    FILE="${1:-}"
    [ -n "$FILE" ] && [ -f "$FILE" ] || die "укажите файл дампа .sql.gz из backups/"
    POSTGRES_USER="$(env_value "$NAME" POSTGRES_USER)"
    POSTGRES_DB="$(env_value "$NAME" POSTGRES_DB)"
    warn "База «$POSTGRES_DB» будет заменена содержимым $FILE; экземпляр на время остановится"
    read -r -p "Продолжить? (yes/нет): " ANSWER
    [ "$ANSWER" = "yes" ] || die "отменено"
    compose "$NAME" stop backend frontend nginx
    compose "$NAME" exec -T postgres psql -U "$POSTGRES_USER" -d postgres -c "DROP DATABASE \"$POSTGRES_DB\"" -c "CREATE DATABASE \"$POSTGRES_DB\""
    gunzip -c "$FILE" | compose "$NAME" exec -T postgres psql -U "$POSTGRES_USER" -d "$POSTGRES_DB" -v ON_ERROR_STOP=1 -q
    compose "$NAME" up -d
    log "База восстановлена, экземпляр запущен"
    ;;

  remove)
    warn "Экземпляр «$NAME» будет остановлен и удалён вместе с базой, загрузками и каталогом $DIR."
    read -r -p "Для подтверждения введите имя экземпляра: " ANSWER
    [ "$ANSWER" = "$NAME" ] || die "имя не совпало — отмена"
    compose "$NAME" down -v --remove-orphans
    rm -f "$EDGE_DIR/conf.d/$NAME.conf"
    reload_edge
    rm -rf "$DIR"
    log "Экземпляр «$NAME» удалён (сертификат Let's Encrypt остался; удалить: docker run --rm -v $EDGE_CERTBOT_VOLUME:/etc/letsencrypt $CERTBOT_IMAGE delete --cert-name <домен>)"
    ;;

  *)
    die "неизвестная команда: $COMMAND (status|logs|shell|seed|superadmin|backup|restore|remove)"
    ;;
esac
