-- The account providers pay cash commission into, set by a super admin in the portal (client, 29 Dec 2026).
-- One row only.
CREATE TABLE "commission_bank_account" (
    "id" INTEGER NOT NULL DEFAULT 1 CHECK ("id" = 1),
    "bank_name" VARCHAR(80) NOT NULL,
    "account_number" VARCHAR(10) NOT NULL CHECK ("account_number" ~ '^[0-9]{10}$'),
    "account_name" VARCHAR(100) NOT NULL,
    "updated_by" UUID NOT NULL,
    "updated_at" TIMESTAMPTZ NOT NULL,
    CONSTRAINT "commission_bank_account_pkey" PRIMARY KEY ("id")
);
