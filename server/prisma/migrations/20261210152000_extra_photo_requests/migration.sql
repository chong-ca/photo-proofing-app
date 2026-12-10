ALTER TYPE "StudioNotificationKind" ADD VALUE 'EXTRA_PHOTOS';

CREATE TYPE "ExtraPhotoRequestStatus" AS ENUM ('PENDING', 'QUOTED', 'APPROVED', 'DECLINED', 'CANCELLED');

CREATE TABLE "extra_photo_request" (
  "id" UUID NOT NULL,
  "album_id" UUID NOT NULL,
  "status" "ExtraPhotoRequestStatus" NOT NULL DEFAULT 'PENDING',
  "quantity" INTEGER NOT NULL,
  "base_quota" INTEGER NOT NULL,
  "amount" INTEGER,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "extra_photo_request_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "extra_photo_request_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE,
  CONSTRAINT "extra_photo_request_quantity_check" CHECK ("quantity" > 0 AND "base_quota" > 0 AND "base_quota" + "quantity" <= 10000),
  CONSTRAINT "extra_photo_request_amount_check" CHECK ("amount" BETWEEN 0 AND 1000000000 AND "amount" IS NOT NULL OR
    "amount" IS NULL AND "status" NOT IN ('QUOTED', 'APPROVED'))
);

CREATE INDEX "extra_photo_request_album_id_created_at_idx"
  ON "extra_photo_request"("album_id", "created_at");
CREATE UNIQUE INDEX "extra_photo_request_one_active_idx" ON "extra_photo_request"("album_id")
  WHERE "status" IN ('PENDING', 'QUOTED');
