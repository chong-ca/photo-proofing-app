ALTER TABLE "album"
  ADD COLUMN "files_purge_started_at" TIMESTAMPTZ(3),
  ADD COLUMN "files_purged_at" TIMESTAMPTZ(3);
