#!/usr/bin/env bash
# Tạo logical dump PostgreSQL. Không đọc .env để tránh chọn nhầm DB.
set -euo pipefail
umask 077
if [[ $# -ne 1 || ! -d "$1" ]]; then
  echo "Usage: bash scripts/backup-db.sh /path/to/private-encrypted-backup-directory" >&2
  exit 2
fi
: "${PGHOST:?Supply PGHOST explicitly}"
: "${PGDATABASE:?Supply PGDATABASE explicitly}"
: "${PGUSER:?Supply PGUSER explicitly}"
# Không hỏi password tương tác khi chạy cron; dùng PGPASSFILE hoặc secret của job.
backup_dir="$(cd -- "$1" && pwd -P)"
repo_dir="$(cd -- "$(dirname -- "${BASH_SOURCE[0]}")/.." && pwd -P)"
case "$backup_dir/" in
  "$repo_dir/"*) echo "Refusing to store a database backup inside the repository." >&2; exit 2;;
esac
name="trap-anh-$(date -u +%Y%m%dT%H%M%SZ)"
partial="$(mktemp "$backup_dir/.$name.XXXXXXXX")"
trap 'rm -f -- "$partial"' EXIT
pg_dump --no-password --format=custom --no-owner --no-acl --file="$partial"
pg_restore --list "$partial" >/dev/null
# Không ghi đè bản sao của lần chạy khác trong cùng một giây.
final="$backup_dir/$name-${partial##*.}.dump"
mv -- "$partial" "$final"
echo "PostgreSQL backup verified (archive listing): $final"
