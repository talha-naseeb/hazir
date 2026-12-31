-- AlterTable: link Membership and Invite directly to Department.id
ALTER TABLE "Membership"
  ADD COLUMN IF NOT EXISTS "departmentId" TEXT;

ALTER TABLE "Invite"
  ADD COLUMN IF NOT EXISTS "departmentId" TEXT;

CREATE INDEX IF NOT EXISTS "Membership_departmentId_idx" ON "Membership"("departmentId");

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Membership_departmentId_fkey'
  ) THEN
    ALTER TABLE "Membership"
      ADD CONSTRAINT "Membership_departmentId_fkey"
      FOREIGN KEY ("departmentId") REFERENCES "Department"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;

  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'Invite_departmentId_fkey'
  ) THEN
    ALTER TABLE "Invite"
      ADD CONSTRAINT "Invite_departmentId_fkey"
      FOREIGN KEY ("departmentId") REFERENCES "Department"("id")
      ON DELETE SET NULL ON UPDATE CASCADE;
  END IF;
END $$;
