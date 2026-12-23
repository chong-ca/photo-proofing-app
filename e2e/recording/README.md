# Quay video hướng dẫn Studio — Full HD

Từ thư mục root của project:

```sh
npm run build:shared && npm exec -w @trap-anh/e2e -- playwright test --config=playwright.record.config.ts
```

Script chạy trên môi trường E2E, tạo album demo riêng, upload 60 ảnh, thao tác chọn 50 ảnh, đánh dấu ảnh cổng/để bàn, góp ý, chốt, review và xuất danh sách thật. Cuối buổi quay, album demo được xóa. Video gốc 1920 × 1080 được lưu ở `work/tutorial/fullhd/`; khi test thành công, script tự xuất MP4 H.264/AAC với nhạc piano Lễ Đường và intro/outro.

Tài nguyên cần có (nằm ngoài Git):
- `work/tutorial/fullhd/photos/MINH-LAN-001.jpg` đến `MINH-LAN-060.jpg` — 7 ảnh gốc landing và 53 ảnh minh họa sinh mới, cùng phong cách cưới hư cấu.
- `work/tutorial/fullhd/Intro-FullHD.png` và `Outro-FullHD.png`.
- `work/V5/Piano/Le-Duong-Piano-35s.m4a` (bản duyệt); xác minh quyền sử dụng nhạc trước khi công bố quảng cáo.
- FFmpeg có libx264 và AAC (có thể đặt biến `TUTORIAL_FFMPEG` nếu cần).

Nếu đã quay xong WebM nhưng lỗi ở bước xuất MP4, không cần quay lại:

```sh
node e2e/recording/export-fullhd.mjs 'work/tutorial/fullhd/<tên-file-WebM-thành-công>.webm'
```

Không dùng file `Chua-hoan-tat-*.webm`. Bản 900p cũ cũng không được dùng để xuất Full HD.
