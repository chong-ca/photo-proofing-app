-- CreateTable
CREATE TABLE "pin_attempt" (
    "album_id" UUID NOT NULL,
    "ip" TEXT NOT NULL,
    "failed_count" INTEGER NOT NULL DEFAULT 0,
    "window_start" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "locked_until" TIMESTAMPTZ(3),

    CONSTRAINT "pin_attempt_pkey" PRIMARY KEY ("album_id","ip")
);

-- AddForeignKey
ALTER TABLE "pin_attempt" ADD CONSTRAINT "pin_attempt_album_id_fkey" FOREIGN KEY ("album_id") REFERENCES "album"("id") ON DELETE CASCADE ON UPDATE CASCADE;
