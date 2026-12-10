BEGIN;
CREATE UNIQUE INDEX "photo_original_folder_id_file_name_key" ON "photo"("folder_id", "file_name") WHERE ("kind" = 'ORIGINAL');
DROP INDEX "photo_folder_id_file_name_kind_key";
COMMIT;
