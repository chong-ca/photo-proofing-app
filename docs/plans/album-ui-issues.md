# Tráp Ảnh — danh sách issue UI

Ghi nhận 24/12/2026. Đã triển khai local; giữ nguyên thay đổi local trước đó. Chưa commit/push.

| Issue | Nội dung | Trạng thái |
|---|---|---|
| #1 | Sắp xếp ảnh mới nhất/cũ nhất | Đã sửa local |
| #2 | Hiệu ứng slide khi chuyển ảnh | Đã sửa local |
| #3 | Khách thả tim không cần nhập tên | Đã sửa local |
| #4 | Bỏ bo góc ảnh Studio và Guest | Đã sửa local |

## #1 — Sắp xếp thời gian

- Studio và Guest dùng chung logic sort theo `takenAt ?? createdAt`; ảnh thiếu EXIF sử dụng thời điểm lưu ảnh vào hệ thống.
- Nếu thời điểm bằng nhau, dùng tên file để sắp xếp ổn định.
- DB đã có `photo.createdAt`; cần bổ sung vào API/schema ảnh, không cần migration hay upload lại ảnh cũ.
- Kiểm thử cả hai chiều, ảnh có/không có EXIF, ảnh cùng thời điểm và thứ tự chuyển ảnh trong viewer.

## #2 — Slide khi chuyển ảnh

- Chuyển ảnh trước/sau bằng hiệu ứng trượt ngang mượt, đúng chiều điều hướng, tương tự thao tác lướt album trên mạng xã hội.
- Áp dụng cho Studio và Guest, vuốt trên mobile, nút điều hướng/phím trên desktop.
- Không làm hỏng zoom/pan, chọn ảnh, góp ý, vẽ khoanh vùng, so sánh bản sửa hay deep link; hỗ trợ reduced motion.
- Tránh nháy trắng/đen khi ảnh tiếp theo chưa tải; kiểm thử ảnh khác kích thước và thao tác nhanh.

## #3 — Thả tim không bắt buộc nhập tên

- Lần chọn đầu tự tạo phiên khách bằng cookie, không mở hộp thoại nhập tên. Nhiều lượt chọn đầu đồng thời chia sẻ một yêu cầu tạo phiên.
- Giữ định danh riêng của từng khách qua reload, lưu tên tự động và hỗ trợ đổi tên nếu muốn. Studio vẫn lọc/xuất được lựa chọn theo người.
- Badge ảnh thể hiện số lượt chọn thay vì tên; các thao tác góp ý/in ảnh trước khi có phiên vẫn có thể yêu cầu tên.

## #4 — Ảnh vuông góc

- Bỏ border-radius trên ảnh trong grid và màn xem ảnh ở Studio lẫn link album khách.
- Đồng bộ ảnh gốc/bản chỉnh sửa, overlay và thumbnail liên quan; giữ tỷ lệ ảnh.
- Không bỏ bo góc nút, hộp thoại hoặc các thành phần UI không phải ảnh.

## Phạm vi

Làm local, kiểm thử trước khi commit/push. Không thay đổi dữ liệu production.

E2E đã bổ sung các ca cho 4 issue. Lần chạy toàn bộ bị chặn lúc khởi động server: Prisma P1001 — không kết nối được PostgreSQL localhost:5436. Chưa xác nhận E2E pass.

Kiểm tra local: Web 375/375, Shared 72/72, Server unit 53/53; tổng 500 test pass. Build, lint và typecheck pass. Integration/E2E thật còn chờ PostgreSQL và S3 local (Docker socket hiện bị từ chối quyền truy cập).
