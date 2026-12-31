# Vận hành Tráp Ảnh (P1)

## Triển khai và kiểm tra

- Chạy `npm run typecheck && npm run lint && npm test && npm run build`, sau đó `npm run test:e2e` trên máy có Chromium.
- Áp dụng migration bằng `npm run db:deploy` trước khi chạy code mới (lệnh start:render đã làm việc này). Migration P1 chỉ thêm cột/bảng/index, không chủ động xóa dữ liệu.
- Chỉ phục vụ production qua HTTPS. Đặt `TRUST_PROXY_HOPS` theo đúng số proxy tin cậy trước API; proxy biên phải ghi lại X-Forwarded-For và không được có đường truy cập trực tiếp bỏ qua proxy. Không bật tùy tiện vì IP là một phần của khóa chống spam.
- Cookie phiên studio cũ vẫn hợp lệ sau migration cho đến khi hết hạn hoặc tài khoản đặt lại mật khẩu. Khi đổi mật khẩu, tất cả phiên cũ của tài khoản đó bị thu hồi.

## Worker riêng cho job nền

Mặc định tiến trình web chạy luôn các job nền: nhập ảnh từ Drive, gửi email album và dọn kho ảnh. Để job không chiếm tài nguyên của web, chạy thêm một tiến trình từ cùng bản build với cùng biến môi trường:

1. Chạy worker bằng `npm run start:worker`. Worker không mở cổng HTTP và không chạy migration, nên khởi động sau khi web đã migrate xong.
2. Đặt `BACKGROUND_JOBS_IN_WEB=false` ở tiến trình web rồi khởi động lại.

Đặt `false` mà không có worker thì Drive, email và dọn kho đều dừng. Ảnh studio upload từ máy vẫn do web xử lý để trả kết quả ngay; phần giải mã HEIC chạy trong thread riêng nên không chặn các request khác.

## Ảnh lưu trên kho

Kho chỉ giữ bản cạnh dài tối đa 3000px. Trình duyệt thu nhỏ JPEG trước khi gửi; server thu nhỏ những file còn lớn, đổi HEIC sang JPEG rồi xoá file nhận được. Ảnh tải lên trước thay đổi này giữ nguyên. Studio phải tự giữ file gốc.

## Link xem thử studio

Đặt `DEMO_LOGIN_EMAIL` (tài khoản studio demo đã có) và `DEMO_LOGIN_TOKEN` (tạo bằng `openssl rand -base64 32 | tr '+/' '-_' | tr -d '='`), rồi gửi link `https://<domain>/studio/demo#token=<DEMO_LOGIN_TOKEN>`. Phải đặt cả hai biến; bỏ cả hai thì tính năng tắt.

Ai có link đều xem được toàn bộ dữ liệu của studio đó, gồm PIN album và góp ý của khách, nên chỉ dùng tài khoản chứa dữ liệu mẫu. Phiên kéo dài 24 giờ và chỉ đọc. Link album dành cho khách vẫn thao tác được như khách thật. Đổi token để thu hồi link và mọi phiên xem thử đang mở.

## Google và link chia sẻ

`npm run build` dựng sẵn nội dung trang `/` và `/en` vào HTML. Album, studio và admin luôn trả `X-Robots-Tag: noindex, nofollow`; đường dẫn không tồn tại trả mã 404. Thêm nhánh cấp đầu mới trong `web/src/routes.tsx` thì thêm vào `APP_PATH` trong `server/src/serve-web.ts`.

Địa chỉ chính thức là `https://trapanh.shop`. Đổi domain thì sửa `SITE_URL` trong `web/src/ui/product-brand.ts`, `web/public/robots.txt` và `web/public/sitemap.xml`. Sau khi deploy, gửi `https://trapanh.shop/sitemap.xml` trong Google Search Console.

## Khôi phục mật khẩu

