#!/usr/bin/env bash
# Ежедневный дамп базы. Бэкап хостера защищает от падения диска,
# этот — от собственной ошибки в миграции.
set -euo pipefail
DIR=/home/deploy/backups
mkdir -p "$DIR"
FILE="$DIR/penalties-$(date +%F).sql.gz"
docker exec penalties-postgres pg_dump -U penalties penalties | gzip > "$FILE"
# Держим две недели
find "$DIR" -name 'penalties-*.sql.gz' -mtime +14 -delete
echo "OK $FILE"
