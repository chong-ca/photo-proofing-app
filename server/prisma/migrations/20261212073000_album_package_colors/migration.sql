CREATE TYPE "AlbumPackageColor" AS ENUM ('rose', 'peach', 'honey', 'mint', 'sky', 'lavender');

ALTER TABLE "album_template" ADD COLUMN "color" "AlbumPackageColor" NOT NULL DEFAULT 'rose';

ALTER TABLE "album"
    ADD COLUMN "album_template_id" UUID,
    ADD COLUMN "applied_package_quota" INTEGER;

CREATE INDEX "album_album_template_id_idx" ON "album"("album_template_id");

ALTER TABLE "album" ADD CONSTRAINT "album_album_template_id_fkey"
    FOREIGN KEY ("album_template_id") REFERENCES "album_template"("id") ON DELETE SET NULL ON UPDATE CASCADE;
