-- AlterTable
ALTER TABLE "EmployeeDocument"
  ALTER COLUMN "fileUrl" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "storageKey" TEXT,
  ADD COLUMN IF NOT EXISTS "mimeType" TEXT,
  ADD COLUMN IF NOT EXISTS "fileSizeBytes" INTEGER;

-- AlterTable
ALTER TABLE "ReimbursementClaim"
  ALTER COLUMN "receiptUrl" DROP NOT NULL,
  ADD COLUMN IF NOT EXISTS "receiptStorageKey" TEXT,
  ADD COLUMN IF NOT EXISTS "receiptMimeType" TEXT,
  ADD COLUMN IF NOT EXISTS "receiptFileSizeBytes" INTEGER;

-- CreateIndex
CREATE INDEX IF NOT EXISTS "EmployeeDocument_storageKey_idx" ON "EmployeeDocument"("storageKey");
CREATE INDEX IF NOT EXISTS "ReimbursementClaim_receiptStorageKey_idx" ON "ReimbursementClaim"("receiptStorageKey");
