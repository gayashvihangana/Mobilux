-- CreateTable
CREATE TABLE "RepairStory" (
    "id" TEXT NOT NULL,
    "device" TEXT NOT NULL,
    "issue" TEXT NOT NULL,
    "solution" TEXT NOT NULL,
    "photos" TEXT[],
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "RepairStory_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "RepairStory_createdAt_idx" ON "RepairStory"("createdAt");
