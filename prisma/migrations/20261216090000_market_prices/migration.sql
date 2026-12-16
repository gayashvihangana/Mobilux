-- CreateTable
CREATE TABLE "PriceWatch" (
    "id" TEXT NOT NULL,
    "query" TEXT NOT NULL,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "PriceWatch_pkey" PRIMARY KEY ("id")
);

-- CreateTable
CREATE TABLE "MarketPrice" (
    "id" TEXT NOT NULL,
    "source" TEXT NOT NULL,
    "url" TEXT NOT NULL,
    "name" TEXT NOT NULL,
    "category" TEXT,
    "price" DECIMAL(10,2),
    "previousPrice" DECIMAL(10,2),
    "priceChangedAt" TIMESTAMP(3),
    "inStock" BOOLEAN,
    "query" TEXT NOT NULL,
    "firstSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "lastSeenAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "MarketPrice_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "PriceWatch_query_key" ON "PriceWatch"("query");

-- CreateIndex
CREATE INDEX "MarketPrice_query_idx" ON "MarketPrice"("query");

-- CreateIndex
CREATE UNIQUE INDEX "MarketPrice_source_url_key" ON "MarketPrice"("source", "url");

