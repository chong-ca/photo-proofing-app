CREATE TYPE "DriveImportStatus" AS ENUM ('PREVIEW', 'RUNNING', 'DONE');

CREATE TYPE "DriveImportItemStatus" AS ENUM ('PENDING', 'IMPORTED', 'SKIPPED', 'FAILED');

CREATE TABLE "drive_import" (
    "id" UUID NOT NULL,
    "album_id" UUID NOT NULL,
    "folder_id" UUID NOT NULL,
    "source_name" TEXT NOT NULL,
    "status" "DriveImportStatus" NOT NULL DEFAULT 'PREVIEW',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "finished_at" TIMESTAMPTZ(3),

    CONSTRAINT "drive_import_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "drive_import_item" (
    "id" UUID NOT NULL,
    "job_id" UUID NOT NULL,
    "position" INTEGER NOT NULL,
    "file_name" TEXT NOT NULL,
    "drive_id" TEXT NOT NULL,
    "resource_keys" TEXT,
    "mime_type" TEXT NOT NULL,
    "status" "DriveImportItemStatus" NOT NULL DEFAULT 'PENDING',
    "message" TEXT,
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "available_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "drive_import_item_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "drive_import_album_id_created_at_idx" ON "drive_import"("album_id", "created_at");

CREATE INDEX "drive_import_status_created_at_idx" ON "drive_import"("status", "created_at");

CREATE INDEX "drive_import_item_status_available_at_idx" ON "drive_import_item"("status", "available_at");

CREATE UNIQUE INDEX "drive_import_item_job_id_position_key" ON "drive_import_item"("job_id", "position");

ALTER TABLE "drive_import" ADD CONSTRAINT "drive_import_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "drive_import" ADD CONSTRAINT "drive_import_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "folder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

ALTER TABLE "drive_import_item" ADD CONSTRAINT "drive_import_item_job_id_fkey" FOREIGN KEY ("job_id") REFERENCES "drive_import"("id") ON DELETE CASCADE ON UPDATE CASCADE;

CREATE UNIQUE INDEX "drive_import_one_active_per_album"
ON "drive_import" ("album_id") WHERE "status" IN ('PREVIEW', 'RUNNING');