Cấu hình `RESEND_API_KEY`, `AUTH_EMAIL_FROM` (địa chỉ thuộc domain gửi đã xác minh), `AUTH_EMAIL_ORIGIN` (origin HTTPS thật của web). Có thể dùng chung API key với email album, nhưng cấu hình hai chức năng độc lập. Không đặt secret trong Git. Nếu chưa có cấu hình, API khôi phục trả 503.

Kiểm tra bằng tài khoản studio thử: yêu cầu link, nhận thư thật, mở link, đổi mật khẩu, kiểm tra đăng nhập mới và phiên cũ bị thu hồi. Token ngẫu nhiên chỉ lưu hash, hết hạn 30 phút, link mới thay link cũ, mỗi link dùng một lần. Link chứa token trong fragment; không bật tính năng tracking viết lại link hoặc ghi nội dung request có mật khẩu/token.

Mỗi email tối đa 3 lượt gửi/giờ, mỗi IP tối đa 15 yêu cầu/giờ; phản hồi giống nhau đối với email tồn tại và không tồn tại. API trả 202 trước khi nhà cung cấp xác nhận gửi, nên 202 không bảo đảm đã nhận thư. Hiện chưa có hàng đợi email bền vững: nếu tiến trình dừng hoặc gửi lỗi, đợi một lúc rồi yêu cầu link mới. Theo dõi cảnh báo gửi lỗi trong log và dashboard nhà cung cấp. 

## Giám sát

| Probe | Mục đích |
| --- | --- |
| GET /api/health | Liveness: tiến trình API trả lời |
| GET /api/health/ready | Readiness: DB truy vấn được và S3 HeadBucket thành công; trả 503 nếu một trong hai lỗi |

Readiness không kiểm tra việc ghi/xóa ảnh hay giao email. Xác nhận credential có quyền HeadBucket; nếu provider không hỗ trợ, cần điều chỉnh probe phù hợp. Không dùng probe ghi ảnh thường xuyên vào bucket thật.

Gợi ý monitor bên ngoài: liveness và readiness mỗi phút, cảnh báo sau 3 lần lỗi liên tiếp; theo dõi tỷ lệ 5xx, độ trễ, 429, lỗi email, tuổi bản sao lưu cuối và dung lượng DB/bucket. Giữ log không có token, mật khẩu, URL ký sẵn hay dữ liệu khách. Dùng liveness cho restart tự động để tránh vòng lặp restart khi DB/S3 tạm lỗi.

Rate limit được giữ trong PostgreSQL, dùng chung giữa các instance cùng JWT_SECRET; trả 429 và Retry-After ở API nhạy cảm. Ngưỡng mặc định có trong decorator từng controller. Đây là lớp giảm brute force/spam, không thay thế WAF/CDN và hạn mức ở hạ tầng.

## Sao lưu và khôi phục

Chạy trên VPS bằng `deploy/compose.yml` thì backup mỗi giờ, khôi phục và diễn tập đã có sẵn: xem [Chạy Tráp Ảnh trên VPS](deploy-vps.md). Phần dưới áp dụng cho hạ tầng khác.

Dữ liệu gồm PostgreSQL (album, danh sách chọn, nhận xét, tài khoản, metadata) và object storage S3 (ảnh gốc, preview, ảnh sửa). Chỉ backup DB không đủ để khôi phục album.

### Lịch đề xuất

- PostgreSQL: snapshot/PITR của nhà cung cấp nếu có, kiểm tra cấu hình retention; thêm logical dump hàng ngày vào kho riêng tư mã hóa. Dùng bản sao lưu độc lập với môi trường chính, lưu 14 bản hàng ngày và 8 bản hàng tuần nếu dung lượng cho phép.
- S3: bật versioning/backup nếu provider hỗ trợ; nếu không, đồng bộ theo lịch sang bucket backup riêng với quyền giới hạn. Không dùng đồng bộ kèm xóa đối tượng đích. Bảo vệ bản backup khỏi credential/API có quyền xóa ảnh production.
- Lưu cấu hình môi trường/secret trong vault hoặc secret manager riêng, không đưa vào log, bản dump hay repository.
- Cài lịch và alert trên hạ tầng thật, kiểm tra bản sao lưu đã hoàn tất. Với snapshot hàng ngày đơn thuần, dữ liệu có thể mất tới 24 giờ hoặc hơn nếu lịch lỗi; xác định RPO/RTO trước khi có khách trả tiền.

