-- A refresh that replaces a token records when, so a concurrent refresh with the same token moments later
-- (app screens and background location task, or a response lost during a restart) is not treated as theft.
ALTER TABLE "refresh_tokens" ADD COLUMN "rotated_at" TIMESTAMPTZ;
