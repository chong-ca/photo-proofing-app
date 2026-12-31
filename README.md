# Tráp Ảnh

Tráp Ảnh giúp studio gửi album qua một đường link để khách chọn ảnh, góp ý và nhận ảnh. Studio đặt số ảnh khách được chọn, nhận danh sách đã chốt và quản lý thời hạn lưu trữ.

## Cấu trúc
- `packages/shared`: zod schema dùng chung web và server
- `server`: NestJS API (cổng 4100, prefix `/api`)
- `web`: Vite + React + Tailwind (cổng 4101, proxy `/api` sang server)
- `e2e`: Playwright, chạy cả luồng thật trên trình duyệt (Chromium desktop + khung điện thoại)

## Chạy local
```bash
cp .env.example .env      # sửa cổng nếu trùng
npm install
npm run db:up             # Postgres :5436, S3 (SeaweedFS) :9100
npm run dev:server
npm run dev:web           # http://localhost:4101
```

Sau khi áp dụng migration cho ảnh 960 px, có thể tạo bản mobile cho các album cũ bằng `npm run photos:backfill-mobile-previews -w @trap-anh/server`. Thêm `-- --album <id>` để chạy cho một album. Ảnh cũ dùng bản 1600 px trong lúc chờ bổ sung.

## Nhập ảnh từ Google Drive

Bật Google Drive API trong Google Cloud và tạo API key giới hạn cho Drive API. Đặt key vào `GOOGLE_DRIVE_API_KEY` trong `.env` hoặc cấu hình môi trường của server. Áp dụng migration bằng `npm run db:deploy` rồi khởi động lại server.

Trong album, mở tab **Upload**, chọn **Ảnh gốc cho khách chọn** và thư mục đích. Dán link một ảnh hoặc thư mục Drive đã bật **Bất kỳ ai có đường liên kết** và cho phép tải xuống. Bấm **Kiểm tra link** để xem trước, sau đó bấm **Nhập ảnh**. Mỗi lượt đọc tối đa 1.000 mục cấp đầu tiên. Studio có thể tải lại trang để theo dõi tiến độ.

## Email thông báo cho khách

