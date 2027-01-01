-- When the sweeper (not the provider) took an online provider offline for lack of a location. Their next location
-- puts them back online (client, 1 Jan 2027). Any change the provider makes themselves clears it.
ALTER TABLE "provider_profiles" ADD COLUMN "auto_offline_at" TIMESTAMPTZ;
