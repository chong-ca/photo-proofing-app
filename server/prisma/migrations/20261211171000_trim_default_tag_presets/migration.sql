-- Chỉ sửa danh sách còn nguyên bộ mặc định trước đây.
WITH "old_defaults" AS (
    SELECT "studio_id"
    FROM "tag_preset"
    GROUP BY "studio_id"
    HAVING array_agg("label" ORDER BY "sort_order", "id") = ARRAY[
        'Chỉnh sáng',
        'Chỉnh màu',
        'Làm mịn da',
        'Xoá vật thể thừa',
        'Cắt lại khung ảnh',
        'Giữ nguyên'
    ]
    AND array_agg("sort_order" ORDER BY "sort_order", "id") = ARRAY[0, 1, 2, 3, 4, 5]
)
DELETE FROM "tag_preset" AS preset
USING "old_defaults" AS defaults
WHERE preset."studio_id" = defaults."studio_id" AND preset."label" = 'Giữ nguyên';
