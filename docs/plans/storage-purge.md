# Plan: job dọn kho ảnh của album hết hạn

- Trạng thái: **chờ Alex duyệt**, chưa sửa code
- Ngày viết: 2026-12-08
- Đã chốt: giữ file thêm **30 ngày** sau hạn lưu trữ rồi mới xoá

## 1. Hiện trạng

- Album quá `storageExpiresAt` thì khách nhận 410 (`public-access.service.ts`), nhưng file vẫn nằm trên S3 mãi.
- Studio sửa được `storageExpiresAt` bất cứ lúc nào, kể cả đặt về ngày trong quá khứ.
- Studio vẫn upload được vào album đã hết hạn.
- Server chưa có scheduler.

## 2. Quy tắc

1. Chỉ xoá file trong `albums/{id}/` (ảnh gốc, bản sửa, thumbnail). Giữ album, danh sách ảnh, lượt chọn và góp ý trong DB.
2. Album bị dọn khi đủ cả hai điều kiện:
   - `storageExpiresAt <= now - 30 ngày`
   - `updatedAt <= now - 30 ngày`, để studio gõ nhầm hạn về quá khứ vẫn có 30 ngày sửa lại. Đổi lại, sửa bất kỳ thông tin nào của album cũng lùi việc dọn thêm 30 ngày.
3. `storageExpiresAt = null` thì không bao giờ dọn.
4. Gia hạn trước khi album bị đánh dấu dọn thì album được giữ.
5. Từ lúc bị đánh dấu:
   - Đổi hoặc bỏ `storageExpiresAt`: 409. Sửa tên, mã… vẫn được; form web luôn gửi kèm hạn cũ nên chỉ chặn khi giá trị thật sự đổi.
   - Xin URL upload hoặc finalize ảnh: 409.
   - Khách vẫn nhận 410.

## 3. Thiết kế

### Hai cột mới trong `album`, đều nullable

| Cột | Ý nghĩa |
| --- | --- |
| `files_purge_started_at` | Đã đánh dấu dọn, không gia hạn được nữa |
| `files_purged_at` | Đã xoá xong toàn bộ file |

Cần hai cột vì S3 có thể lỗi khi mới xoá được một nửa. Nếu chỉ có `files_purged_at`, lúc đó studio vẫn gia hạn được và mở lại một album mất ảnh.

### Mỗi lượt chạy có hai bước

1. **Đánh dấu:** một câu `UPDATE` có điều kiện (mục 2) ghi `files_purge_started_at = now`. Điều kiện và lệnh ghi nằm chung một câu nên không lọt trường hợp studio gia hạn đúng lúc đó.
2. **Xoá:** lấy album đã đánh dấu ít nhất 1 giờ mà chưa có `files_purged_at`, tối đa 50 album mỗi lượt, gọi `deletePrefix` rồi ghi `files_purged_at`. Một album lỗi thì log và làm tiếp album khác; lượt sau thử lại.

Chờ 1 giờ vì URL upload đã cấp còn sống 15 phút: xoá ngay thì file tới sau sẽ nằm lại mãi.

Album lỗi không được chiếm hết 50 chỗ mỗi lượt: trong một lượt, duyệt tiếp theo `id` tới khi hết album hoặc đủ 50 album xoá thành công.

### Lịch chạy

- `setInterval` mỗi giờ và một lượt khi server khởi động, không thêm thư viện. Lượt trước chưa xong thì bỏ qua lượt mới.
- Bật từ `main.ts`, không bật trong module, để test tích hợp không tự chạy job.
- Không cần khoá giữa nhiều instance: hai máy cùng xoá một prefix cho cùng kết quả.

## 4. File sẽ sửa, theo thứ tự

| # | File | Việc |
| --- | --- | --- |
| 1 | `server/prisma/schema.prisma` (*) và migration mới | Thêm hai cột, đặt sau `20261205100000_plans_platform_admin` |
| 2 | `server/test/integration/storage-purge.spec.ts` (mới) | Viết test, xác nhận đỏ |
| 3 | `server/src/storage/storage-purge.service.ts` (mới), `storage.module.ts` | Job |
| 4 | `server/src/albums/albums.service.ts` (*) | Chặn gia hạn và upload sau khi đánh dấu |
| 5 | `server/src/admin/admin-studios.service.ts` (*) | Dung lượng không tính album đã có `files_purged_at` |
| 6 | `server/src/main.ts` | Bật lịch chạy |

(*) Đang có thay đổi chưa commit của phiên "Shotpik landing và super admin". Nên commit phần đó trước khi bắt đầu.

## 5. Test

**Chọn album**
- [ ] Quá hạn 29 ngày: không đánh dấu
- [ ] Đúng mốc 30 ngày: đánh dấu
- [ ] `storageExpiresAt = null`: không đánh dấu
- [ ] Hạn cũ hơn 30 ngày nhưng album vừa được sửa: không đánh dấu
- [ ] Gia hạn trước khi job chạy: file còn nguyên

**Xoá file**
- [ ] Mới đánh dấu dưới 1 giờ: file còn nguyên
- [ ] Đủ 1 giờ: hết file, còn album, ảnh, lượt chọn, góp ý; file của album khác còn nguyên
- [ ] S3 lỗi ở một album: album đó chưa có `files_purged_at`, album khác vẫn được dọn, lượt sau dọn nốt
- [ ] Chạy lại và chạy hai job song song: không lỗi

**Sau khi đánh dấu**
- [ ] Đổi hạn hoặc đặt hạn về `null`: 409
- [ ] Sửa tên, gửi kèm hạn cũ: thành công
- [ ] Xin URL upload và finalize: 409
- [ ] Khách mở link: 410
- [ ] Dung lượng ở trang admin giảm sau khi dọn xong

Xong khi `npm run typecheck && npm run lint && npm test && npm run build` đều qua.

## 6. Rủi ro khi triển khai

- **Xoá là vĩnh viễn**, trừ khi bucket bật versioning.
- Album đã quá hạn lâu sẽ bị dọn ngay sau deploy. Xem trước danh sách:

  ```sql
  SELECT id, studio_id, code, storage_expires_at
  FROM album
  WHERE storage_expires_at <= now() - interval '30 days'
    AND updated_at <= now() - interval '30 days';
  ```

- Trang studio của album đã dọn sẽ hiện ô ảnh vỡ, vì dữ liệu ảnh còn mà file không còn.

## 7. Để lần sau

- Báo trước cho studio khi album sắp bị dọn.
- Hiện trạng thái "Đã xoá ảnh khỏi kho" trên web thay cho ô ảnh vỡ.
- Dọn file mồ côi: album đã xoá nhưng S3 lỗi lúc xoá file, và upload không finalize.
