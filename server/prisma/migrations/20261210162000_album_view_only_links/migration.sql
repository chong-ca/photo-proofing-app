ALTER TABLE "album" ADD COLUMN "view_only_token" TEXT NOT NULL DEFAULT (gen_random_uuid())::text;

CREATE UNIQUE INDEX "album_view_only_token_key" ON "album"("view_only_token");
