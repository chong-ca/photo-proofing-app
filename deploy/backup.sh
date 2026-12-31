#!/usr/bin/env bash
# Chạy trong container backup. Xem docs/deploy-vps.md
set -euo pipefail

usage() {
  cat >&2 <<'TXT'
Lệnh:
  loop                        Dump DB mỗi giờ (mặc định của container)
  once                        Dump DB ngay một lần
  list                        Liệt kê các bản dump trên kho
  restore <latest|đường dẫn> <tên DB mới>
                              Khôi phục vào DB chưa tồn tại, không ghi đè DB nào
  check-photos                So bảng ảnh trong DB với kho ảnh
  pull                        (Laptop) Kéo dump và ảnh về /backup
  restore-photos              (Laptop) Đưa ảnh trong /backup lên kho ảnh
TXT
  exit 2
}

remote() { # tên remote, tiền tố biến
  local name=$1 prefix=$2 field
  for field in ENDPOINT ACCESS_KEY_ID SECRET_ACCESS_KEY BUCKET; do
    local var="${prefix}_${field}"
    [[ -n "${!var:-}" ]] || { echo "Thiếu biến $var" >&2; exit 2; }
    export "RCLONE_CONFIG_${name}_${field}=${!var}"
  done
  export "RCLONE_CONFIG_${name}_TYPE=s3"
  export "RCLONE_CONFIG_${name}_PROVIDER=${S3_PROVIDER:-Cloudflare}"
  # Token chỉ có quyền trên object, không được tạo hay kiểm tra bucket.
  export "RCLONE_CONFIG_${name}_NO_CHECK_BUCKET=true"
}
use_backup() { remote BACKUP BACKUP_S3; dumps="BACKUP:$BACKUP_S3_BUCKET"; }
use_photos() { remote PHOTOS PHOTOS_S3; photos="PHOTOS:$PHOTOS_S3_BUCKET"; }
# Không có rclone.conf: mọi cấu hình đi qua biến môi trường.
export RCLONE_CONFIG=/dev/null

work="$(mktemp -d)"
trap 'rm -rf -- "$work"' EXIT

dump_once() {
  use_backup
  # VPS mới dựng có DB trống: không để bản dump rỗng thành "latest" và đẩy dần bản thật ra khỏi kho.
  # Bảng chưa có (chưa migrate) thì psql lỗi và lượt này dừng ở đây.
  if [[ "$(psql -Atc 'SELECT count(*) FROM studio')" == 0 ]] && latest_dump >/dev/null 2>&1; then
    echo "DB $PGDATABASE chưa có studio nào nhưng kho đã có bản dump: không ghi thêm" >&2
    exit 1
  fi
  bash scripts/backup-db.sh "$work"
  local file
  file="$(find "$work" -name '*.dump')"
  rclone copy "$file" "$dumps/hourly"
  # Bản đầu tiên của mỗi ngày, mỗi tuần được giữ lâu hơn.
  rclone copyto --ignore-existing "$file" "$dumps/daily/$(date -u +%Y-%m-%d).dump"
  rclone copyto --ignore-existing "$file" "$dumps/weekly/$(date -u +%G-W%V).dump"
  # Chỉ dọn sau khi bản mới đã lên kho: dump hỏng nhiều ngày cũng không làm mất các bản cũ.
  rclone delete --min-age 48h "$dumps/hourly"
  rclone delete --min-age 14d "$dumps/daily"
  rclone delete --min-age 56d "$dumps/weekly"
  touch /tmp/last-success
  echo "Đã lưu $(basename "$file") ($(stat -c %s "$file") byte)"
}

loop() {
  while true; do
    # Tiến trình con: lỗi một lượt không dừng vòng lặp, và set -e vẫn có hiệu lực trong lượt đó.
    if bash "$0" once; then
      sleep $((3600 - $(date +%s) % 3600))
    else
      echo "LỖI: backup thất bại, thử lại sau 5 phút" >&2
      sleep 300
    fi
  done
}

latest_dump() {
  local name
  name="$(rclone lsf --files-only "$dumps/hourly" | sort | tail -n 1)"
  [[ -n "$name" ]] || { echo "Kho backup chưa có bản dump nào" >&2; return 1; }
  echo "hourly/$name"
}

