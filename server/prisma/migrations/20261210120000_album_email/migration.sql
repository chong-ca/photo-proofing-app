-- CreateEnum
CREATE TYPE "AlbumEmailKind" AS ENUM ('VERIFY', 'SELECTION_DEADLINE', 'STORAGE_DEADLINE', 'REOPENED', 'REPLY');

-- CreateEnum
CREATE TYPE "AlbumEmailStatus" AS ENUM ('PENDING', 'SENT', 'SKIPPED', 'FAILED');

-- AlterTable
ALTER TABLE "comment" ADD COLUMN     "reply_to_id" UUID;

-- CreateTable
CREATE TABLE "album_email_subscription" (
    "id" UUID NOT NULL,
    "album_id" UUID NOT NULL,
    "email" TEXT NOT NULL,
    "chooser_id" UUID,
    "confirmed_at" TIMESTAMPTZ(3),

    CONSTRAINT "album_email_subscription_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "album_email_job" (
    "id" UUID NOT NULL DEFAULT gen_random_uuid(),
    "subscription_id" UUID NOT NULL,
    "kind" "AlbumEmailKind" NOT NULL,
    "status" "AlbumEmailStatus" NOT NULL DEFAULT 'PENDING',
    "dedupe_key" TEXT NOT NULL,
    "album_title" TEXT,
    "reference_at" TIMESTAMPTZ(3),
    "reply_id" UUID,
    "verify_chooser_id" UUID,
    "request_ip_hash" TEXT,
    "verified_at" TIMESTAMPTZ(3),
    "attempts" INTEGER NOT NULL DEFAULT 0,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "next_attempt_at" TIMESTAMPTZ(3) NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,

    CONSTRAINT "album_email_job_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "album_email_subscription_email_idx" ON "album_email_subscription"("email");

-- CreateIndex
CREATE INDEX "album_email_subscription_chooser_id_idx" ON "album_email_subscription"("chooser_id");

-- CreateIndex
CREATE UNIQUE INDEX "album_email_subscription_album_id_email_key" ON "album_email_subscription"("album_id", "email");

-- CreateIndex
CREATE UNIQUE INDEX "album_email_job_dedupe_key_key" ON "album_email_job"("dedupe_key");

-- CreateIndex
CREATE INDEX "album_email_job_status_next_attempt_at_idx" ON "album_email_job"("status", "next_attempt_at");

-- CreateIndex
CREATE INDEX "album_email_job_subscription_id_kind_created_at_idx" ON "album_email_job"("subscription_id", "kind", "created_at");

-- CreateIndex
CREATE INDEX "album_email_job_request_ip_hash_created_at_idx" ON "album_email_job"("request_ip_hash", "created_at");

-- CreateIndex
CREATE INDEX "album_email_job_reply_id_idx" ON "album_email_job"("reply_id");

-- CreateIndex
CREATE INDEX "comment_reply_to_id_idx" ON "comment"("reply_to_id");

-- AddForeignKey
ALTER TABLE "comment" ADD CONSTRAINT "comment_reply_to_id_fkey" FOREIGN KEY ("reply_to_id") REFERENCES "comment"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "album_email_subscription" ADD CONSTRAINT "album_email_subscription_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "album_email_subscription" ADD CONSTRAINT "album_email_subscription_chooser_id_fkey" FOREIGN KEY ("chooser_id") REFERENCES "chooser"("id") ON DELETE SET NULL ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "album_email_job" ADD CONSTRAINT "album_email_job_subscription_id_fkey" FOREIGN KEY ("subscription_id") REFERENCES "album_email_subscription"("id") ON DELETE CASCADE ON UPDATE CASCADE;

-- AddForeignKey
ALTER TABLE "album_email_job" ADD CONSTRAINT "album_email_job_reply_id_fkey" FOREIGN KEY ("reply_id") REFERENCES "comment"("id") ON DELETE CASCADE ON UPDATE CASCADE;
