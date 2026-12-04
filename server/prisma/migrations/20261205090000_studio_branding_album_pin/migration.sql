-- AlterTable
ALTER TABLE "album" ADD COLUMN     "pin" TEXT;

-- AlterTable
ALTER TABLE "studio" ADD COLUMN     "address" TEXT,
ADD COLUMN     "contact_email" TEXT,
ADD COLUMN     "primary_color" TEXT,
ADD COLUMN     "website" TEXT;
