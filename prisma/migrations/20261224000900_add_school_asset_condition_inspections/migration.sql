CREATE TYPE "AssetInspectionCondition" AS ENUM ('EXCELLENT', 'GOOD', 'FAIR', 'POOR', 'CRITICAL');

CREATE TABLE "SchoolAssetConditionInspection" (
  "id" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "condition" "AssetInspectionCondition" NOT NULL,
  "functional" BOOLEAN NOT NULL,
  "inspectionDate" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "locationChecked" TEXT,
  "findings" TEXT NOT NULL,
  "recommendedAction" TEXT,
  "estimatedRepairCost" DECIMAL(18,2),
  "nextInspectionDate" TIMESTAMP(3),
  "inspectedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SchoolAssetConditionInspection_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SchoolAssetConditionInspection_assetId_inspectionDate_idx" ON "SchoolAssetConditionInspection"("assetId", "inspectionDate");
CREATE INDEX "SchoolAssetConditionInspection_condition_functional_idx" ON "SchoolAssetConditionInspection"("condition", "functional");
CREATE INDEX "SchoolAssetConditionInspection_inspectedById_inspectionDate_idx" ON "SchoolAssetConditionInspection"("inspectedById", "inspectionDate");

ALTER TABLE "SchoolAssetConditionInspection" ADD CONSTRAINT "SchoolAssetConditionInspection_assetId_fkey"
  FOREIGN KEY ("assetId") REFERENCES "SchoolAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetConditionInspection" ADD CONSTRAINT "SchoolAssetConditionInspection_inspectedById_fkey"
  FOREIGN KEY ("inspectedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
