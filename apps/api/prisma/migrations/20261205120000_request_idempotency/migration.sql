ALTER TABLE "service_requests" ADD COLUMN "idempotency_key" VARCHAR(100);

CREATE UNIQUE INDEX "service_requests_customer_id_idempotency_key_key"
  ON "service_requests"("customer_id", "idempotency_key");
