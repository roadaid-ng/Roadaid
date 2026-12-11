# RoadAid Operations Runbook

## Service checks

1. Check process/container health: `docker compose -f infrastructure/docker-compose.prod.yml ps`.
2. Check liveness: `GET /health`.
3. Check readiness: `GET /ready`.
4. Confirm PostgreSQL accepts queries and Redis returns `PONG`.
5. Check structured API logs, queue failures, error rate and Sentry before restarting anything.

## Production deployment

For first-time account, Droplet, DNS, Google Maps, storage and EAS setup, follow `docs/DEPLOYMENT.md`. The steps below are the operator's release checklist after that baseline exists.

1. Tag the known-good release and record its image digests.
2. Back up PostgreSQL and verify the resulting gzip file is non-empty.
3. Confirm `.env.production` contains unique secrets, production Termii/Paystack values, `CORS_ORIGINS`, and no development OTP code.
4. Build immutable API/admin images.
5. Let the Compose `migrate` service run `prisma migrate deploy` once against the production database; never seed on an ordinary restart.
6. Start PostgreSQL/Redis, complete migration, then API/admin and finally Caddy.
7. Verify `/health`, `/ready`, admin login, one OTP request, one quote and a non-charging smoke request.
8. Monitor API errors, BullMQ failures, Redis memory and PostgreSQL connections for at least 15 minutes.

## Rate limits (429 RATE_LIMITED)

- Limits and reasons: `apps/api/src/common/throttling/rate-limits.ts` and `docs/DECISIONS.md` item 18. Counters are in memory, so restarting the API clears them.
- **After any change of proxy or host, check the client IP the API sees.** With the wrong `TRUST_PROXY_HOPS`, every user shares the proxy's address and the per-IP limits (20 code checks or PIN sign-ins per 10 minutes) apply to everyone at once. Caddy in front of the API is one hop (`TRUST_PROXY_HOPS=1`). On another host (e.g. Render) count the proxies that add `X-Forwarded-For` and set it to that number. Too high lets clients fake their address.
- Quick check: the `X-RateLimit-Remaining-ip` header on `POST /v1/auth/pin/login` should count down only for your own attempts; if it is already low on a fresh network, the API is seeing one shared address.
- SMS codes go only to Nigerian mobile numbers and are limited to 3 per phone number and 3 per app install in any 24 hours (`OTP_MAX_PER_NUMBER_PER_DAY`, `OTP_MAX_PER_DEVICE_PER_DAY`), 30 code requests per client address per hour, and 600 codes in 24 hours to **numbers with no RoadAid account** (`OTP_MAX_PER_DAY_TOTAL`). Numbers that already have an account are never stopped by the 600 ceiling.
- **"Sign-in codes to new numbers reached half the daily ceiling"** in the API logs is the early warning (logged once, at 300). Check Termii's delivery report for many unknown numbers.
- **"Sign-in code ceiling reached" in the API logs** means 600 codes went to new numbers in 24 hours and new sign-ups are paused; existing customers and providers still get codes. Many unknown numbers in Termii means abuse, so leave the pause until it clears. If it is real growth, raise `OTP_MAX_PER_DAY_TOTAL` and restart the API. A customer who calls support because they ran out: tell them the time in the app message, or temporarily raise the setting and restart the API.

## Pickup PIN key (`REQUEST_SECRET_KEY`)

- Set it **once** on each server, to the **current** `JWT_ACCESS_SECRET` value, then restart the API. Existing pickup PINs keep working, and from then on `JWT_ACCESS_SECRET` can be rotated (e.g. after a leak) without touching PINs. The API logs a warning at start-up while it is unset in production.
- Never change `REQUEST_SECRET_KEY` itself while requests are open: their PINs would stop verifying. If it happens anyway, customers see no PIN (instead of an error), the log says "Pickup PIN … could not be decrypted", and Ops must help the responder confirm the handoff.

## Rollback

1. Stop new deployments; do not reverse a database migration blindly.
2. Select the last known-good image tag recorded before deployment.
3. If the migration is backward-compatible, redeploy the previous API/admin images.
4. If data restoration is required, place RoadAid in maintenance, take a forensic backup, then follow the restore procedure below.
5. Verify health, authentication, dispatch, payment status and ledger totals.
6. Record the incident, release tag, timestamps and affected request codes.

## Backup and restore

Run nightly backups with `infrastructure/scripts/backup.sh`; retain 14 days and copy backups to client-owned S3-compatible storage. Override `POSTGRES_CONTAINER`, `POSTGRES_USER` and `POSTGRES_DB` when the deployment names differ. Test a restore monthly.

Restore drill:

1. Create an isolated PostgreSQL database/container.
2. Verify the target variables, then run `CONFIRM_RESTORE=RESTORE infrastructure/scripts/restore.sh <backup.sql.gz>` against the isolated target.
3. Apply no new writes to production during an actual recovery.
4. Confirm row counts, mandatory partial indexes, recent request events, payments and ledger totals.
5. Point a staging API at the restored database and run health plus journey smoke tests.
6. Promote only after Operations and Finance reconcile the restore point.

## Dispatch stuck

1. Locate the request in admin and read its event timeline.
2. Confirm Redis is reachable and both `dispatch-next` and `offer-expire` workers are running.
3. Check for a pending offer and compare `expires_at` with server time.
4. Check the provider profile's availability and `current_request_id`.
5. Confirm the three mandatory partial unique indexes exist.
6. Allow the 15-second sweeper to recover expired/orphaned state.
7. If the request is `ESCALATED`, use audited re-dispatch or manual assignment; never edit request/provider rows directly.
8. If recovery fails, capture request code, request events, offer rows, provider IDs and queue logs before restarting the API.

## Payment incident

1. Never mark a request paid from a customer screenshot alone.
2. Verify the Paystack reference server-side and confirm NGN plus exact kobo amount.
3. Check `webhook_events` before replaying; duplicate event IDs must not write another ledger entry.
4. Use the audited Finance manual-payment/refund controls only after independent confirmation.
5. Reconcile `CUSTOMER_PAYMENT`, `PLATFORM_COMMISSION`, `PROVIDER_EARNING`, `REFUND` and `PAYOUT` entries.

## Secret rotation

- JWT secrets: deploy new secrets during a planned forced-sign-in window; existing access tokens will become invalid.
- Paystack/Termii/S3/FCM: rotate in the provider console, update the secret store, redeploy, verify, then revoke the old credential.
- Admin bootstrap password: use it only for initial provisioning, then replace it and restrict access.
- Never place secrets in Git, screenshots, issue trackers or mobile `EXPO_PUBLIC_*` variables.

## Redis or database outage

- Redis outage: new dispatch timers cannot be trusted. Keep requests visible, restore Redis/AOF, then let the sweeper reconcile. Do not simulate acceptance manually in SQL.
- PostgreSQL outage: stop mutations, restore connectivity, verify readiness, then inspect requests created immediately before the outage.
- Notify users only of confirmed state; do not present stale provider coordinates as live.
