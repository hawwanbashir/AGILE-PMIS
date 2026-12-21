CREATE TABLE "InfrastructureMaintenanceRequest" (
  "id" TEXT PRIMARY KEY,
  "requestCode" TEXT NOT NULL UNIQUE,
  "schoolId" TEXT NOT NULL REFERENCES "School"("id") ON DELETE RESTRICT,
  "assetId" TEXT REFERENCES "SchoolAsset"("id") ON DELETE SET NULL,
  "projectId" TEXT REFERENCES "Project"("id") ON DELETE SET NULL,
  "issueCategory" TEXT NOT NULL,
  "description" TEXT NOT NULL,
  "priority" TEXT NOT NULL DEFAULT 'MEDIUM' CHECK ("priority" IN ('LOW','MEDIUM','HIGH','URGENT')),
  "status" TEXT NOT NULL DEFAULT 'OPEN' CHECK ("status" IN ('OPEN','TRIAGED','APPROVED','IN_PROGRESS','COMPLETED','REJECTED','CANCELLED')),
  "requestedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
  "assignedToId" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
  "estimatedCost" NUMERIC(18,2) CHECK ("estimatedCost" IS NULL OR "estimatedCost" >= 0),
  "actualCost" NUMERIC(18,2) CHECK ("actualCost" IS NULL OR "actualCost" >= 0),
  "scheduledDate" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3),
  "resolutionNotes" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "InfrastructureMaintenanceRequest_schoolId_status_idx"
  ON "InfrastructureMaintenanceRequest"("schoolId","status");
CREATE INDEX "InfrastructureMaintenanceRequest_priority_status_idx"
  ON "InfrastructureMaintenanceRequest"("priority","status");
CREATE INDEX "InfrastructureMaintenanceRequest_assetId_idx"
  ON "InfrastructureMaintenanceRequest"("assetId");
CREATE INDEX "InfrastructureMaintenanceRequest_projectId_idx"
  ON "InfrastructureMaintenanceRequest"("projectId");
