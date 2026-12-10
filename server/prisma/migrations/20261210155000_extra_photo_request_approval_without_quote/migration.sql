ALTER TABLE "extra_photo_request"
  DROP CONSTRAINT "extra_photo_request_amount_check",
  ADD CONSTRAINT "extra_photo_request_amount_check" CHECK (
    ("amount" IS NULL AND "status" <> 'QUOTED') OR
    ("amount" IS NOT NULL AND "amount" BETWEEN 0 AND 1000000000)
  );
