# Chạy Tráp Ảnh trên VPS

Một VPS 2 vCPU/4GB chạy Caddy (HTTPS), web, worker, PostgreSQL và backup bằng Docker Compose. Ảnh nằm trên Cloudflare R2. Mọi file ở thư mục `deploy/`.

## 1. Chuẩn bị Cloudflare R2

1. Tạo hai bucket **riêng tư**: một cho ảnh, một cho backup.
2. Tạo ba API token, mỗi token chỉ áp dụng cho bucket ghi bên dưới:

   | Token | Quyền | Bucket | Dùng ở |
   | --- | --- | --- | --- |
   | app | Object Read & Write | ảnh | VPS, `deploy/.env` |
   | backup | Object Read & Write | backup | VPS, `deploy/.env.backup` |
   | đọc | Object Read only | ảnh và backup | laptop; phần `PHOTOS_` trên VPS |

3. Đặt CORS cho bucket ảnh trong dashboard. App không tự đặt vì token object không có quyền này, nên **không** khai `S3_CORS_ORIGIN(S)` trong `deploy/.env`:

```json
[
  {
    "AllowedOrigins": ["https://trapanh.shop"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["content-type"],
    "MaxAgeSeconds": 3600
  }
]
```

4. Thử bucket ảnh trước khi dùng. Điền 5 biến `S3_*` vào `deploy/.env.r2` rồi chạy từ thư mục gốc:

```sh
npm run build:shared && (cd server && node --env-file=../deploy/.env.r2 --import tsx prisma/check-storage.ts --origin https://trapanh.shop)
```

Lệnh ghi vài file nhỏ dưới `_check/`, kiểm tra chữ ký có khoá đúng dung lượng, tải về, CORS, rồi xoá các file đó. Có dòng `HỎNG` thì chưa được đưa vào chạy.

## 2. Chuẩn bị VPS

1. Tạo máy Ubuntu 24.04. Ở firewall của nhà cung cấp chỉ mở 80, 443 và 22 (nên giới hạn 22 theo IP của mình). Đăng nhập bằng SSH key, tắt đăng nhập bằng mật khẩu.
2. Cài Docker Engine và Compose plugin theo [tài liệu Docker](https://docs.docker.com/engine/install/ubuntu/).
3. Thêm 2GB swap: build image ngay trên máy 4GB cần khoảng dự phòng này.

```sh
sudo fallocate -l 2G /swapfile && sudo chmod 600 /swapfile && sudo mkswap /swapfile && sudo swapon /swapfile
echo '/swapfile none swap sw 0 0' | sudo tee -a /etc/fstab
```

4. Trỏ bản ghi A của tên miền về VPS. Trên Cloudflare chọn **DNS only** (đám mây xám). Bật đám mây cam sẽ thêm một proxy, khiến app ghi nhận sai IP khách và khoá PIN hoạt động sai.

## 3. Chạy

Clone repo, rồi trong thư mục `deploy/`:

```sh
cp .env.example .env && cp .env.backup.example .env.backup && chmod 600 .env .env.backup
```

Điền giá trị vào hai file, sau đó:

```sh
docker compose up -d --build --wait
docker compose exec web npm run storage:check -w @trap-anh/server
docker compose exec backup bash deploy/backup.sh once
docker compose exec backup bash deploy/backup.sh check-photos
```

Kiểm tra `https://<tên miền>/api/health/ready`. Cập nhật phiên bản: `git pull` rồi chạy lại lệnh `up`. Web tự chạy migration trước khi worker khởi động.

Lưu `.env` và `.env.backup` trong trình quản lý mật khẩu. Mất VPS mà không còn hai file này thì không dựng lại được ngay.

## 4. Backup

| Bản | Tần suất | Giữ |
| --- | --- | --- |
| `hourly/` | mỗi giờ | 48 giờ |
| `daily/` | bản đầu tiên mỗi ngày (UTC) | 14 ngày |
| `weekly/` | bản đầu tiên mỗi tuần | 8 tuần |

- Mất VPS thì mất tối đa khoảng 1 giờ dữ liệu DB. Ảnh không mất vì nằm trên R2.
- Quá 2 giờ không có bản mới thì `docker compose ps` báo `backup` là `unhealthy`. Repo chưa gửi cảnh báo ra ngoài.
- DB chưa có studio nào trong khi kho đã có bản dump thì backup dừng, để VPS mới dựng không ghi bản rỗng thành bản mới nhất.

### Bản thứ hai trên laptop

Laptop phải bật mã hoá ổ đĩa vì chứa ảnh của khách. Tạo `deploy/.env.backup` với token **chỉ đọc**, rồi hẹn giờ chạy mỗi ngày:

```sh
LAPTOP_BACKUP_DIR=/duong-dan/trap-anh-backup docker compose -f compose.laptop.yml run --rm pull
```

Trên Linux, `LAPTOP_UID` (mặc định 1000) phải là chủ của thư mục đó. Ảnh bị xoá trên R2 được chuyển sang `deleted/` và giữ thêm 30 ngày. Lệnh trả mã lỗi khi kho không có dump mới trong 3 giờ, nên đây cũng là chỗ phát hiện backup trên VPS bị dừng.

## 5. Khôi phục

### Mất VPS hoặc hỏng DB

1. Dựng máy theo mục 2, đặt lại `.env` và `.env.backup`. Trong `.env` sửa `STORAGE_CLEANUP_ENABLED=false`. **Bắt buộc**: DB khôi phục không biết các ảnh mới nhất, job dọn kho sẽ coi chúng là rác và xoá.
2. Nếu máy cũ còn chạy: `docker compose stop web worker backup`.
3. Khôi phục vào DB **tên mới**. Script không ghi đè DB nào:

```sh
docker compose build
docker compose up -d --wait postgres
docker compose run --rm --no-deps backup list
docker compose run --rm --no-deps backup restore latest proofing_restored
```

4. Trong `.env` đặt `DB_NAME=proofing_restored`, rồi đối chiếu với kho ảnh và mở web. Chưa chạy worker vì worker sẽ gửi các email đang chờ trong DB cũ:

```sh
docker compose run --rm --no-deps backup check-photos
docker compose up -d --wait web caddy
```

5. Đăng nhập, mở album, tải thử ảnh. Ổn thì `docker compose up -d --wait` để chạy worker và backup.
6. Bật lại `STORAGE_CLEANUP_ENABLED` khi đã xử lý xong các file "Kho có mà DB không biết". Đây thường là ảnh studio tải lên sau bản dump cuối; studio cần tải lại.

### Mất bucket ảnh

Tạo bucket mới, đặt CORS. Trên laptop tạm thay phần `PHOTOS_` bằng token ghi của bucket mới rồi chạy:

```sh
LAPTOP_BACKUP_DIR=/duong-dan/trap-anh-backup docker compose -f compose.laptop.yml run --rm pull restore-photos
```

Sửa `S3_*` trong `.env` trên VPS, chạy lại `up`, rồi `check-photos`.

### Diễn tập

`bash deploy/drill.sh` dựng một cụm riêng bằng Docker, ghi dữ liệu, xoá hẳn DB rồi xoá hẳn kho ảnh, khôi phục và so từng byte ảnh. Kho trong diễn tập là bản giả lập có kiểm chữ ký, không phải R2. Chạy lại mỗi khi sửa thư mục `deploy/`.
