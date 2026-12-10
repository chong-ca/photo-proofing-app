-- CreateEnum
CREATE TYPE "StudioNotificationKind" AS ENUM ('SUBMITTED', 'COMMENT');

-- CreateTable
CREATE TABLE "studio_notification" (
    "id" UUID NOT NULL,
    "album_id" UUID NOT NULL,
    "kind" "StudioNotificationKind" NOT NULL,
    "group_key" UUID,
    "revision" INTEGER NOT NULL DEFAULT 1,
    "occurred_at" TIMESTAMPTZ(3) NOT NULL,
    "picked_count" INTEGER,
    "photo_id" UUID,

    CONSTRAINT "studio_notification_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "studio_notification_read" (
    "user_id" UUID NOT NULL,
    "notification_key" TEXT NOT NULL,
    "album_id" UUID NOT NULL,
    "revision" INTEGER NOT NULL,

    CONSTRAINT "studio_notification_read_pkey" PRIMARY KEY ("user_id","notification_key")
);

-- CreateIndex
CREATE UNIQUE INDEX "studio_notification_group_key_key" ON "studio_notification"("group_key");

-- CreateIndex
CREATE INDEX "studio_notification_album_id_idx" ON "studio_notification"("album_id");

-- CreateIndex
CREATE INDEX "studio_notification_photo_id_idx" ON "studio_notification"("photo_id");

-- CreateIndex
CREATE INDEX "studio_notification_read_album_id_idx" ON "studio_notification_read"("album_id");

-- AddForeignKey
ALTER TABLE "studio_notification" ADD CONSTRAINT "studio_notification_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_notification" ADD CONSTRAINT "studio_notification_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_notification_read" ADD CONSTRAINT "studio_notification_read_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "studio_notification_read" ADD CONSTRAINT "studio_notification_read_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE;
