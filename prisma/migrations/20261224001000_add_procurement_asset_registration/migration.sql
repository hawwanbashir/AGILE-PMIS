CREATE TABLE "ProcurementAssetRegistration" (
  "id" TEXT PRIMARY KEY,
  "receiptId" TEXT NOT NULL UNIQUE REFERENCES "GoodsReceipt"("id") ON DELETE RESTRICT,
  "assetId" TEXT NOT NULL UNIQUE REFERENCES "SchoolAsset"("id") ON DELETE RESTRICT,
  "registeredById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
  "createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX "ProcurementAssetRegistration_registeredById_createdAt_idx" ON "ProcurementAssetRegistration"("registeredById","createdAt");
