-- AlterEnum
ALTER TYPE "ExtraWorkStatus" ADD VALUE 'INSPECT_ASKED';
ALTER TYPE "ExtraWorkStatus" ADD VALUE 'INSPECTING';
ALTER TYPE "ExtraWorkStatus" ADD VALUE 'INSPECT_DECLINED';
ALTER TYPE "ExtraWorkStatus" ADD VALUE 'UNFIXABLE';

-- AlterTable
ALTER TABLE "ExtraWork" ADD COLUMN     "finding" TEXT,
ADD COLUMN     "inspection" BOOLEAN NOT NULL DEFAULT false,
ADD COLUMN     "inspectionFee" DECIMAL(10,2),
ADD COLUMN     "quotedAt" TIMESTAMP(3),
ALTER COLUMN "solution" DROP NOT NULL,
ALTER COLUMN "price" DROP NOT NULL;

-- Quotes sent before this change were quoted when they were reported.
UPDATE "ExtraWork" SET "quotedAt" = "reportedAt";
