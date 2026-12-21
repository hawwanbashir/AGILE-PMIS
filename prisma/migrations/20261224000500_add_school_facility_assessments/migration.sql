CREATE TABLE "SchoolFacilityAssessment" (
  "id" TEXT PRIMARY KEY,
  "schoolId" TEXT NOT NULL REFERENCES "School"("id") ON DELETE CASCADE,
  "facilityType" TEXT NOT NULL,
  "facilityName" TEXT NOT NULL,
  "conditionRating" TEXT NOT NULL CHECK ("conditionRating" IN ('EXCELLENT','GOOD','FAIR','POOR','CRITICAL')),
  "functional" BOOLEAN NOT NULL,
  "quantity" INTEGER NOT NULL DEFAULT 1 CHECK ("quantity" > 0),
  "observation" TEXT,
  "recommendedAction" TEXT,
  "estimatedCost" NUMERIC(18,2) CHECK ("estimatedCost" IS NULL OR "estimatedCost" >= 0),
  "assessedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "assessedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SchoolFacilityAssessment_schoolId_assessedAt_idx"
  ON "SchoolFacilityAssessment"("schoolId","assessedAt");
CREATE INDEX "SchoolFacilityAssessment_conditionRating_functional_idx"
  ON "SchoolFacilityAssessment"("conditionRating","functional");
