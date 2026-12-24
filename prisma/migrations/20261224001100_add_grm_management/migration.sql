CREATE TYPE "GrievanceStatus" AS ENUM ('RECEIVED', 'ACKNOWLEDGED', 'UNDER_REVIEW', 'ACTION_REQUIRED', 'RESOLVED', 'CLOSED', 'REFERRED');
CREATE TYPE "GrievancePriority" AS ENUM ('LOW', 'MEDIUM', 'HIGH', 'URGENT');

CREATE TABLE "Grievance" (
  "id" TEXT NOT NULL,
  "reference" TEXT NOT NULL,
  "category" TEXT NOT NULL,
  "channel" TEXT NOT NULL,
  "priority" "GrievancePriority" NOT NULL DEFAULT 'MEDIUM',
  "status" "GrievanceStatus" NOT NULL DEFAULT 'RECEIVED',
  "lgaId" TEXT NOT NULL,
  "summary" TEXT NOT NULL,
  "isAnonymous" BOOLEAN NOT NULL DEFAULT false,
  "receivedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "responseDueAt" TIMESTAMP(3),
  "resolvedAt" TIMESTAMP(3),
  "resolutionNote" TEXT,
  "submittedById" TEXT NOT NULL,
  "assignedToId" TEXT,
  "resolvedById" TEXT,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updatedAt" TIMESTAMP(3) NOT NULL,
  CONSTRAINT "Grievance_pkey" PRIMARY KEY ("id")
);

CREATE TABLE "GrievanceAction" (
  "id" TEXT NOT NULL,
  "grievanceId" TEXT NOT NULL,
  "actionType" TEXT NOT NULL,
  "note" TEXT NOT NULL,
  "actorId" TEXT NOT NULL,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "GrievanceAction_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX "Grievance_reference_key" ON "Grievance"("reference");
CREATE INDEX "Grievance_lgaId_status_receivedAt_idx" ON "Grievance"("lgaId", "status", "receivedAt");
CREATE INDEX "Grievance_status_responseDueAt_idx" ON "Grievance"("status", "responseDueAt");
CREATE INDEX "Grievance_category_receivedAt_idx" ON "Grievance"("category", "receivedAt");
CREATE INDEX "GrievanceAction_grievanceId_createdAt_idx" ON "GrievanceAction"("grievanceId", "createdAt");

ALTER TABLE "Grievance" ADD CONSTRAINT "Grievance_lgaId_fkey" FOREIGN KEY ("lgaId") REFERENCES "Lga"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Grievance" ADD CONSTRAINT "Grievance_submittedById_fkey" FOREIGN KEY ("submittedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "Grievance" ADD CONSTRAINT "Grievance_assignedToId_fkey" FOREIGN KEY ("assignedToId") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "Grievance" ADD CONSTRAINT "Grievance_resolvedById_fkey" FOREIGN KEY ("resolvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "GrievanceAction" ADD CONSTRAINT "GrievanceAction_grievanceId_fkey" FOREIGN KEY ("grievanceId") REFERENCES "Grievance"("id") ON DELETE CASCADE ON UPDATE CASCADE;
ALTER TABLE "GrievanceAction" ADD CONSTRAINT "GrievanceAction_actorId_fkey" FOREIGN KEY ("actorId") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
