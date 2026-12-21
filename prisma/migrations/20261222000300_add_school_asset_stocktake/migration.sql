CREATE TYPE "AssetStocktakeStatus" AS ENUM ('DRAFT', 'IN_PROGRESS', 'SUBMITTED', 'APPROVED', 'REJECTED');

CREATE TABLE "SchoolAssetStocktake" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "title" TEXT NOT NULL,
  "lgaId" TEXT NOT NULL,
  "status" "AssetStocktakeStatus" NOT NULL DEFAULT 'DRAFT',
  "notes" TEXT,
  "createdById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "submittedAt" TIMESTAMP(3),
  "reviewedAt" TIMESTAMP(3),
  "reviewNote" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SchoolAssetStocktake_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "SchoolAssetStocktakeLine" (
  "id" TEXT NOT NULL,
  "stocktakeId" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "expectedQuantity" INTEGER NOT NULL,
  "countedQuantity" INTEGER,
  "variance" INTEGER,
  "conditionNote" TEXT,
  "evidenceReference" TEXT,
  "countedById" TEXT,
  "countedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SchoolAssetStocktakeLine_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "SchoolAssetStocktake_reference_key" ON "SchoolAssetStocktake"("reference");
CREATE INDEX "SchoolAssetStocktake_lgaId_status_createdAt_idx" ON "SchoolAssetStocktake"("lgaId", "status", "createdAt");
CREATE INDEX "SchoolAssetStocktake_createdById_createdAt_idx" ON "SchoolAssetStocktake"("createdById", "createdAt");
CREATE UNIQUE INDEX "SchoolAssetStocktakeLine_stocktakeId_assetId_key" ON "SchoolAssetStocktakeLine"("stocktakeId", "assetId");
CREATE INDEX "SchoolAssetStocktakeLine_assetId_idx" ON "SchoolAssetStocktakeLine"("assetId");
CREATE INDEX "SchoolAssetStocktakeLine_stocktakeId_countedQuantity_idx" ON "SchoolAssetStocktakeLine"("stocktakeId", "countedQuantity");
ALTER TABLE "SchoolAssetStocktake" ADD CONSTRAINT "SchoolAssetStocktake_lgaId_fkey" FOREIGN KEY ("lgaId") REFERENCES "Lga"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetStocktake" ADD CONSTRAINT "SchoolAssetStocktake_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetStocktake" ADD CONSTRAINT "SchoolAssetStocktake_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetStocktakeLine" ADD CONSTRAINT "SchoolAssetStocktakeLine_stocktakeId_fkey" FOREIGN KEY ("stocktakeId") REFERENCES "SchoolAssetStocktake"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetStocktakeLine" ADD CONSTRAINT "SchoolAssetStocktakeLine_assetId_fkey" FOREIGN KEY ("assetId") REFERENCES "SchoolAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
