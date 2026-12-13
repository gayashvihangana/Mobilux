-- CreateEnum
CREATE TYPE "ShopPhotoKind" AS ENUM ('WORK', 'REVIEW');

-- CreateTable
CREATE TABLE "ShopPhoto" (
    "id" TEXT NOT NULL,
    "kind" "ShopPhotoKind" NOT NULL,
    "url" TEXT NOT NULL,
    "caption" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "ShopPhoto_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ShopPhoto_kind_createdAt_idx" ON "ShopPhoto"("kind", "createdAt");
