-- Góp ý chỉ chọn tag (vd "Xoá phông") cũng là góp ý hợp lệ, khớp createCommentRequestSchema.
ALTER TABLE "comment" DROP CONSTRAINT "comment_has_content";
ALTER TABLE "comment" ADD CONSTRAINT "comment_has_content"
  CHECK ("body" IS NOT NULL OR "drawing" IS NOT NULL OR cardinality("tags") > 0);