restore() {
  local source=$1 db=$2
  [[ "$db" =~ ^[a-z_][a-z0-9_]*$ ]] || { echo "Tên DB chỉ gồm chữ thường, số và dấu _" >&2; exit 2; }
  if [[ -n "$(psql -d postgres -Atc "SELECT 1 FROM pg_database WHERE datname = '$db'")" ]]; then
    echo "DB \"$db\" đã tồn tại. Chọn tên khác, script không ghi đè." >&2
    exit 1
  fi
  use_backup
  [[ "$source" != latest ]] || source="$(latest_dump)"
  echo "Khôi phục $source vào DB $db"
  rclone copyto "$dumps/$source" "$work/restore.dump"
  # rclone không báo lỗi khi file nguồn không tồn tại.
  [[ -s "$work/restore.dump" ]] || { echo "Không tìm thấy bản dump $source trên kho" >&2; exit 1; }
  pg_restore --list "$work/restore.dump" >/dev/null
  createdb "$db"
  if ! pg_restore --exit-on-error --single-transaction --no-owner --no-acl --dbname="$db" "$work/restore.dump"; then
    dropdb "$db"
    echo "Khôi phục thất bại, đã bỏ DB $db vừa tạo" >&2
    exit 1
  fi
  psql -d "$db" -Atc "SELECT 'Xong: ' || (SELECT count(*) FROM studio) || ' studio, ' || (SELECT count(*) FROM album) || ' album, ' || (SELECT count(*) FROM photo) || ' ảnh'"
}

check_photos() {
  use_photos
  psql -Atc "SELECT p.storage_key FROM photo p JOIN album a ON a.id = p.album_id WHERE a.files_purged_at IS NULL" | LC_ALL=C sort >"$work/db"
  rclone lsf -R --files-only "$photos" >"$work/all"
  { grep -E '^albums/[^/]+/(originals|edited)/' "$work/all" || true; } | LC_ALL=C sort >"$work/store"
  LC_ALL=C comm -23 "$work/db" "$work/store" >"$work/missing"
  LC_ALL=C comm -13 "$work/db" "$work/store" >"$work/extra"
  echo "DB có $(wc -l <"$work/db") ảnh. Thiếu trên kho: $(wc -l <"$work/missing"). Kho có mà DB không biết: $(wc -l <"$work/extra")."
  if [[ -s "$work/missing" ]]; then
    echo "Ảnh thiếu (tối đa 20 dòng):" >&2
    head -n 20 "$work/missing" >&2
    exit 1
  fi
}

pull() {
  use_backup
  use_photos
  mkdir -p /backup/db /backup/photos /backup/deleted
  rclone copy "$dumps" /backup/db
  # Ảnh bị xoá trên kho được chuyển sang deleted/ và giữ 30 ngày, phòng khi xoá nhầm.
  rclone sync "$photos" /backup/photos --backup-dir "/backup/deleted/$(date -u +%Y-%m-%d)"
  find /backup/deleted -mindepth 1 -maxdepth 1 -type d -mtime +30 -exec rm -rf -- {} +
  find /backup/db -name '*.dump' -mtime +60 -delete
  echo "Đã kéo về: $(find /backup/photos -type f | wc -l) file ảnh, $(find /backup/db -name '*.dump' | wc -l) bản dump"
  if [[ -z "$(rclone lsf --files-only --max-age 3h "$dumps/hourly")" ]]; then
    echo "CẢNH BÁO: kho không có bản dump nào trong 3 giờ qua, kiểm tra container backup trên VPS" >&2
    exit 1
  fi
}

restore_photos() {
  use_photos
  rclone copy /backup/photos "$photos"
  echo "Đã đưa ảnh lên kho $PHOTOS_S3_BUCKET"
}

case "${1:-}" in
  loop) loop ;;
  once) dump_once ;;
  list) use_backup; rclone lsl "$dumps" ;;
  restore) [[ $# -eq 3 ]] || usage; restore "$2" "$3" ;;
  check-photos) check_photos ;;
  pull) pull ;;
  restore-photos) restore_photos ;;
  *) usage ;;
esac
