-- AlterTable: store hashed temporary password and verification attempt counter on Invite
-- for two-step employee activation (verify temporary password -> set new password).
ALTER TABLE "Invite"
  ADD COLUMN IF NOT EXISTS "temporaryPasswordHash" TEXT,
  ADD COLUMN IF NOT EXISTS "failedVerifyAttempts" INTEGER NOT NULL DEFAULT 0;
