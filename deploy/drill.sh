#!/usr/bin/env bash
# Diễn tập khôi phục trên cụm riêng trong Docker, không đụng production hay dữ liệu dev.
#   bash deploy/drill.sh
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

DRILL_DIR="$(mktemp -d)"
export DRILL_DIR APP_ENV_FILE="$DRILL_DIR/app.env" BACKUP_ENV_FILE="$DRILL_DIR/backup.env"
# Tên project riêng nên `down -v` cuối cùng chỉ xoá volume của cụm diễn tập.
dc() { docker compose -p trap-anh-drill --env-file "$APP_ENV_FILE" -f compose.yml -f drill.compose.yml "$@"; }
cleanup() {
  local code=$?
  if [[ $code -ne 0 ]]; then
    echo "DIỄN TẬP HỎNG (mã $code)" >&2
    dc logs --tail 25 web worker backup >&2 || true
  fi
  dc --profile laptop down -v --remove-orphans >/dev/null 2>&1 || true
  rm -rf -- "$DRILL_DIR"
}
trap cleanup EXIT
step() { printf '\n== %s\n' "$*"; }
must_fail() { # mô tả, thông báo lỗi phải có, lệnh...
  local what=$1 reason=$2; shift 2
  if "$@" >"$DRILL_DIR/out" 2>&1; then echo "ĐÁNG LẼ PHẢI LỖI: $what" >&2; exit 1; fi
  if ! grep -m 1 -F -- "$reason" "$DRILL_DIR/out" >"$DRILL_DIR/reason"; then
    echo "LỖI SAI LÝ DO: $what" >&2; cat "$DRILL_DIR/out" >&2; exit 1
  fi
  echo "Bị từ chối: $what ($(tr -d '\r' <"$DRILL_DIR/reason"))"
}
client() { dc run --rm --no-deps -T -e DRILL_STATE="${state:-}" web node deploy/drill-client.mjs "$@"; }
backup() { dc run --rm --no-deps -T backup "$@"; }
laptop() { dc run --rm --no-deps -T laptop "$@"; }

key="$(openssl rand -hex 10)"; secret="$(openssl rand -hex 20)"
umask 077
cat >"$APP_ENV_FILE" <<ENV
APP_DOMAINS=http://caddy, https://localhost
HTTP_PORT=${DRILL_HTTP_PORT:-8480}
HTTPS_PORT=${DRILL_HTTPS_PORT:-8443}
POSTGRES_PASSWORD=$(openssl rand -hex 24)
DB_NAME=proofing
JWT_SECRET=$(openssl rand -hex 32)
S3_ENDPOINT=http://s3:8333
S3_REGION=us-east-1
S3_BUCKET=drill-photos
S3_ACCESS_KEY_ID=$key
S3_SECRET_ACCESS_KEY=$secret
STORAGE_CLEANUP_ENABLED=true
ENV
cat >"$BACKUP_ENV_FILE" <<ENV
S3_PROVIDER=Other
BACKUP_S3_ENDPOINT=http://s3:8333
BACKUP_S3_BUCKET=drill-backup
BACKUP_S3_ACCESS_KEY_ID=$key
BACKUP_S3_SECRET_ACCESS_KEY=$secret
PHOTOS_S3_ENDPOINT=http://s3:8333
PHOTOS_S3_BUCKET=drill-photos
PHOTOS_S3_ACCESS_KEY_ID=$key
PHOTOS_S3_SECRET_ACCESS_KEY=$secret
ENV
cat >"$DRILL_DIR/s3.json" <<JSON
{"identities":[{"name":"drill","credentials":[{"accessKey":"$key","secretKey":"$secret"}],"actions":["Admin","Read","Write","List","Tagging"]}]}
JSON
chmod 644 "$DRILL_DIR/s3.json"; chmod 755 "$DRILL_DIR"
make_bucket() {
  dc exec -T s3 sh -c "echo 's3.bucket.create -name $1' | weed shell" >/dev/null
}

