-- CreateEnum
CREATE TYPE "UserRole" AS ENUM ('OWNER', 'STAFF');

-- CreateEnum
CREATE TYPE "AlbumStatus" AS ENUM ('DRAFT', 'SENT', 'SELECTING', 'SUBMITTED', 'EDITING', 'DELIVERED');

-- CreateEnum
CREATE TYPE "PhotoKind" AS ENUM ('ORIGINAL', 'EDITED');

-- CreateTable
CREATE TABLE "studio" (
    "id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "slug" TEXT NOT NULL,
    "phone" TEXT,
    "logo_key" TEXT,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "studio_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "app_user" (
    "id" UUID NOT NULL,
    "studio_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "password_hash" TEXT NOT NULL,
    "role" "UserRole" NOT NULL DEFAULT 'STAFF',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "app_user_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "album" (
    "id" UUID NOT NULL,
    "studio_id" UUID NOT NULL,
    "code" TEXT NOT NULL,
    "title" TEXT NOT NULL,
    "status" "AlbumStatus" NOT NULL DEFAULT 'DRAFT',
    "quota" INTEGER,
    "selection_deadline" TIMESTAMPTZ(3),
    "storage_expires_at" TIMESTAMPTZ(3),
    "pin_hash" TEXT,
    "allow_download" BOOLEAN NOT NULL DEFAULT true,
    "locked_at" TIMESTAMPTZ(3),
    "submitted_at" TIMESTAMPTZ(3),
    "public_token" TEXT NOT NULL,
    "cover_photo_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "album_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "folder" (
    "id" UUID NOT NULL,
    "album_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "folder_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "photo" (
    "id" UUID NOT NULL,
    "album_id" UUID NOT NULL,
    "folder_id" UUID NOT NULL,
    "file_name" TEXT NOT NULL,
    "storage_key" TEXT NOT NULL,
    "width" INTEGER NOT NULL,
    "height" INTEGER NOT NULL,
    "taken_at" TIMESTAMPTZ(3),
    "size_bytes" BIGINT NOT NULL,
    "kind" "PhotoKind" NOT NULL DEFAULT 'ORIGINAL',
    "paired_photo_id" UUID,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "photo_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "chooser" (
    "id" UUID NOT NULL,
    "album_id" UUID NOT NULL,
    "display_name" TEXT NOT NULL,
    "device_token_hash" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "chooser_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "pick" (
    "chooser_id" UUID NOT NULL,
    "photo_id" UUID NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "pick_pkey" PRIMARY KEY ("chooser_id","photo_id")
);

-- CreateTable
CREATE TABLE "comment" (
    "id" UUID NOT NULL,
    "photo_id" UUID NOT NULL,
    "chooser_id" UUID,
    "user_id" UUID,
    "body" TEXT,
    "tags" TEXT[] DEFAULT ARRAY[]::TEXT[],
    "drawing" JSONB,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "comment_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "tag_preset" (
    "id" UUID NOT NULL,
    "studio_id" UUID NOT NULL,
    "label" TEXT NOT NULL,
    "sort_order" INTEGER NOT NULL DEFAULT 0,

    CONSTRAINT "tag_preset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "studio_slug_key" ON "studio"("slug");

-- CreateIndex
CREATE UNIQUE INDEX "app_user_email_key" ON "app_user"("email");

-- CreateIndex
CREATE INDEX "app_user_studio_id_idx" ON "app_user"("studio_id");

-- CreateIndex
CREATE UNIQUE INDEX "album_public_token_key" ON "album"("public_token");

-- CreateIndex
CREATE UNIQUE INDEX "album_cover_photo_id_key" ON "album"("cover_photo_id");

-- CreateIndex
CREATE INDEX "album_studio_id_status_idx" ON "album"("studio_id", "status");

-- CreateIndex
CREATE UNIQUE INDEX "album_studio_id_code_key" ON "album"("studio_id", "code");

-- CreateIndex
CREATE UNIQUE INDEX "folder_album_id_name_key" ON "folder"("album_id", "name");

-- CreateIndex
CREATE UNIQUE INDEX "photo_storage_key_key" ON "photo"("storage_key");

-- CreateIndex
CREATE UNIQUE INDEX "photo_paired_photo_id_key" ON "photo"("paired_photo_id");

-- CreateIndex
CREATE INDEX "photo_album_id_taken_at_idx" ON "photo"("album_id", "taken_at");

-- CreateIndex
CREATE UNIQUE INDEX "photo_folder_id_file_name_kind_key" ON "photo"("folder_id", "file_name", "kind");

-- CreateIndex
CREATE UNIQUE INDEX "chooser_device_token_hash_key" ON "chooser"("device_token_hash");

-- CreateIndex
CREATE UNIQUE INDEX "chooser_album_id_display_name_key" ON "chooser"("album_id", "display_name");

-- CreateIndex
CREATE INDEX "pick_photo_id_idx" ON "pick"("photo_id");

-- CreateIndex
CREATE INDEX "comment_photo_id_created_at_idx" ON "comment"("photo_id", "created_at");

-- CreateIndex
CREATE UNIQUE INDEX "tag_preset_studio_id_label_key" ON "tag_preset"("studio_id", "label");

-- AddForeignKey
ALTER TABLE "app_user" ADD CONSTRAINT "app_user_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "album" ADD CONSTRAINT "album_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "album" ADD CONSTRAINT "album_cover_photo_id_fkey" FOREIGN KEY ("cover_photo_id") REFERENCES "photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "folder" ADD CONSTRAINT "folder_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo" ADD CONSTRAINT "photo_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo" ADD CONSTRAINT "photo_folder_id_fkey" FOREIGN KEY ("folder_id") REFERENCES "folder"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "photo" ADD CONSTRAINT "photo_paired_photo_id_fkey" FOREIGN KEY ("paired_photo_id") REFERENCES "photo"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "chooser" ADD CONSTRAINT "chooser_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pick" ADD CONSTRAINT "pick_chooser_id_fkey" FOREIGN KEY ("chooser_id") REFERENCES "chooser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "pick" ADD CONSTRAINT "pick_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "photo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment" ADD CONSTRAINT "comment_photo_id_fkey" FOREIGN KEY ("photo_id") REFERENCES "photo"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment" ADD CONSTRAINT "comment_chooser_id_fkey" FOREIGN KEY ("chooser_id") REFERENCES "chooser"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "comment" ADD CONSTRAINT "comment_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "app_user"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "tag_preset" ADD CONSTRAINT "tag_preset_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- Ràng buộc nghiệp vụ Prisma không biểu diễn được, chặn ngay ở DB để không có dữ liệu sai lọt qua API.
ALTER TABLE "comment" ADD CONSTRAINT "comment_exactly_one_author"
  CHECK (num_nonnulls("chooser_id", "user_id") = 1);
ALTER TABLE "comment" ADD CONSTRAINT "comment_has_content"
  CHECK ("body" IS NOT NULL OR "drawing" IS NOT NULL);
ALTER TABLE "album" ADD CONSTRAINT "album_quota_positive"
  CHECK ("quota" IS NULL OR "quota" > 0);
ALTER TABLE "photo" ADD CONSTRAINT "photo_dimensions_positive"
  CHECK ("width" > 0 AND "height" > 0 AND "size_bytes" >= 0);
ALTER TABLE "photo" ADD CONSTRAINT "photo_not_paired_with_itself"
  CHECK ("paired_photo_id" IS NULL OR "paired_photo_id" <> "id");
