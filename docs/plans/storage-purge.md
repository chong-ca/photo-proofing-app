# Plan: job dọn kho ảnh của album hết hạn

- Trạng thái: **đã triển khai trong code**, gồm cảnh báo, trạng thái trên web và dọn file mồ côi. Chưa deploy.
- Ngày viết: 2026-12-08
- Đã chốt: giữ file thêm **30 ngày** sau hạn lưu trữ rồi mới xoá

## 1. Hiện trạng trước khi triển khai

- Album quá `storageExpiresAt` thì khách nhận 410 (`public-access.service.ts`), nhưng file vẫn nằm trên S3 mãi.
- Studio sửa được `storageExpiresAt` bất cứ lúc nào, kể cả đặt về ngày trong quá khứ.
- Studio vẫn upload được vào album đã hết hạn.
- Server chưa có scheduler.

## 2. Quy tắc

1. Chỉ xoá file trong `albums/{id}/` (ảnh gốc, bản sửa, thumbnail). Giữ album, danh sách ảnh, lượt chọn và góp ý trong DB.
2. Album đủ điều kiện dọn khi đạt cả ba mốc.
   - `storageExpiresAt <= now - 30 ngày`
   - `updatedAt <= now - 30 ngày`, để studio gõ nhầm hạn về quá khứ vẫn có 30 ngày sửa lại. Đổi lại, sửa bất kỳ thông tin nào của album cũng lùi việc dọn thêm 30 ngày.
   - Cảnh báo đã xuất hiện trên trang studio ít nhất 7 ngày. Album đủ điều kiện ngay khi deploy cũng có trọn 7 ngày kể từ cảnh báo đầu tiên.
3. `storageExpiresAt = null` thì không bao giờ dọn.
4. Gia hạn trước khi album bị đánh dấu dọn thì album được giữ.
5. Từ lúc bị đánh dấu:
   - Đổi hoặc bỏ `storageExpiresAt`: 409. Sửa tên, mã… vẫn được; form web luôn gửi kèm hạn cũ nên chỉ chặn khi giá trị thật sự đổi.
   - Xin URL upload hoặc finalize ảnh: 409.
   - Link đã gửi cho khách vẫn trả 410. Album nháp vẫn trả 404.

## 3. Thiết kế

### Các cột trong `album`

| Cột | Ý nghĩa |
| --- | --- |
| `files_purge_notice_at` | Lần đầu album vào đợt cảnh báo trong studio |
| `files_purge_started_at` | Đã đánh dấu dọn, không gia hạn được nữa |
| `files_purged_at` | Đã xoá xong toàn bộ file |

Cần hai cột vì S3 có thể lỗi khi mới xoá được một nửa. Nếu chỉ có `files_purged_at`, lúc đó studio vẫn gia hạn được và mở lại một album mất ảnh.

### Mỗi lượt dọn album

1. **Cảnh báo:** ghi `files_purge_notice_at` cho album có thể đủ điều kiện dọn trong 7 ngày tới. Danh sách và chi tiết album hiển thị thời điểm sớm nhất có thể bắt đầu dọn và dẫn đến cài đặt hạn lưu trữ.
2. **Đánh dấu:** một câu `UPDATE` kiểm tra lại điều kiện ở mục 2 và ghi `files_purge_started_at = now`. Cả hai mốc được ghi riêng với `updated_at`.
3. **Xoá:** lấy album đã đánh dấu ít nhất 1 giờ mà chưa có `files_purged_at`, tối đa 50 album mỗi lượt, gọi `deletePrefix` rồi ghi `files_purged_at`. Một album lỗi thì log và làm tiếp album khác. Lượt sau thử lại.

Chờ 1 giờ để URL upload đã cấp (hạn 15 phút) hết hiệu lực và các lượt PUT đang chạy có thêm thời gian hoàn tất.

Album lỗi không được chiếm hết 50 chỗ mỗi lượt: trong một lượt, duyệt tiếp theo `id` tới khi hết album hoặc đủ 50 album xoá thành công.

### Lịch chạy

- `setInterval` mỗi giờ và một lượt khi server khởi động, không thêm thư viện. Lượt trước chưa xong thì bỏ qua lượt mới.
- Bật từ `main.ts`, không bật trong module, để test tích hợp không tự chạy job.
- Không cần khoá giữa nhiều instance: hai máy cùng xoá một prefix cho cùng kết quả.

## 4. File triển khai