step "Dựng cụm: Caddy, web, worker, Postgres, backup"
dc build backup
# Bỏ qua khi image app vừa được build từ đúng code này.
[[ -n "${DRILL_SKIP_BUILD:-}" ]] || dc build web
dc up -d --wait s3
make_bucket drill-photos; make_bucket drill-backup
dc up -d --wait
curl -fsSk "https://localhost:${DRILL_HTTPS_PORT:-8443}/api/health/ready"; echo
[[ "$(curl -sk -o /dev/null -w '%{http_code}' "https://localhost:${DRILL_HTTPS_PORT:-8443}/studio")" == 200 ]]
dc logs worker | grep 'Worker đã chạy' >/dev/null
echo "Worker đã chạy"

step "Chữ ký upload khoá đúng dung lượng (kho có kiểm chữ ký)"
dc exec -T web npm run -s storage:check -w @trap-anh/server

step "Ghi dữ liệu, backup, rồi ghi thêm một ảnh sau backup"
state="$(client seed | tail -n 1)"
client verify
backup once
backup check-photos
laptop pull
client add

step "Các trường hợp phải bị từ chối"
must_fail "khôi phục đè DB đang chạy" "đã tồn tại" backup restore latest proofing
must_fail "tên DB lạ" "Tên DB chỉ gồm" backup restore latest 'x"; drop'
must_fail "bản dump không tồn tại" "Không tìm thấy bản dump" backup restore hourly/khong-co.dump proofing_x
dc run --rm --no-deps -T --entrypoint bash backup -c '
  export RCLONE_CONFIG_B_TYPE=s3 RCLONE_CONFIG_B_PROVIDER=Other RCLONE_CONFIG_B_ENDPOINT=$BACKUP_S3_ENDPOINT RCLONE_CONFIG_B_ACCESS_KEY_ID=$BACKUP_S3_ACCESS_KEY_ID RCLONE_CONFIG_B_SECRET_ACCESS_KEY=$BACKUP_S3_SECRET_ACCESS_KEY RCLONE_CONFIG_B_NO_CHECK_BUCKET=true RCLONE_CONFIG=/dev/null
  f=$(rclone lsf B:$BACKUP_S3_BUCKET/hourly | tail -n 1)
  rclone copyto B:$BACKUP_S3_BUCKET/hourly/$f /tmp/full
  head -c $(($(stat -c %s /tmp/full) * 3 / 4)) /tmp/full >/tmp/cut
  rclone copyto /tmp/cut B:$BACKUP_S3_BUCKET/broken/cut.dump
  head -c $(($(stat -c %s /tmp/full) - 200)) /tmp/full >/tmp/tail
  rclone copyto /tmp/tail B:$BACKUP_S3_BUCKET/broken/tail.dump'
must_fail "bản dump cụt cả mục lục" "end of file" backup restore broken/cut.dump proofing_cut
must_fail "bản dump thiếu đoạn cuối" "Khôi phục thất bại" backup restore broken/tail.dump proofing_tail
[[ -z "$(dc exec -T postgres psql -U proofing -Atc "SELECT 1 FROM pg_database WHERE datname IN ('proofing_x','proofing_cut','proofing_tail')")" ]]
echo "Không để lại DB dở dang"
dc stop postgres >/dev/null
must_fail "backup khi DB chết" "psql: error" backup once

step "Sự cố 1: mất VPS (xoá toàn bộ container và ổ đĩa Postgres)"
dc rm -sf web worker backup caddy postgres >/dev/null
docker volume rm trap-anh-drill_pgdata >/dev/null
started=$SECONDS
sed -i.bak -e 's/^DB_NAME=.*/DB_NAME=proofing_restored/' -e 's/^STORAGE_CLEANUP_ENABLED=.*/STORAGE_CLEANUP_ENABLED=false/' "$APP_ENV_FILE"
dc up -d --wait postgres
must_fail "backup DB trống chưa migrate" "does not exist" backup once
backup restore latest proofing_restored
backup check-photos
dc up -d --wait web caddy
client verify
echo "Khôi phục DB và chạy lại web: $((SECONDS - started)) giây"

dc exec -T postgres sh -c 'createdb -U proofing -T template0 trong && pg_dump -U proofing --schema-only proofing_restored | psql -qU proofing trong >/dev/null'
must_fail "backup DB trống đã migrate" "chưa có studio nào" dc run --rm --no-deps -T -e PGDATABASE=trong backup once

step "Sự cố 2: mất sạch kho ảnh, lấy lại từ laptop"
dc exec -T s3 sh -c "echo 's3.bucket.delete -name drill-photos' | weed shell" >/dev/null
make_bucket drill-photos
must_fail "kho ảnh rỗng" "Ảnh thiếu" backup check-photos
started=$SECONDS
laptop restore-photos
backup check-photos
client verify
echo "Đưa ảnh từ laptop lên lại: $((SECONDS - started)) giây"

step "DIỄN TẬP ĐẠT"
