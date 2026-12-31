-- CreateTable: audit & idempotency ledger for bulk CSV employee imports.
CREATE TABLE IF NOT EXISTS "EmployeeImport" (
  "id" TEXT NOT NULL,
  "workspaceId" TEXT NOT NULL,
  "actorUserId" TEXT NOT NULL,
  "idempotencyKey" TEXT,
  "fileHash" TEXT NOT NULL,
  "duplicateMode" TEXT NOT NULL DEFAULT 'skip',
  "totalRows" INTEGER NOT NULL DEFAULT 0,
  "createdCount" INTEGER NOT NULL DEFAULT 0,
  "updatedCount" INTEGER NOT NULL DEFAULT 0,
  "alreadyExistingCount" INTEGER NOT NULL DEFAULT 0,
  "skippedCount" INTEGER NOT NULL DEFAULT 0,
  "errorCount" INTEGER NOT NULL DEFAULT 0,
  "emailsQueued" INTEGER NOT NULL DEFAULT 0,
  "createdAt" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,

  CONSTRAINT "EmployeeImport_pkey" PRIMARY KEY ("id")
);

CREATE UNIQUE INDEX IF NOT EXISTS "EmployeeImport_idempotencyKey_key" ON "EmployeeImport"("idempotencyKey");
CREATE INDEX IF NOT EXISTS "EmployeeImport_workspaceId_createdAt_idx" ON "EmployeeImport"("workspaceId", "createdAt");
