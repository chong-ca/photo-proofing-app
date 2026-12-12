-- Bổ sung bộ khởi tạo một lần cho studio chưa có tag góp ý.
INSERT INTO "tag_preset" ("id", "studio_id", "label", "sort_order")
SELECT gen_random_uuid(), studio."id", defaults."label", defaults."sort_order"
FROM "studio" AS studio
CROSS JOIN (VALUES
    ('Chỉnh sáng', 0),
    ('Chỉnh màu', 1),
    ('Làm mịn da', 2),
    ('Xoá vật thể thừa', 3),
    ('Cắt lại khung ảnh', 4),
    ('Giữ nguyên', 5)
) AS defaults("label", "sort_order")
WHERE NOT EXISTS (
    SELECT 1 FROM "tag_preset" AS preset WHERE preset."studio_id" = studio."id"
)
ON CONFLICT ("studio_id", "label") DO NOTHING;
