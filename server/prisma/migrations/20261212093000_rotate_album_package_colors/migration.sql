DROP INDEX "album_template_studio_id_color_key";

WITH palette AS (
    SELECT ARRAY['#fce6ef', '#dceffc', '#fff2c8', '#eee5fb', '#daf3e7',
                 '#ffe8d4', '#d7f2f1', '#ebf3d2', '#fbe2dc', '#e4e8ff'] AS colors
), ranked AS (
    SELECT "id", ROW_NUMBER() OVER (PARTITION BY "studio_id" ORDER BY "id")::int AS position
    FROM "album_template"
)
UPDATE "album_template" AS template
SET "color" = palette.colors[1 + (ranked.position - 1) % cardinality(palette.colors)]
FROM ranked CROSS JOIN palette
WHERE template."id" = ranked."id";
