-- Cash commission is repaid by bank transfer and recorded by Finance (client, 8 Dec 2026: no payment gateway).
CREATE TABLE "commission_payments" (
    "id" UUID NOT NULL,
    "provider_id" UUID NOT NULL,
    "amount_kobo" BIGINT NOT NULL CHECK ("amount_kobo" > 0),
    "bank_reference" VARCHAR(100) NOT NULL,
    "recorded_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "commission_payments_pkey" PRIMARY KEY ("id")
);
CREATE UNIQUE INDEX "commission_payments_bank_reference_key" ON "commission_payments"("bank_reference");
CREATE INDEX "commission_payments_provider_id_created_at_idx" ON "commission_payments"("provider_id", "created_at");
