ALTER TABLE "album"
    ADD COLUMN "gate_photo_count" INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN "table_photo_count" INTEGER NOT NULL DEFAULT 0,
    ADD CONSTRAINT "album_print_counts_nonnegative" CHECK ("gate_photo_count" >= 0 AND "table_photo_count" >= 0);
