ALTER TABLE "album_template" ALTER COLUMN "color" DROP DEFAULT;
ALTER TABLE "album_template" ALTER COLUMN "color" TYPE VARCHAR(7) USING '#fce7f3'::varchar(7);
DROP TYPE "AlbumPackageColor";

-- Xáo thứ tự để mỗi gói nhận một màu khác nhau trong cùng studio.
WITH palette AS (
    SELECT ARRAY['#fbcfe8', '#fed7aa', '#fef08a', '#bbf7d0', '#bae6fd', '#ddd6fe',
                 '#fecaca', '#ccfbf1', '#d9f99d', '#c7d2fe', '#f5d0fe', '#fef3c7'] AS colors
), ranked AS (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "studio_id" ORDER BY random())::int AS position
    FROM "album_template"
), assigned AS (
    SELECT "id", colors[position] AS swatch, ((position - cardinality(colors) - 1) * 1531) % 262144 AS slot
    FROM ranked CROSS JOIN palette
)
UPDATE "album_template" AS template
SET "color" = COALESCE(assigned.swatch, '#' ||
    lpad(to_hex(176 + assigned.slot / 4096), 2, '0') ||
    lpad(to_hex(176 + (assigned.slot / 64) % 64), 2, '0') ||
    lpad(to_hex(176 + assigned.slot % 64), 2, '0'))
FROM assigned
WHERE template."id" = assigned."id";

ALTER TABLE "album_template" ADD CONSTRAINT "album_template_color_hex_check" CHECK ("color" ~ '^#[0-9a-f]{6}$');
CREATE UNIQUE INDEX "album_template_studio_id_color_key" ON "album_template"("studio_id", "color");
