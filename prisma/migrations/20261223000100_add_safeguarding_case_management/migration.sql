CREATE TABLE "SafeguardingCase" (
 "id" TEXT PRIMARY KEY,
 "caseCode" TEXT NOT NULL UNIQUE,
 "category" TEXT NOT NULL CHECK ("category" IN ('GBV','CHILD_PROTECTION','EXPLOITATION_ABUSE','HARASSMENT','FRAUD_CORRUPTION','RETALIATION','OTHER')),
 "riskLevel" TEXT NOT NULL DEFAULT 'MEDIUM' CHECK ("riskLevel" IN ('LOW','MEDIUM','HIGH','CRITICAL')),
 "status" TEXT NOT NULL DEFAULT 'RECEIVED' CHECK ("status" IN ('RECEIVED','TRIAGED','ACTION_IN_PROGRESS','REFERRED','RESOLVED','CLOSED')),
 "lgaId" TEXT NOT NULL REFERENCES "Lga"("id") ON DELETE RESTRICT,
 "schoolId" TEXT REFERENCES "School"("id") ON DELETE SET NULL,
 "incidentDate" TIMESTAMP(3),
 "reportedAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "consentStatus" TEXT NOT NULL CHECK ("consentStatus" IN ('OBTAINED','DECLINED','NOT_REQUIRED','PENDING')),
 "confidentialSummary" TEXT NOT NULL,
 "immediateSafetyAction" TEXT,
 "reportedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
 "assignedToId" TEXT REFERENCES "User"("id") ON DELETE SET NULL,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 "updatedAt" TIMESTAMP(3) NOT NULL
);
CREATE TABLE "SafeguardingFollowUp" (
 "id" TEXT PRIMARY KEY,
 "caseId" TEXT NOT NULL REFERENCES "SafeguardingCase"("id") ON DELETE CASCADE,
 "actionType" TEXT NOT NULL CHECK ("actionType" IN ('SAFETY_CHECK','REFERRAL','FOLLOW_UP','CASE_REVIEW','CLOSURE')),
 "actionDate" TIMESTAMP(3) NOT NULL,
 "outcome" TEXT NOT NULL,
 "nextAction" TEXT,
 "performedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "SafeguardingCase_lgaId_status_idx" ON "SafeguardingCase"("lgaId","status");
CREATE INDEX "SafeguardingCase_assignedToId_status_idx" ON "SafeguardingCase"("assignedToId","status");
CREATE INDEX "SafeguardingFollowUp_caseId_actionDate_idx" ON "SafeguardingFollowUp"("caseId","actionDate");
