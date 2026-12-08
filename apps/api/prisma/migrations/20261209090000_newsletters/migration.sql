-- Push newsletters (client, 8-9 Dec 2026): opt-in consent per user and a record of each send.
ALTER TABLE "users" ADD COLUMN "marketing_opt_in" BOOLEAN NOT NULL DEFAULT false;
ALTER TABLE "users" ADD COLUMN "marketing_opt_in_at" TIMESTAMPTZ;

CREATE TYPE "NewsletterAudience" AS ENUM ('CUSTOMERS', 'PROVIDERS', 'EVERYONE');

CREATE TABLE "newsletters" (
    "id" UUID NOT NULL,
    "title" VARCHAR(65) NOT NULL,
    "body" VARCHAR(240) NOT NULL,
    "audience" "NewsletterAudience" NOT NULL,
    "status" VARCHAR(20) NOT NULL DEFAULT 'SENDING',
    "recipient_count" INTEGER NOT NULL DEFAULT 0,
    "sent_by" UUID NOT NULL,
    "created_at" TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    "completed_at" TIMESTAMPTZ,
    CONSTRAINT "newsletters_pkey" PRIMARY KEY ("id")
);
CREATE INDEX "newsletters_created_at_idx" ON "newsletters"("created_at");
