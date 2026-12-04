# Photo Proofing App

Gửi ảnh cho khách chọn online: chọn theo quota, chốt, góp ý, giao ảnh, lưu trữ.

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
- Lần đầu trên máy mới: `npm exec -w @proofing/e2e -- playwright install chromium`.
- Không nằm trong `npm test` vì cần trình duyệt và mất khoảng 1 phút.
- Test fail thì xem `e2e/playwright-report/` (có trace, ảnh chụp lúc lỗi).
