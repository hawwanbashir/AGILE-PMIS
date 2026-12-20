CREATE TYPE "BudgetAllocationStatus" AS ENUM ('DRAFT','SUBMITTED','APPROVED','REJECTED','CLOSED');
CREATE TYPE "ExpenditureStatus" AS ENUM ('DRAFT','SUBMITTED','UNDER_REVIEW','APPROVED','REJECTED','CANCELLED','PAID');
CREATE TYPE "VoucherStatus" AS ENUM ('DRAFT','SUBMITTED','APPROVED','REJECTED','PAID','VOID');
CREATE TYPE "LedgerEntryStatus" AS ENUM ('DRAFT','POSTED','REVERSED');
CREATE TYPE "ReconciliationStatus" AS ENUM ('DRAFT','IN_REVIEW','RECONCILED','DISPUTED');

CREATE TABLE "BudgetAllocation" (
 "id" TEXT NOT NULL, "allocationCode" TEXT NOT NULL, "fiscalYear" INTEGER NOT NULL,
 "component" TEXT NOT NULL, "description" TEXT, "lgaId" TEXT,
 "allocatedAmount" DECIMAL(18,2) NOT NULL, "status" "BudgetAllocationStatus" NOT NULL DEFAULT 'DRAFT',
 "createdById" TEXT NOT NULL, "approvedById" TEXT, "approvedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "BudgetAllocation_pkey" PRIMARY KEY ("id"));
CREATE TABLE "ExpenditureRequest" (
 "id" TEXT NOT NULL, "requestCode" TEXT NOT NULL, "allocationId" TEXT NOT NULL,
 "title" TEXT NOT NULL, "justification" TEXT NOT NULL, "amountRequested" DECIMAL(18,2) NOT NULL,
 "amountApproved" DECIMAL(18,2), "status" "ExpenditureStatus" NOT NULL DEFAULT 'DRAFT',
 "requestedById" TEXT NOT NULL, "reviewedById" TEXT, "reviewComment" TEXT,
 "submittedAt" TIMESTAMP(3), "reviewedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "ExpenditureRequest_pkey" PRIMARY KEY ("id"));
CREATE TABLE "PaymentVoucher" (
 "id" TEXT NOT NULL, "voucherNumber" TEXT NOT NULL, "expenditureId" TEXT,
 "payeeName" TEXT NOT NULL, "purpose" TEXT NOT NULL, "amount" DECIMAL(18,2) NOT NULL,
 "paymentMethod" TEXT NOT NULL, "paymentReference" TEXT, "status" "VoucherStatus" NOT NULL DEFAULT 'DRAFT',
 "createdById" TEXT NOT NULL, "approvedById" TEXT, "paidAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "PaymentVoucher_pkey" PRIMARY KEY ("id"));
CREATE TABLE "FinanceBankAccount" (
 "id" TEXT NOT NULL, "accountName" TEXT NOT NULL, "bankName" TEXT NOT NULL,
 "accountNumber" TEXT NOT NULL, "currency" TEXT NOT NULL DEFAULT 'NGN',
 "openingBalance" DECIMAL(18,2) NOT NULL DEFAULT 0, "active" BOOLEAN NOT NULL DEFAULT true,
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "FinanceBankAccount_pkey" PRIMARY KEY ("id"));
CREATE TABLE "BankReconciliation" (
 "id" TEXT NOT NULL, "bankAccountId" TEXT NOT NULL, "statementStart" TIMESTAMP(3) NOT NULL,
 "statementEnd" TIMESTAMP(3) NOT NULL, "statementClosingBalance" DECIMAL(18,2) NOT NULL,
 "bookClosingBalance" DECIMAL(18,2) NOT NULL, "difference" DECIMAL(18,2) NOT NULL,
 "status" "ReconciliationStatus" NOT NULL DEFAULT 'DRAFT', "preparedById" TEXT NOT NULL,
 "reviewedById" TEXT, "reviewNote" TEXT, "reconciledAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP, "updatedAt" TIMESTAMP(3) NOT NULL,
 CONSTRAINT "BankReconciliation_pkey" PRIMARY KEY ("id"));
CREATE TABLE "FinanceLedgerEntry" (
 "id" TEXT NOT NULL, "journalNumber" TEXT NOT NULL, "transactionDate" TIMESTAMP(3) NOT NULL,
 "accountCode" TEXT NOT NULL, "accountName" TEXT NOT NULL, "description" TEXT NOT NULL,
 "debit" DECIMAL(18,2) NOT NULL DEFAULT 0, "credit" DECIMAL(18,2) NOT NULL DEFAULT 0,
 "status" "LedgerEntryStatus" NOT NULL DEFAULT 'DRAFT', "sourceType" TEXT, "sourceId" TEXT,
 "createdById" TEXT NOT NULL, "postedById" TEXT, "postedAt" TIMESTAMP(3),
 "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
 CONSTRAINT "FinanceLedgerEntry_pkey" PRIMARY KEY ("id"));

CREATE UNIQUE INDEX "BudgetAllocation_allocationCode_key" ON "BudgetAllocation"("allocationCode");
CREATE INDEX "BudgetAllocation_fiscalYear_status_idx" ON "BudgetAllocation"("fiscalYear","status");
CREATE INDEX "BudgetAllocation_lgaId_fiscalYear_idx" ON "BudgetAllocation"("lgaId","fiscalYear");
CREATE UNIQUE INDEX "ExpenditureRequest_requestCode_key" ON "ExpenditureRequest"("requestCode");
CREATE INDEX "ExpenditureRequest_allocationId_status_idx" ON "ExpenditureRequest"("allocationId","status");
CREATE INDEX "ExpenditureRequest_requestedById_createdAt_idx" ON "ExpenditureRequest"("requestedById","createdAt");
CREATE UNIQUE INDEX "PaymentVoucher_voucherNumber_key" ON "PaymentVoucher"("voucherNumber");
CREATE INDEX "PaymentVoucher_status_createdAt_idx" ON "PaymentVoucher"("status","createdAt");
CREATE INDEX "PaymentVoucher_expenditureId_idx" ON "PaymentVoucher"("expenditureId");
CREATE UNIQUE INDEX "FinanceBankAccount_bankName_accountNumber_key" ON "FinanceBankAccount"("bankName","accountNumber");
CREATE INDEX "BankReconciliation_bankAccountId_statementEnd_idx" ON "BankReconciliation"("bankAccountId","statementEnd");
CREATE INDEX "BankReconciliation_status_idx" ON "BankReconciliation"("status");
CREATE INDEX "FinanceLedgerEntry_journalNumber_idx" ON "FinanceLedgerEntry"("journalNumber");
CREATE INDEX "FinanceLedgerEntry_transactionDate_accountCode_idx" ON "FinanceLedgerEntry"("transactionDate","accountCode");
CREATE INDEX "FinanceLedgerEntry_sourceType_sourceId_idx" ON "FinanceLedgerEntry"("sourceType","sourceId");

ALTER TABLE "BudgetAllocation" ADD CONSTRAINT "BudgetAllocation_lgaId_fkey" FOREIGN KEY ("lgaId") REFERENCES "Lga"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BudgetAllocation" ADD CONSTRAINT "BudgetAllocation_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BudgetAllocation" ADD CONSTRAINT "BudgetAllocation_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "ExpenditureRequest" ADD CONSTRAINT "ExpenditureRequest_allocationId_fkey" FOREIGN KEY ("allocationId") REFERENCES "BudgetAllocation"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExpenditureRequest" ADD CONSTRAINT "ExpenditureRequest_requestedById_fkey" FOREIGN KEY ("requestedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "ExpenditureRequest" ADD CONSTRAINT "ExpenditureRequest_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentVoucher" ADD CONSTRAINT "PaymentVoucher_expenditureId_fkey" FOREIGN KEY ("expenditureId") REFERENCES "ExpenditureRequest"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "PaymentVoucher" ADD CONSTRAINT "PaymentVoucher_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "PaymentVoucher" ADD CONSTRAINT "PaymentVoucher_approvedById_fkey" FOREIGN KEY ("approvedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_bankAccountId_fkey" FOREIGN KEY ("bankAccountId") REFERENCES "FinanceBankAccount"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_preparedById_fkey" FOREIGN KEY ("preparedById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "BankReconciliation" ADD CONSTRAINT "BankReconciliation_reviewedById_fkey" FOREIGN KEY ("reviewedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
ALTER TABLE "FinanceLedgerEntry" ADD CONSTRAINT "FinanceLedgerEntry_createdById_fkey" FOREIGN KEY ("createdById") REFERENCES "User"("id") ON DELETE RESTRICT ON UPDATE CASCADE;
ALTER TABLE "FinanceLedgerEntry" ADD CONSTRAINT "FinanceLedgerEntry_postedById_fkey" FOREIGN KEY ("postedById") REFERENCES "User"("id") ON DELETE SET NULL ON UPDATE CASCADE;