| # | File | Việc |
| --- | --- | --- |
| 1 | `server/prisma/schema.prisma` và hai migration | Thêm mốc báo trước, bắt đầu dọn và dọn xong |
| 2 | `server/test/integration/storage-purge.spec.ts` | Kiểm tra job, API và các ca chạy đồng thời |
| 3 | `server/src/storage/storage-purge.service.ts`, `storage.module.ts`, `storage.service.ts` | Job và kiểm tra lỗi theo từng object khi xoá |
| 4 | `server/src/albums/albums.service.ts`, `photo-ingest.service.ts`, `server/src/public/public-access.service.ts` | Chặn đổi hạn, upload và truy cập công khai sau khi đánh dấu |
| 5 | `server/src/admin/admin-studios.service.ts` | Dung lượng không tính album đã có `files_purged_at` |
| 6 | `server/src/main.ts` | Bật lịch chạy |
| 7 | `server/src/storage/storage-orphan.service.ts` | Duyệt và dọn file mồ côi |
| 8 | `packages/shared/src/album.ts`, `web/src/studio/` | Trả và hiển thị cảnh báo, mốc dọn, chỗ giữ ảnh và phần góp ý |

## 5. Test

**Chọn album**
- [x] Quá hạn 29 ngày: không đánh dấu
- [x] Đúng mốc 30 ngày: đánh dấu
- [x] `storageExpiresAt = null`: không đánh dấu
- [x] Hạn cũ hơn 30 ngày nhưng album vừa được sửa: không đánh dấu
- [x] Gia hạn trước khi job chạy: file còn nguyên

**Xoá file**
- [x] Mới đánh dấu dưới 1 giờ: file còn nguyên
- [x] Đủ 1 giờ: hết file, còn album, ảnh, lượt chọn, góp ý; file của album khác còn nguyên
- [x] S3 lỗi ở một album: album đó chưa có `files_purged_at`, album khác vẫn được dọn, lượt sau dọn nốt
- [x] Chạy lại và chạy hai job song song: không lỗi

**Sau khi đánh dấu**
- [x] Đổi hạn hoặc đặt hạn về `null`: 409
- [x] Sửa tên, gửi kèm hạn cũ: thành công
- [x] Xin URL upload và finalize: 409
- [x] Khách mở link: 410
- [x] Dung lượng ở trang admin giảm sau khi dọn xong

Xong khi `npm run typecheck && npm run lint && npm test && npm run build` đều qua.

## 6. Rủi ro khi triển khai

- **Xoá là vĩnh viễn**, trừ khi bucket bật versioning.
- Lượt đầu khi server khởi động sẽ cảnh báo các album sắp đủ điều kiện. File của album đã được báo trước đủ 7 ngày mới có thể được đánh dấu, rồi chờ thêm ít nhất 1 giờ để dọn. Sau khi chạy migration, dùng truy vấn sau để xem các album có thể nhận cảnh báo ở lượt đầu.

  ```sql
  SELECT id, studio_id, code, storage_expires_at
  FROM album
  WHERE files_purge_started_at IS NULL
    AND files_purge_notice_at IS NULL
    AND storage_expires_at <= now() - interval '552 hours'
    AND updated_at <= now() - interval '552 hours';
  ```

- Chạy migration trước khi khởi động API mới. Nếu có nhiều instance, dừng hết instance bản cũ trước khi bắt đầu chạy job, vì bản cũ vẫn cho phép gia hạn sau khi album bị đánh dấu.
- Vùng `albums/` trong bucket phải thuộc riêng DB của môi trường đang chạy. Job mồ côi nhận diện album đã xoá bằng cách đối chiếu UUID trong key với DB này.
- Với bucket bật versioning, các phiên bản cũ có thể tiếp tục chiếm dung lượng trong bucket theo cấu hình lifecycle.
- Một lượt PUT bắt đầu trước khi URL hết hạn có thể hoàn tất muộn hơn 1 giờ. Job mồ côi sẽ dọn file tới muộn khi qua mốc 24 giờ. [Tài liệu S3 về hạn presigned URL](https://docs.aws.amazon.com/AmazonS3/latest/userguide/using-presigned-url.html#PresignedUrl-Expiration)

## 7. Cảnh báo, trạng thái và file mồ côi

- Cảnh báo xuất hiện trong danh sách và chi tiết album của studio. Sau khi gia hạn đủ xa hoặc bỏ hạn, cảnh báo được gỡ.
- Khi bắt đầu dọn, API studio ngừng cấp URL ảnh. Web hiện “Đang dọn ảnh khỏi kho” hoặc “Đã xoá ảnh khỏi kho”, giữ tên file, lượt chọn, góp ý và xuất danh sách.
- Job file mồ côi chạy khi API khởi động và mỗi giờ. Mỗi lượt duyệt tối đa 10 trang dưới `albums/` theo phân trang S3 và tiếp tục từ trang kế ở lượt sau. Chỉ xét file lưu ít nhất 24 giờ theo `LastModified`. [Tài liệu S3 ListObjectsV2](https://docs.aws.amazon.com/AmazonS3/latest/API/API_ListObjectsV2.html)
- Dọn file của album đã xoá, file tới muộn của album đã dọn và ảnh gốc, bản sửa hoặc thumbnail thiếu bản ghi của album còn hoạt động. Job bỏ qua album đang finalize, kiểm tra lại tham chiếu trước khi xoá và thử lại album lỗi ở vòng quét sau.
