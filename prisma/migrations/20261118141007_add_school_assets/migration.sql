-- CreateTable
CREATE TABLE "SchoolAsset" (
    "id" TEXT NOT NULL,
    "assetCode" TEXT NOT NULL,
    "assetName" TEXT NOT NULL,
    "category" TEXT NOT NULL,
    "description" TEXT,
    "schoolId" TEXT NOT NULL,
    "quantity" INTEGER NOT NULL DEFAULT 1,
    "acquisitionCost" DECIMAL(18,2),
    "acquisitionDate" TIMESTAMP(3),
    "condition" TEXT NOT NULL DEFAULT 'GOOD',
    "status" TEXT NOT NULL DEFAULT 'ACTIVE',
    "location" TEXT,
    "serialNumber" TEXT,
    "supplier" TEXT,
    "remarks" TEXT,
    "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updatedAt" TIMESTAMP(3) NOT NULL,

    CONSTRAINT "SchoolAsset_pkey" PRIMARY KEY ("id")
);

-- CreateIndex
CREATE UNIQUE INDEX "SchoolAsset_assetCode_key" ON "SchoolAsset"("assetCode");

-- CreateIndex
CREATE INDEX "SchoolAsset_schoolId_idx" ON "SchoolAsset"("schoolId");

-- CreateIndex
CREATE INDEX "SchoolAsset_category_idx" ON "SchoolAsset"("category");

-- CreateIndex
CREATE INDEX "SchoolAsset_condition_idx" ON "SchoolAsset"("condition");

-- CreateIndex
CREATE INDEX "SchoolAsset_status_idx" ON "SchoolAsset"("status");

-- AddForeignKey
ALTER TABLE "SchoolAsset" ADD CONSTRAINT "SchoolAsset_schoolId_fkey" FOREIGN KEY ("schoolId") REFERENCES "School"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
