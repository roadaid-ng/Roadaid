-- Manual review checklist (location, equipment, phone call) recorded before a provider is approved.
ALTER TABLE "provider_profiles" ADD COLUMN "review_checks" JSONB NOT NULL DEFAULT '{}'::jsonb;
