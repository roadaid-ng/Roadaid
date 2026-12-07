-- PIN sign-in: the SMS code is needed once per phone (and to reset a forgotten PIN); afterwards a 6-digit PIN signs in.
ALTER TABLE "users" ADD COLUMN "pin_hash" VARCHAR(255);
ALTER TABLE "users" ADD COLUMN "pin_set_at" TIMESTAMPTZ;
ALTER TABLE "users" ADD COLUMN "pin_failed_attempts" INTEGER NOT NULL DEFAULT 0;

CREATE TABLE "trusted_devices" (
    "id" UUID NOT NULL,
    "user_id" UUID NOT NULL,
    "key_hash" VARCHAR(64) NOT NULL,
    "device_info" VARCHAR(255),
    "last_used_at" TIMESTAMPTZ,
    "revoked_at" TIMESTAMPTZ,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "trusted_devices_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "trusted_devices_key_hash_key" ON "trusted_devices"("key_hash");
CREATE INDEX "trusted_devices_user_id_idx" ON "trusted_devices"("user_id");
ALTER TABLE "trusted_devices" ADD CONSTRAINT "trusted_devices_user_id_fkey" FOREIGN KEY ("user_id") REFERENCES "users"("id") ON DELETE CASCADE ON UPDATE CASCADE;
