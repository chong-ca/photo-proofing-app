CREATE TYPE "BankTransferStatus" AS ENUM ('PENDING', 'APPROVED', 'REJECTED');

CREATE TABLE "bank_transfer_settings" (
    "id" INTEGER NOT NULL DEFAULT 1,
    "bank_name" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "account_holder" TEXT NOT NULL,
    CONSTRAINT "bank_transfer_settings_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bank_transfer_settings_singleton" CHECK ("id" = 1)
);

CREATE TABLE "bank_transfer_order" (
    "id" UUID NOT NULL,
    "studio_id" UUID NOT NULL,
    "plan_id" UUID NOT NULL,
    "plan_name" TEXT NOT NULL,
    "amount_vnd" INTEGER NOT NULL,
    "reference" TEXT NOT NULL,
    "bank_name" TEXT NOT NULL,
    "account_number" TEXT NOT NULL,
    "account_holder" TEXT NOT NULL,
    "status" "BankTransferStatus" NOT NULL DEFAULT 'PENDING',
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "reviewed_at" TIMESTAMPTZ(3),
    "reviewer_email" TEXT,
    "rejection_reason" TEXT,
    "activated_until" TIMESTAMPTZ(3),
    CONSTRAINT "bank_transfer_order_pkey" PRIMARY KEY ("id"),
    CONSTRAINT "bank_transfer_order_positive_amount" CHECK ("amount_vnd" > 0),
    CONSTRAINT "bank_transfer_order_studio_id_fkey" FOREIGN KEY ("studio_id") REFERENCES "studio"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "bank_transfer_order_plan_id_fkey" FOREIGN KEY ("plan_id") REFERENCES "plan"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "bank_transfer_order_reference_key" ON "bank_transfer_order"("reference");
CREATE UNIQUE INDEX "bank_transfer_order_pending_studio_key" ON "bank_transfer_order"("studio_id") WHERE "status" = 'PENDING';
CREATE INDEX "bank_transfer_order_studio_id_created_at_idx" ON "bank_transfer_order"("studio_id", "created_at");
CREATE INDEX "bank_transfer_order_plan_id_idx" ON "bank_transfer_order"("plan_id");
CREATE INDEX "bank_transfer_order_status_created_at_idx" ON "bank_transfer_order"("status", "created_at");
