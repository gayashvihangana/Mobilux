-- CreateEnum
CREATE TYPE "ExtraWorkStatus" AS ENUM ('PENDING', 'APPROVED', 'DECLINED');

-- CreateTable
CREATE TABLE "ExtraWork" (
    "id" TEXT NOT NULL,
    "ticketId" TEXT NOT NULL,
    "status" "ExtraWorkStatus" NOT NULL DEFAULT 'PENDING',
    "problem" TEXT NOT NULL,
    "solution" TEXT NOT NULL,
    "parts" JSONB,
    "price" DECIMAL(10,2) NOT NULL,
    "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "resolvedAt" TIMESTAMP(3),

    CONSTRAINT "ExtraWork_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE INDEX "ExtraWork_ticketId_idx" ON "ExtraWork"("ticketId");

-- AddForeignKey
ALTER TABLE "ExtraWork" ADD CONSTRAINT "ExtraWork_ticketId_fkey" FOREIGN KEY ("ticketId") REFERENCES "RepairTicket"("id") ON DELETE CASCADE ON UPDATE CASCADE;
