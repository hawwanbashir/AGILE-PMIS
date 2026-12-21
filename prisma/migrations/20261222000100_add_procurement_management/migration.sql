CREATE TABLE "ProcurementPlan" (
 "id" TEXT PRIMARY KEY,"planCode" TEXT NOT NULL UNIQUE,"fiscalYear" INTEGER NOT NULL,"title" TEXT NOT NULL,"description" TEXT,"lgaId" TEXT REFERENCES "Lga"("id") ON DELETE RESTRICT,"projectId" TEXT REFERENCES "Project"("id") ON DELETE SET NULL,"estimatedValue" NUMERIC(18,2) NOT NULL CHECK ("estimatedValue">0),"procurementMethod" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','SUBMITTED','APPROVED','REJECTED','CLOSED')),"createdById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,"approvedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL,"createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),"updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE TABLE "Supplier" (
 "id" TEXT PRIMARY KEY,"supplierCode" TEXT NOT NULL UNIQUE,"name" TEXT NOT NULL,"registrationNumber" TEXT,"email" TEXT,"phone" TEXT,"address" TEXT,"category" TEXT,"active" BOOLEAN NOT NULL DEFAULT TRUE,"createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),"updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE TABLE "ProcurementRequisition" (
 "id" TEXT PRIMARY KEY,"requisitionNumber" TEXT NOT NULL UNIQUE,"planId" TEXT REFERENCES "ProcurementPlan"("id") ON DELETE SET NULL,"projectId" TEXT REFERENCES "Project"("id") ON DELETE SET NULL,"lgaId" TEXT NOT NULL REFERENCES "Lga"("id") ON DELETE RESTRICT,"title" TEXT NOT NULL,"specification" TEXT NOT NULL,"quantity" NUMERIC(18,2) NOT NULL CHECK ("quantity">0),"estimatedAmount" NUMERIC(18,2) NOT NULL CHECK ("estimatedAmount">0),"requiredBy" TIMESTAMP,"status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','SUBMITTED','APPROVED','REJECTED','CANCELLED')),"requestedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,"reviewedById" TEXT REFERENCES "User"("id") ON DELETE SET NULL,"reviewComment" TEXT,"createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),"updatedAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE TABLE "ProcurementQuotation" (
 "id" TEXT PRIMARY KEY,"requisitionId" TEXT NOT NULL REFERENCES "ProcurementRequisition"("id") ON DELETE CASCADE,"supplierId" TEXT NOT NULL REFERENCES "Supplier"("id") ON DELETE RESTRICT,"quotationReference" TEXT NOT NULL,"quotedAmount" NUMERIC(18,2) NOT NULL CHECK ("quotedAmount">0),"validUntil" TIMESTAMP,"technicalScore" NUMERIC(6,2),"evaluated" BOOLEAN NOT NULL DEFAULT FALSE,"selected" BOOLEAN NOT NULL DEFAULT FALSE,"evaluationNote" TEXT,"createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),"updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),UNIQUE("requisitionId","supplierId"),UNIQUE("quotationReference")
);
CREATE TABLE "ProcurementContract" (
 "id" TEXT PRIMARY KEY,"contractNumber" TEXT NOT NULL UNIQUE,"requisitionId" TEXT NOT NULL REFERENCES "ProcurementRequisition"("id") ON DELETE RESTRICT,"supplierId" TEXT NOT NULL REFERENCES "Supplier"("id") ON DELETE RESTRICT,"projectId" TEXT REFERENCES "Project"("id") ON DELETE SET NULL,"contractAmount" NUMERIC(18,2) NOT NULL CHECK ("contractAmount">0),"startDate" TIMESTAMP NOT NULL,"endDate" TIMESTAMP NOT NULL,"scope" TEXT NOT NULL,"status" TEXT NOT NULL DEFAULT 'DRAFT' CHECK ("status" IN ('DRAFT','ACTIVE','COMPLETED','TERMINATED')),"createdById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,"createdAt" TIMESTAMP NOT NULL DEFAULT NOW(),"updatedAt" TIMESTAMP NOT NULL DEFAULT NOW(),CHECK ("endDate">="startDate")
);
CREATE TABLE "GoodsReceipt" (
 "id" TEXT PRIMARY KEY,"receiptNumber" TEXT NOT NULL UNIQUE,"contractId" TEXT NOT NULL REFERENCES "ProcurementContract"("id") ON DELETE RESTRICT,"receivedDate" TIMESTAMP NOT NULL,"description" TEXT NOT NULL,"quantityReceived" NUMERIC(18,2) NOT NULL CHECK ("quantityReceived">0),"condition" TEXT NOT NULL CHECK ("condition" IN ('ACCEPTED','PARTIAL','REJECTED')),"receivedById" TEXT NOT NULL REFERENCES "User"("id") ON DELETE RESTRICT,"remarks" TEXT,"createdAt" TIMESTAMP NOT NULL DEFAULT NOW()
);
CREATE INDEX "ProcurementPlan_lgaId_fiscalYear_idx" ON "ProcurementPlan"("lgaId","fiscalYear");
CREATE INDEX "ProcurementRequisition_lgaId_status_idx" ON "ProcurementRequisition"("lgaId","status");
CREATE INDEX "ProcurementQuotation_requisitionId_idx" ON "ProcurementQuotation"("requisitionId");
CREATE INDEX "ProcurementContract_supplierId_status_idx" ON "ProcurementContract"("supplierId","status");
CREATE INDEX "GoodsReceipt_contractId_receivedDate_idx" ON "GoodsReceipt"("contractId","receivedDate");