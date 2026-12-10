ALTER TABLE "album" ADD COLUMN "welcome_message" TEXT;

CREATE TABLE "album_template" (
    "id" UUID NOT NULL,
    "studio_id" UUID NOT NULL,
    "name" TEXT NOT NULL,
    "quota" INTEGER,
    "selection_days" INTEGER,
    "welcome_message" TEXT,
    "folder_names" TEXT[],

    CONSTRAINT "album_template_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "album_template_studio_id_name_key" ON "album_template"("studio_id", "name");
ALTER TABLE "album_template" ADD CONSTRAINT "album_template_studio_id_fkey"
    FOREIGN KEY ("studio_id") REFERENCES "studio"("id") ON DELETE CASCADE ON UPDATE CASCADE;
