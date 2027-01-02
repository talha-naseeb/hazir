-- Additive migration: per-workspace feature overrides managed by the Hazir Platform Owner panel.
ALTER TABLE "Subscription" ADD COLUMN IF NOT EXISTS "featureOverridesJson" JSONB;
