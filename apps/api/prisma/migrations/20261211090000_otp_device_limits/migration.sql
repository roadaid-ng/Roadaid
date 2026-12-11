-- Sign-in codes are also counted per app install and across the whole app (client decision 11 Dec 2026).
ALTER TABLE "otp_codes" ADD COLUMN "device_id" VARCHAR(64);
CREATE INDEX "otp_codes_device_id_created_at_idx" ON "otp_codes"("device_id", "created_at");
CREATE INDEX "otp_codes_created_at_idx" ON "otp_codes"("created_at");
