CREATE TABLE "SchoolAssetMovement" (
  "id" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "fromSchoolId" TEXT NOT NULL,
  "toSchoolId" TEXT NOT NULL,
  "fromLocation" TEXT,
  "toLocation" TEXT,
  "reason" TEXT NOT NULL,
  "movedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "movedById" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "SchoolAssetMovement_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SchoolAssetMovement_assetId_movedAt_idx" ON "SchoolAssetMovement"("assetId", "movedAt");
CREATE INDEX "SchoolAssetMovement_fromSchoolId_movedAt_idx" ON "SchoolAssetMovement"("fromSchoolId", "movedAt");
CREATE INDEX "SchoolAssetMovement_toSchoolId_movedAt_idx" ON "SchoolAssetMovement"("toSchoolId", "movedAt");
CREATE INDEX "SchoolAssetMovement_movedById_movedAt_idx" ON "SchoolAssetMovement"("movedById", "movedAt");

ALTER TABLE "SchoolAssetMovement" ADD CONSTRAINT "SchoolAssetMovement_assetId_fkey"
  FOREIGN KEY ("assetId") REFERENCES "SchoolAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetMovement" ADD CONSTRAINT "SchoolAssetMovement_fromSchoolId_fkey"
  FOREIGN KEY ("fromSchoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetMovement" ADD CONSTRAINT "SchoolAssetMovement_toSchoolId_fkey"
  FOREIGN KEY ("toSchoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetMovement" ADD CONSTRAINT "SchoolAssetMovement_movedById_fkey"
  FOREIGN KEY ("movedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
