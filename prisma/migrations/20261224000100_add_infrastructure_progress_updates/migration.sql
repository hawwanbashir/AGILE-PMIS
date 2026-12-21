CREATE TABLE "InfrastructureProgressUpdate" (
  "id" TEXT PRIMARY KEY,
  "projectId" TEXT NOT NULL REFERENCES "Project"("id") ON DELETE CASCADE,
  "reportDate" TIMESTAMP(3) NOT NULL,
  "progressPercent" INTEGER NOT NULL CHECK ("progressPercent" BETWEEN 0 AND 100),
  "milestone" TEXT,
  "workCompleted" TEXT NOT NULL,
  "issues" TEXT,
  "nextSteps" TEXT,
  "contractorName" TEXT,
  "expenditureToDate" NUMERIC(18,2) CHECK ("expenditureToDate" IS NULL OR "expenditureToDate" >= 0),
  "submittedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE INDEX "InfrastructureProgressUpdate_projectId_reportDate_idx"
  ON "InfrastructureProgressUpdate"("projectId","reportDate");
CREATE INDEX "InfrastructureProgressUpdate_submittedById_createdAt_idx"
  ON "InfrastructureProgressUpdate"("submittedById","createdAt");
