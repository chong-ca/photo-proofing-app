CREATE TYPE "ProofReviewState" AS ENUM ('PENDING', 'APPROVED', 'CHANGES_REQUESTED');

ALTER TABLE "album"
  ADD COLUMN "proof_review_enabled" BOOLEAN NOT NULL DEFAULT false,
  ADD COLUMN "proof_review_started_at" TIMESTAMPTZ(3);

ALTER TABLE "photo"
  ADD COLUMN "proof_review_state" "ProofReviewState",
  ADD COLUMN "proof_review_note" TEXT;