### Tạo dump PostgreSQL thủ công

Dùng `pg_dump` tương thích phiên bản PostgreSQL đích. Ưu tiên kết nối trực tiếp, lấy thông tin kết nối từ secret manager. Dùng file xác thực PostgreSQL quyền 0600 hoặc biến môi trường bảo mật của job (không viết mật khẩu trong command/history). Đặt PGHOST, PGPORT, PGDATABASE, PGUSER, PGSSLMODE phù hợp môi trường, rồi chọn thư mục backup đã mã hóa và không nằm trong repo.

```sh
bash scripts/backup-db.sh /duong-dan-kho-backup-ma-hoa
```

Script chỉ công bố file hoàn chỉnh khi dump và kiểm tra archive thành công; tự xóa file tạm nếu lỗi. Script không đọc .env và từ chối lưu file trong repo. Đặt lịch gọi script từ một job có credential và kho lưu trữ riêng. `pg_restore --list` chỉ kiểm tra danh mục archive, không thay thế restore thử. Với bucket dùng công cụ snapshot/copy của provider; kiểm tra số lượng và khả năng đọc object mẫu. Không lưu dữ liệu thật trên máy không mã hóa.

### Trước khi khôi phục DB hoặc đổi bucket

Job dọn kho xoá file quá 24 giờ mà DB không biết tới. DB khôi phục từ bản cũ sẽ thiếu các ảnh mới, nên phải đặt `STORAGE_CLEANUP_ENABLED=false` **trước khi** khởi động app với DB đó. Chỉ bật lại khi đã đối chiếu DB với kho ảnh.

`STORAGE_ORPHAN_MAX_DELETE` (mặc định 500 file mỗi lượt) là lớp chặn thứ hai: vượt ngưỡng thì job không xoá gì và ghi log lỗi. Lớp này không phát hiện được trường hợp chỉ thiếu ít ảnh, nên không thay thế việc tắt job.

### Diễn tập phục hồi

1. Dừng ghi dữ liệu và tác vụ nền, gồm dọn ảnh hết hạn, trong môi trường cần tạo bản sao nhất quán. Chụp DB và S3 tại cùng mốc; ghi lại thời điểm, phiên bản app và danh mục object backup. Nếu backup không đồng thời, kiểm tra và xử lý lệch metadata/object.
2. Tạo DB **trống** và bucket **riêng** cho restore thử (không dùng credential có quyền ghi production). Khôi phục dump bằng `pg_restore --exit-on-error --no-owner --no-acl --dbname="$RESTORE_DATABASE"`, thiết lập biến kết nối/credential của DB thử trước, khôi phục object bằng công cụ provider.
3. Dùng code tương ứng với schema backup, áp dụng migration mới nếu cần. Giữ API ngắt mạng khách và tác vụ nền cho đến khi xác nhận DB/bucket khớp. Không dùng dữ liệu restore để gửi email khách thật.
4. Kiểm tra đăng nhập, album, ảnh gốc/preview, lựa chọn, nhận xét, ảnh sửa và tải ảnh. Rotate JWT_SECRET ở môi trường restore, tránh dùng lại phiên cũ; xóa token reset đang chờ và dữ liệu rate limit nếu cần trước khi mở môi trường.
5. Ghi thời gian restore, số liệu kiểm tra và lỗi. Diễn tập ít nhất hàng tháng. Chỉ chuyển production sau khi có kế hoạch rollback và người chịu trách nhiệm phê duyệt.

Repo cung cấp probe, script dump DB và quy trình; chưa tự tạo monitor, lịch sao lưu hoặc bucket backup trên tài khoản cloud. Những việc này cần xác nhận nhà cung cấp, chi phí, retention và nơi lưu bản sao trước khi bật.
