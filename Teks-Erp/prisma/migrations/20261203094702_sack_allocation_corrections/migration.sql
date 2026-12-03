-- Sevk tahsisi düzeltme makbuzu (idempotency + gerekçe). Tek yazar: shipment-allocation-correction.service.ts
-- CreateTable
CREATE TABLE "sack_allocation_corrections" (
    "id" UUID NOT NULL,
    "clientToken" UUID NOT NULL,
    "reason" VARCHAR(500) NOT NULL,
    "movesKey" TEXT NOT NULL,
    "result" JSONB NOT NULL,
    "createdById" UUID,
    "createdAt" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT "sack_allocation_corrections_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "sack_allocation_corrections_clientToken_key" ON "sack_allocation_corrections"("clientToken");
