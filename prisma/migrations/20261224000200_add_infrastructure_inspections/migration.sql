CREATE TABLE "InfrastructureInspection" (
  "id" TEXT PRIMARY KEY,
  "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE,
  "inspectionDate" TIMESTAMP(3) NOT NULL,
  "progressPercent" INTEGER NOT NULL CHECK ("progressPercent" BETWEEN 0 AND 100),
  "qualityRating" TEXT NOT NULL CHECK ("qualityRating" IN ('EXCELLENT','GOOD','FAIR','POOR','CRITICAL')),
  "safetyCompliant" BOOLEAN NOT NULL,
  "materialsQuality" TEXT,
  "workmanship" TEXT,
  "defects" TEXT,
  "correctiveActions" TEXT,
  "status" TEXT NOT NULL DEFAULT 'SUBMITTED' CHECK ("status" IN ('SUBMITTED','VERIFIED','REJECTED')),
  "inspectorId" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
  "reviewerId" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "reviewedAt" TIMESTAMP(3),
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "InfrastructureInspection_projectId_inspectionDate_idx"
  ON "InfrastructureInspection"("projectId","inspectionDate");
CREATE INDEX "InfrastructureInspection_status_inspectionDate_idx"
  ON "InfrastructureInspection"("status","inspectionDate");
CREATE INDEX "InfrastructureInspection_inspectorId_createdAt_idx"
  ON "InfrastructureInspection"("inspectorId","createdAt");
