CREATE TYPE "AssetDisposalRequestType" AS ENUM ('RETIRE', 'DISPOSE');
CREATE TYPE "AssetDisposalRequestStatus" AS ENUM ('SUBMITTED', 'APPROVED', 'REJECTED');

CREATE TABLE "SchoolAssetDisposalRequest" (
  "id" TEXT NOT NULL,
  "assetId" TEXT NOT NULL,
  "requestType" "AssetDisposalRequestType" NOT NULL,
  "reason" TEXT NOT NULL,
  "evidenceNote" TEXT,
  "status" "AssetDisposalRequestStatus" NOT NULL DEFAULT 'SUBMITTED',
  "requestedById" TEXT NOT NULL,
  "reviewedById" TEXT,
  "reviewNote" TEXT,
  "requestedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "SchoolAssetDisposalRequest_pkey" PRIMARY KEY ("id")
);

CREATE INDEX "SchoolAssetDisposalRequest_assetId_status_idx" ON "SchoolAssetDisposalRequest"("assetId", "status");
CREATE INDEX "SchoolAssetDisposalRequest_status_requestedAt_idx" ON "SchoolAssetDisposalRequest"("status", "requestedAt");
CREATE INDEX "SchoolAssetDisposalRequest_requestedById_requestedAt_idx" ON "SchoolAssetDisposalRequest"("requestedById", "requestedAt");

ALTER TABLE "SchoolAssetDisposalRequest" ADD CONSTRAINT "SchoolAssetDisposalRequest_assetId_fkey"
  FOREIGN KEY ("assetId") REFERENCES "SchoolAsset"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetDisposalRequest" ADD CONSTRAINT "SchoolAssetDisposalRequest_requestedById_fkey"
  FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "SchoolAssetDisposalRequest" ADD CONSTRAINT "SchoolAssetDisposalRequest_reviewedById_fkey"
  FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
