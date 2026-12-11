-- Website waitlist (client, 11 Dec 2026): a WhatsApp number and a city RoadAid does not serve yet.
-- The city is text from WAITLIST_CITIES in packages/shared, so the list can change without a migration.
CREATE TABLE "waitlist_entries" (
    "id" UUID NOT NULL,
    "phone" VARCHAR(20) NOT NULL,
    "city" VARCHAR(40) NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "waitlist_entries_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "waitlist_entries_phone_city_key" ON "waitlist_entries"("phone", "city");
CREATE INDEX "waitlist_entries_city_created_at_idx" ON "waitlist_entries"("city", "created_at");
CREATE INDEX "waitlist_entries_created_at_idx" ON "waitlist_entries"("created_at");
