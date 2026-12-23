ALTER TABLE "app_user" ADD COLUMN "session_version" INTEGER NOT NULL DEFAULT 0,
ADD COLUMN "password_reset_hash" TEXT,
ADD COLUMN "password_reset_expires_at" TIMESTAMPTZ(3);
CREATE UNIQUE INDEX "app_user_password_reset_hash_key" ON "app_user"("password_reset_hash");

CREATE TABLE "request_rate_limit" (
    "key" TEXT NOT NULL,
    "hits" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "request_rate_limit_pkey" PRIMARY KEY ("key")
);
CREATE INDEX "request_rate_limit_expires_at_idx" ON "request_rate_limit"("expires_at");