Áp dụng migration bằng `npm run db:deploy`. Đặt `RESEND_API_KEY`, `ALBUM_EMAIL_FROM` (địa chỉ thuộc domain gửi đã xác minh) và `ALBUM_EMAIL_ORIGIN` (địa chỉ web khách mở được), rồi khởi động lại server. Lúc đó album khách hiện nút **Nhận thông báo qua email**. [Tài liệu cấu hình tên miền gửi của Resend](https://resend.com/docs/dashboard/domains/introduction)

Khi server đang chạy, app kiểm tra thư chờ mỗi phút. Với môi trường có thể tạm ngủ, tạo lịch bên ngoài gọi `POST /api/album-email/run` mỗi 5 phút. Đặt `ALBUM_EMAIL_CRON_SECRET` riêng trên server và truyền trong header `Authorization: Bearer <secret>` từ lịch. App kiểm tra lại hạn và trạng thái album trước khi gửi. Thư lỗi tạm thời được thử lại trong thời gian còn hiệu lực của thông báo.

## Deploy thử trên Render Free

Tạo project PostgreSQL trên Neon và bucket Standard riêng tư trên Cloudflare R2. Tạo khóa R2 có quyền đọc và ghi cho bucket.

Trên Render, tạo **Web Service** từ repo GitHub private. Chọn **Node**, **Singapore** và **Free**, rồi để trống **Root Directory**.

| Cài đặt | Giá trị |
| --- | --- |
| Build Command | `npm ci --include=dev && npm run build` |
| Start Command | `npm run start:render` |
| Health Check Path | `/api/health` |

Thêm các biến sau trong phần **Environment** của Render.

```dotenv
NODE_ENV=production
NODE_VERSION=22.22.0
DATABASE_URL=<chuỗi kết nối trực tiếp từ Neon>
JWT_SECRET=<tạo bằng openssl rand -base64 48>
S3_ENDPOINT=<S3 API endpoint của R2, không kèm tên bucket>
S3_REGION=auto
S3_BUCKET=<tên bucket R2>
S3_ACCESS_KEY_ID=<Access Key ID của R2>
S3_SECRET_ACCESS_KEY=<Secret Access Key của R2>
```

Lệnh khởi động áp dụng migration, khởi tạo các gói mặc định khi chưa có gói nào, rồi phục vụ web và API chung một địa chỉ. Để tạo super admin `admin@proofing.local`, thêm `SEED_ADMIN_PASSWORD` cho lần deploy đầu và gỡ biến đó sau khi đăng nhập được tại `/admin/login`.

Trong **Settings → CORS Policy** của bucket R2, thêm cấu hình sau với địa chỉ web thật của Render.

```json
[
  {
    "AllowedOrigins": ["https://ten-app.onrender.com"],
    "AllowedMethods": ["GET", "PUT"],
    "AllowedHeaders": ["Content-Type"]
  }
]
```

Mở `/api/health` để kiểm tra API, sau đó tạo một studio và album thử để kiểm tra tải ảnh lên, mở link khách và tải ảnh gốc. Render Free tạm ngủ khi vắng truy cập, nên lần mở đầu có thể chậm và tác vụ dọn ảnh có thể chạy trễ.

## Bật/tắt hướng dẫn UI

Mặc định `VITE_UI_GUIDES_ENABLED=false`: ẩn tour Studio, tour album khách, hướng dẫn trong màn xem ảnh và popup/nút nhắc tải ảnh. Chức năng xem, chọn, góp ý, tải ảnh và cảnh báo trạng thái lưu trữ vẫn hoạt động.

Để bật lại trên local: `VITE_UI_GUIDES_ENABLED=true npm run dev:web`. Trên Railway, đặt build variable `VITE_UI_GUIDES_ENABLED=true` rồi build/deploy lại (cờ được biên dịch vào frontend, không phải runtime config). Để tắt, đặt lại `false` hoặc bỏ biến.

E2E mặc định kiểm tra UI không có guideline. Kiểm thử lại guideline bật: `VITE_UI_GUIDES_ENABLED=true npm run test:e2e -- tests/guide.spec.ts`.

## Deploy trên VPS

Xem [Chạy Tráp Ảnh trên VPS](docs/deploy-vps.md).

## Deploy toàn bộ app trên Railway Free

1. Đăng nhập Railway bằng GitHub. Tạo project từ repo GitHub của Tráp Ảnh và giữ thư mục gốc của repo. Railway tự dùng `Dockerfile` để build và khởi động web cùng API. Để trống Build Command và Start Command nếu Railway hỏi.
2. Trong cùng project, thêm **PostgreSQL** và một **Bucket** riêng tư. Ví dụ dưới đây dùng tên service `Postgres` và tên hiển thị của bucket `Photos`. Nếu tài khoản mới bị giới hạn tạo bucket, kiểm tra xác minh GitHub trong Railway trước khi tiếp tục.
3. Mở **Variables → RAW Editor** của service app. Thay tên `Postgres` và `Photos` nếu đặt khác. Tạo `JWT_SECRET` bằng `openssl rand -base64 48`. Xem **URL style** ở tab **Credentials** của bucket. Chọn `virtual` cho Virtual-hosted hoặc `path` cho Path-style.

```dotenv
DATABASE_URL=${{Postgres.DATABASE_URL}}
JWT_SECRET=<chuỗi ngẫu nhiên do đại ca tạo>
S3_ENDPOINT=${{Photos.ENDPOINT}}
S3_REGION=${{Photos.REGION}}
S3_BUCKET=${{Photos.BUCKET}}
S3_ACCESS_KEY_ID=${{Photos.ACCESS_KEY_ID}}
S3_SECRET_ACCESS_KEY=${{Photos.SECRET_ACCESS_KEY}}
S3_URL_STYLE=virtual
```

4. Chọn **Healthcheck Path** là `/api/health`. Deploy rồi vào **Settings → Networking → Generate Domain** của app để lấy địa chỉ HTTPS miễn phí.
5. Thêm `S3_CORS_ORIGIN=https://<địa-chỉ-app>.up.railway.app` vào Variables và deploy lại. Nếu chạy cả tên miền riêng và URL Railway, thêm `S3_CORS_ORIGINS=https://trapanh.shop,https://<địa-chỉ-app>.up.railway.app`. Các origin được hợp nhất và dùng để thay chính sách CORS của bucket bằng quyền tải lên và đọc ảnh từ đúng địa chỉ web. Dùng bucket riêng cho Tráp Ảnh. Nếu muốn tạo super admin, cấu hình thêm `SEED_ADMIN_PASSWORD` rồi gỡ biến sau khi đăng nhập được ở `/admin/login`.
6. Đăng ký studio, tạo album, tải lên một ảnh, mở link khách trong cửa sổ ẩn danh, chọn ảnh và tải lại ảnh gốc để kiểm tra.

Gói Free có hạn mức tài nguyên hàng tháng. App có thể tạm ngủ khi không có hoạt động và dừng nếu hết hạn mức.

## Khôi phục mật khẩu và vận hành

Sau khi áp dụng migration, đặt `RESEND_API_KEY`, `AUTH_EMAIL_FROM` và `AUTH_EMAIL_ORIGIN` để bật **Quên mật khẩu?** cho studio. Health check `/api/health` dùng để kiểm tra tiến trình; `/api/health/ready` kiểm tra thêm DB và S3. Xem [hướng dẫn vận hành, giám sát và sao lưu](docs/operations.md).

## Gate trước khi báo xong
```bash
npm run typecheck && npm run lint && npm test && npm run build
```

## E2E (Playwright)
```bash
npm run db:up
npm run test:e2e          # tự build và bật server riêng: API :4200, web :4201
```
- Dùng DB riêng `<tên DB dev>_e2e` (hoặc `E2E_DATABASE_URL`, tên phải kết thúc `_e2e`) và bucket `proofing-e2e`,
  không đụng dữ liệu dev. Chạy song song với `dev:server`/`dev:web` được.
- Lần đầu trên máy mới: `npm exec -w @trap-anh/e2e -- playwright install chromium`.
- Không nằm trong `npm test` vì cần trình duyệt và mất khoảng 1 phút.
- Test fail thì xem `e2e/playwright-report/` (có trace, ảnh chụp lúc lỗi).

### Kiểm tra mobile

Bộ E2E mặc định có khung điện thoại Chromium (390×844, giả lập cảm ứng), thêm các ca kiểm tra ở 320px, chuyển ảnh khi đang so sánh và thử lại upload lỗi. Chạy riêng mobile:

```bash
npm exec -w @trap-anh/e2e -- playwright test --project=mobile
```

Muốn kiểm tra thêm WebKit với cấu hình iPhone 13 (không phải thiết bị iOS thật):

```bash
npm exec -w @trap-anh/e2e -- playwright install webkit
MOBILE_WEBKIT=1 npm exec -w @trap-anh/e2e -- playwright test --project=mobile-webkit
```

Trước khi phát hành, kiểm tra trên iPhone/Safari và Android/Chrome thật: chạm đúp, pinch/zoom, kéo ngang/dọc, xoay máy, nhập góp ý và mở bàn phím, tải ảnh, upload HEIC và thử lại khi chập chờn mạng. Khi mất phản hồi ở bước finalize upload, hàng đợi giữ cùng storage key để thử lại mà không PUT lại ảnh. File chờ chỉ lưu trong phiên trang album; chưa có upload nền bền vững khi đóng/tab bị hệ điều hành dừng.
