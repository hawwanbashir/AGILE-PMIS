-- Add beneficiary registration fields required by the staging application.
-- Existing records receive safe defaults; optional sensitive fields remain NULL.
ALTER TABLE "Beneficiary"
  ADD COLUMN IF NOT EXISTS "beneficiaryCategory" TEXT NOT NULL DEFAULT 'GENERAL',
  ADD COLUMN IF NOT EXISTS "nin" TEXT,
  ADD COLUMN IF NOT EXISTS "entryPoint" TEXT,
  ADD COLUMN IF NOT EXISTS "maritalStatus" TEXT NOT NULL DEFAULT 'UNSPECIFIED',
  ADD COLUMN IF NOT EXISTS "photoData" TEXT;
