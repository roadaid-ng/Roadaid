# RoadAid — QA Recon: Architecture Map & Edge-Case Catalog

Phase 1–2 of the deep QA pass (10 Dec 2026). Nothing has been changed in code yet.
Baseline: `apps/api` Jest suite — **25 suites / 182 tests pass** (all Prisma/Redis mocked).
Docker is not running on this machine, so the Testcontainers/live suites (`dispatch-concurrency.live.ts`, `e2e-journey.ts`) cannot run yet.

Legend for the "Pre-verdict" column (before Phase 3 testing):
- **LIKELY BUG** — read the code path end to end, failure is concrete
- **SUSPECTED** — plausible, needs a test or a device to confirm
- **OK?** — looks handled; will be proven with a test, not assumed

---

## 1. Architecture map

```
                    ┌──────────────── Mobile (Expo, one app: Customer + Provider modes) ────────────────┐
                    │ api/client.ts  SecureStore tokens, single-flight refresh, sign-out epoch           │
                    │ provider/locationTask.ts  bg task → POST /provider/location/batch (≤200 buffered)  │
                    │ provider/useProviderLocation.ts  heartbeat 30 s, goOnline/goOffline                │
                    │ customer/useCustomerRequests.ts  resync on AppState=active, socket join:request    │
                    └───────────────┬─────────────────────────────────────────────┬─────────────────────┘
                         REST /v1 (JWT Bearer)                        Socket.IO (auth.token JWT)
┌──────────────────┐                │                                             │
│ admin-web (Next) │── REST /v1 ────┤                                             │
│ localStorage JWT │── Socket.IO ───┼─────────────────────────────────────────────┤
└──────────────────┘                ▼                                             ▼
                    ┌──────────────────────────── apps/api (NestJS, single process) ─────────────────────┐
                    │ Guards: JwtAuthGuard (DB status check per request) → RolesGuard → AdminRolesGuard  │
                    │ Pipes: ZodValidationPipe (shared schemas)   Filter: HttpExceptionFilter            │
                    │                                                                                    │
                    │ auth/        OTP (argon2, 3/10 min/phone), PIN + trusted device, refresh rotation  │
                    │ requests/    create (customer row lock, idempotency key) → DispatchService.start   │
                    │              RequestStateService.transition / cancel  (FOR UPDATE + events)        │
                    │ dispatch/    dispatchNext (FOR UPDATE, SKIP LOCKED, ETA via Maps in-tx),           │
                    │              expireOffer, respond, cancelAcceptedJob, redispatch, manualAssign,    │
                    │              sweep() every 15 s (setInterval)                                      │
                    │ providers/   onboarding, documents (magic bytes), availability, location ingest    │
                    │ payments/    Paystack init/webhook (HMAC-512), cash collect, manual paid, refund   │
                    │ wallet/      ledger-derived balance, payouts, cash-commission debt & settlements   │
                    │ realtime/    rooms user:{id}, request:{id}, admin                                  │
                    │ notifications/ inbox + Expo push; newsletters (advisory lock, 7-day gap)           │
                    │ storage/     local (HMAC-signed 5-min URL) | supabase | s3                         │
                    │ admin/       review, settings, requests ops, users, reports — AuditService         │
                    └──────────┬───────────────────────┬──────────────────────┬──────────────────────────┘
                               ▼                       ▼                      ▼
                     Postgres 16 + PostGIS      Redis 7 / BullMQ       External: Google Routes/Geocode,
                     partial unique indexes     dispatch-next,         Termii SMS, Paystack, Expo push,
                     (one active job/provider,  offer-expire           Supabase storage
                      one pending offer/req &
                      per provider)
```

### Auth boundaries
| Boundary | Mechanism | Where |
|---|---|---|
| Public | `@Public()` | otp/request, otp/verify, pin/login, refresh, logout, admin/auth/login, webhooks/paystack, storage/file?token, public share `/r/:token`, health |
| Signed in | `JwtAuthGuard` — verifies JWT **and** re-reads user status every request | everything else |
| Role | `RolesGuard` (CUSTOMER/PROVIDER/ADMIN), `AdminRolesGuard` (SUPER_ADMIN/OPERATIONS/FINANCE) | controllers |
| Ownership | service-level `where: { customerId }` / `provider_id = $me` | requests, dispatch, payments, notifications, vehicles |
| Socket | JWT checked **once at connect**; `join:request` checks ownership | `realtime.gateway.ts` |

### State machines
- **Request** (`request-state.service.ts:9`): REQUESTED→SEARCHING→ASSIGNED→EN_ROUTE→ARRIVED→IN_PROGRESS→COMPLETED; SEARCHING⇄ESCALATED; any non-terminal→CANCELLED. Bypassed (direct writes) in `dispatch.service.ts` for SEARCHING/ASSIGNED/ESCALATED and provider-cancel-returns-to-SEARCHING.
- **Offer**: PENDING→ACCEPTED|DECLINED|EXPIRED|CANCELLED.
- **Provider availability**: OFFLINE⇄ONLINE→RESERVED→BUSY→ONLINE/OFFLINE; ⇄UNAVAILABLE; sweeper RESERVED→ONLINE, ONLINE/UNAVAILABLE→OFFLINE after 15 min silence.
- **Onboarding**: DRAFT→SUBMITTED→APPROVED|REJECTED|SUSPENDED.
- **Payment**: NONE→PENDING→PAID|FAILED→REFUNDED. **Payout**: REQUESTED→APPROVED→PAID|REJECTED. **Newsletter**: SENDING→SENT|FAILED. **Support case**: OPEN→IN_PROGRESS→RESOLVED.

### Input surfaces
REST bodies (zod), path params (`:id` cast `::uuid` in raw SQL), query strings (admin filters), headers (`Authorization`, `Idempotency-Key`, `x-paystack-signature`, `user-agent` stored as device_info), multipart uploads, socket handshake `auth.token` + `join:request` payload, Paystack webhook, signed storage token, public share token, env vars, mobile push payloads/deep links, SecureStore buffer.

### Assumptions the code makes
- Single API instance (sweeper `setInterval`, in-memory `lastEtaRefresh` map, inline + queued dispatch).
- `NODE_ENV` is set to `production` in prod (Dockerfile does it); otherwise OTP is fixed `123456`.
- Clocks: server time for offers/expiry ✔; device `recordedAt` accepted within −5 min/+1 min.
- Google Routes answers within 2.5 s — called **inside** the dispatch transaction while row locks are held.
- Rate limiting exists (spec §10 requires `@nestjs/throttler`) — **it is installed but never wired up**.

---

## 2. Edge-case catalog

### A. Auth & abuse (highest real-world impact)

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| A1 | **No rate limiting anywhere.** `@nestjs/throttler` is a dependency but no `ThrottlerModule`/guard is registered. Spec §10 requires global limits + OTP 10/hour/IP, location 1 req/s. | `app.module.ts` | **LIKELY BUG (High)** |
| A2 | **OTP attempt limit bypass by parallel requests.** `verifyOtp` reads `attempts`, runs argon2 (slow), then increments. N concurrent wrong guesses all see `attempts=0` → far more than 5 guesses per code. Combined with A1 there is no ceiling. | `auth.service.ts:115-139` | **LIKELY BUG (High)** |
| A3 | Same check-then-increment race on PIN lockout (`pinFailedAttempts`). Needs a stolen device key too, so lower impact. | `auth.service.ts:233-248` | LIKELY BUG (Med) |
| A4 | **Admin login has no attempt limit or lockout** — unlimited password guessing on `/admin/auth/login`. | `auth.service.ts:294` | **LIKELY BUG (High)** |
| A5 | SMS pumping: 3 OTP/10 min is per phone only; an attacker cycling numbers sends unlimited paid Termii SMS. | `auth.service.ts:40` | LIKELY BUG (Med, cost) |
| A6 | User enumeration: `pin/login` returns `PIN_LOGIN_UNAVAILABLE` vs `ACCOUNT_SUSPENDED` vs `INVALID_PIN`; ordering leaks whether a phone exists & is suspended (only after device check, so limited). | `auth.service.ts:226-233` | SUSPECTED (Low) |
| A7 | Refresh token: within 2-min grace, a rotated token can be exchanged **unlimited times**, each minting a fresh pair (stolen-token window). By design; check it cannot chain beyond 2 min. | `auth.service.ts:361` | OK? (design) |
| A8 | Logout does not remove the device push token → next person signing into that phone, or a signed-out phone, keeps receiving the previous user's pushes until re-registration. | `auth.service.ts:427`, `registerDevice` | SUSPECTED (Med, privacy) |
| A9 | Socket auth checked only at connect; a suspended customer/provider keeps receiving `request.updated` / `provider.location` until reconnect (admins are force-disconnected, others are not). | `realtime.gateway.ts:35` | SUSPECTED (Low) |
| A10 | Refresh with missing/empty/non-string body (`{}`, `{refreshToken: 123}`) → `createHash().update(undefined)` throws TypeError → 500 instead of 401. | `auth.controller.ts:86`, `auth.service.ts:344` | LIKELY BUG (Low) |
| A11 | Phone normalisation: `0803…`, `+234 803…`, `234803…` must map to the same user (otherwise duplicate accounts / bypass of per-phone OTP limit). | `packages/shared/src/schemas.ts:6` | test |
| A12 | Fallback secrets: `pickup-pin.ts` falls back to `'development-request-secret'`, storage to `'fallback_secret_key…'` if env missing; env validation makes JWT secret mandatory, so only reachable in tests. | `pickup-pin.ts:4`, `local-storage.service.ts:44` | OK? |

### B. Dispatch, concurrency & the one-active-job invariant

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| B1 | **Admin manual-assign of a provider who already had an offer this round** (declined, expired, or returned the job) → `INSERT dispatch_offers` violates `UNIQUE(request_id, provider_id, round)` → unhandled P2002 → **500**. Realistic ops path: provider declined, Ops phones them, they agree, Ops clicks "Assign". `eligibleProviders` still lists them. | `dispatch.service.ts:414`, `:386` | **LIKELY BUG (High, ops)** |
| B2 | **Provider dispatched to their own request.** A provider account can request help as a customer (must be offline at create), then go ONLINE; the candidate query never excludes `pp.user_id = sr.customer_id`, and `setAvailability(ONLINE)` doesn't check for an open customer request. | `dispatch.service.ts:109-125`, `providers.service.ts:312` | **LIKELY BUG (Med)** |
| B3 | **ONLINE toggle while RESERVED / paused with a pending offer** sets availability `ONLINE` though an offer is pending → next `dispatchNext` for another request picks them → `uq_provider_one_pending_offer` P2002 → that request's dispatch throws repeatedly until the first offer resolves. | `providers.service.ts:372-376` | **LIKELY BUG (Med)** |
| B4 | **Inline dispatch failure surfaces as an error for an action that already committed.** `triggerNext` awaits `dispatchNext` inline; any throw (Maps, P2002 from B3, "reserved concurrently") makes `POST /requests`, offer decline, provider cancel, search-again return 5xx/409 although the DB change succeeded → client retries/confusion. | `dispatch.service.ts:86-94` | **LIKELY BUG (Med)** |
| B5 | Manual assign cancels the request's PENDING offer but leaves that provider `RESERVED` (sweeper fixes in ≤15 s) and never emits `offer.cancelled` → provider's offer modal stays up; their accept then 409s. | `dispatch.service.ts:413` | LIKELY BUG (Low) |
| B6 | Google Routes call (≤2.5 s) runs **inside** the dispatch transaction holding `FOR UPDATE` on the request and SKIP-LOCKED provider rows → under load, concurrent dispatchers skip those providers → spurious `retry`/escalation. | `dispatch.service.ts:143` | SUSPECTED (Med, perf) |
| B7 | Two providers accept simultaneously → exactly one wins. | `dispatch.service.ts:191` | OK? (live test exists, needs Docker) |
| B8 | Same provider accepts two offers concurrently. Impossible by `uq_provider_one_pending_offer` unless B3 happens first. | — | OK? |
| B9 | Offer accepted at `expires_at` ± few ms: server uses `<=`; expiry job +1 s; sweeper −3 s. Boundary test. | `dispatch.service.ts:195` | test |
| B10 | Customer cancels while provider is mid-accept → one of them gets 409, never both succeed. | `request-state.service.ts:68`, `respond` | OK? |
| B11 | Scheduled request activation when Redis lost: sweeper picks `REQUESTED` with `scheduled_for <= now`. | `dispatch.service.ts:350` | OK? |
| B12 | Sweeper forces ONLINE/UNAVAILABLE providers OFFLINE after 15 min but emits no `provider.availability` → admin map and provider app show stale state. | `dispatch.service.ts:359` | LIKELY BUG (Low) |
| B13 | Provider cancels **after IN_PROGRESS with cash already collected** → request back to SEARCHING with `payment_status=PAID`; provider 1 keeps the cash and owes commission; provider 2 can't collect or is credited nothing. | `dispatch.service.ts:328-347`, `payments.service.ts:147` | **NEEDS DECISION (High, money)** |
| B14 | `max_offers` reached exactly at `offers_made_count == maxOffers` → escalate (off-by-one check). | `dispatch.service.ts:108` | test |
| B15 | Dispatch settings changed mid-search (radius shrink, timeout) — current offer keeps old expiry; fine but verify. | admin settings | test |

### C. Payments, ledger & money

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| C1 | **Late success of an older Paystack payment.** Payment A fails/abandoned → customer retries with B (paid). Customer later completes A's still-valid checkout → webhook → A marked PAID → **second CUSTOMER_PAYMENT + PLATFORM_COMMISSION ledger rows**; no refund-due flag. Same if admin marked the request paid manually first. | `payments.service.ts:194-240` | LIKELY BUG (Med; online payments are off by default) |
| C2 | `verifyAndMarkPaid` re-reads payment status without a row lock → two concurrent callers can both write ledger rows. Only one caller path today (webhook, deduped by event id). | `payments.service.ts:219` | SUSPECTED (Low) |
| C3 | Admin "mark paid" on a **CASH** request writes an un-scoped `PLATFORM_COMMISSION` → provider holds the cash but is never charged commission (commission leak). Also allowed on CANCELLED / SEARCHING requests. | `payments.service.ts:247` | **NEEDS DECISION (Med)** |
| C4 | Refund after provider earning was credited — provider keeps the earning; refund only debits platform side. | `payments.service.ts:273` | NEEDS DECISION |
| C5 | Webhook with valid signature but malformed JSON → `JSON.parse` throws → 500 (Paystack retries forever). | `payments.service.ts:181` | LIKELY BUG (Low) |
| C6 | Webhook raw body absent (`rawBody` undefined) → falls back to `JSON.stringify(body)` which will not match the HMAC → 401. Confirm rawBody is always set for that route. | `payments.controller.ts:310` | test |
| C7 | Kobo arithmetic: FUEL commission on delivery fee only; min-price path; towing km rounding `(perKm*m+999)/1000` (ceil). Verify reconciles to the kobo and price > MAX_SAFE_INTEGER guard. | `pricing.service.ts`, `commercial-split.ts` | OK? (tests exist; add boundary cases) |
| C8 | Payout approved, then new cash-commission debt arrives before "mark paid" → PAYOUT drives balance negative (balance not re-checked at mark-paid). | `wallet.service.ts:183` | SUSPECTED (Low) |
| C9 | Commission settlement: amount > owed, 0, duplicate bank reference, concurrent recordings for same provider (row lock present). | `wallet.service.ts:74` | OK? |
| C10 | `Number(amountKobo)/100` in notification copy — display only, but truncates kobo. | `payments.service.ts:163` | OK (display) |

### D. Data exposure / IDOR / PII

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| D1 | **Realtime `request.updated` sends the full DB row** — including `pickupPinHash`, `pickupPinEncrypted` and `shareToken` — to the request room (assigned provider can join) and to admins. Spec §8.2.12: realtime payloads must never expose PIN verifier/encrypted value. | `request-state.service.ts:64,87`, `dispatch.service.ts:215,420` | **LIKELY BUG (Med)** |
| D2 | **Provider phone returned after completion.** `GET /requests` / `GET /requests/:id` always include `provider.phone`; spec §10 says the API stops returning it once the request is no longer active. | `requests.service.ts:162,181` | **LIKELY BUG (Med, spec/PII)** |
| D3 | Customer sees internal `events` (OFFER_SENT/DECLINED payloads with the **IDs of other providers** who were offered/declined). | `requests.service.ts:172` | LIKELY BUG (Low) |
| D4 | A provider who returns a job stays in socket room `request:{id}` → keeps receiving the **next** provider's live location and request updates. Room membership is never revoked. | `realtime.gateway.ts:73` | LIKELY BUG (Low-Med) |
| D5 | Customer history `GET /requests` is unbounded (no pagination, includes all events) — spec says paginated. | `requests.service.ts:157` | LIKELY BUG (Low, perf) |
| D6 | IDOR sweep: vehicles, notifications read/mark, support cases, payments status, documents delete, job status/cash collect with someone else's id. | multiple | test (existing provider-authorization.spec covers part) |
| D7 | Public share projection must not leak phone/PIN/payment; share token guessability (32 hex = 128 bit ✔). | `public-requests.controller.ts` | OK? |
| D8 | Upload: extension taken from `originalname` (e.g. `x.html` with JPEG magic) — stored as `.html`; served with token's MIME + nosniff, so low risk. Size ≤ 8 MB enforced? | `local-storage.service.ts:22` | test |

### E. Input validation

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| E1 | Pickup PIN has **no attempt limit** — an assigned provider can brute-force 10,000 PINs (made trivial by A1) and mark ARRIVED without meeting the customer. | `dispatch.service.ts:307` | **LIKELY BUG (Med)** |
| E2 | Unbounded strings: `pickup.address`, `pickup.note`, vehicle make/model/plate, cancel reason, decline reason — no `.max()`; 100 KB express default is the only ceiling (stored + pushed into notifications/admin UI). | `schemas.ts:47-50,66,103,158` | LIKELY BUG (Low) |
| E3 | `towingFreeKm` accepts a float (fine) and negative zero; pricing settings accept huge ints → MAX_SAFE_INTEGER guard. | `schemas.ts:119-123` | test |
| E4 | Location: accuracy unbounded (stored, flagged >200 ✔); `recordedAt` at exactly −5 min / +60 s boundary; batch rejects **entire** batch if one point is out of window (client buffer may contain a just-expired point → whole flush 400s, retried). | `providers.service.ts:387,428` | SUSPECTED (Low-Med) |
| E5 | Non-UUID `:id` path params go into `::uuid` casts → Postgres error 22P02 → 500 instead of 404. | everywhere raw SQL with `::uuid` | LIKELY BUG (Low) |
| E6 | Idempotency-Key format, reuse with **different body** returns the first request silently (acceptable), key from another customer (scoped ✔). | `requests.service.ts:27` | OK? |
| E7 | `scheduledFor` exactly 30 min / 30 days, DST-free zone (Africa/Lagos has no DST ✔), invalid date string → `NaN` comparisons. | `requests.service.ts:37` | test |

### F. Network / failure

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| F1 | Redis down: enqueue fails → inline dispatch still runs ✔; expiry job never queued → sweeper expires offers (≤18 s late) ✔. | `dispatch.service.ts` | OK? |
| F2 | Termii 5xx/timeout → OTP row deleted, 503 ✔; timeout length? | `termii-sms.provider.ts` | test |
| F3 | Google Routes 5xx/timeout → straight-line fallback ✔ (2.5 s budget). Towing **quote** when Routes is down → does pricing fail closed? | `maps.service.ts`, `pricing.service.ts:42` | test |
| F4 | Expo push `DeviceNotRegistered` → token removed? | `notifications.service.ts` | test |
| F5 | Paystack verify fails mid-webhook → webhook_events row deleted so retry works ✔. | `payments.service.ts:188` | OK? |

### G. Mobile app (needs devices — will provide repro steps)

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| G1 | Location buffer of up to 200 points stored as one **SecureStore** value (~25 KB). Android SecureStore historically warns/fails above 2 KB → buffered points may be silently lost offline. | `provider/locationTask.ts:15` | SUSPECTED (Med) |
| G2 | App killed during active job → tracking stops (documented); customer sees "connection lost" ✔. | spec §9.1 | device |
| G3 | Offer push received while app killed; tapping opens offer after expiry → shows 409 gracefully? | `ProviderCommandCenter.tsx` | device |
| G4 | Permission revoked while online → heartbeat fails silently (catch {}); provider becomes stale and excluded with no UI cue? | `useProviderLocation.ts:115` | SUSPECTED (Low) |
| G5 | Clock skew on device (hours off): offer countdown uses `serverNow` ✔; location `recordedAt` from device → every point rejected `INVALID_LOCATION_TIME` → provider can never go online. | `useProviderLocation.ts`, `providers.service.ts:387` | **SUSPECTED (Med)** |
| G6 | Double-tap on "Request help" → idempotency key reused? | `useCustomerRequests.ts` | test |
| G7 | Refresh while signing out; two tabs (bg task + UI) refreshing — handled with epoch & grace ✔. | `api/client.ts` | OK? |

### H. Admin web

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| H1 | Tokens in `localStorage` → any XSS = admin takeover. Check for `dangerouslySetInnerHTML` / unescaped provider-supplied strings (business name, notes, review text). | `admin/page.tsx:73` | test |
| H2 | Role-gated menus are UI only; server `AdminRolesGuard` on every admin route? (e.g. FINANCE calling provider approve). | `admin.controller.ts` | test |
| H3 | CSV export of provider/customer-supplied strings → CSV/formula injection (`=HYPERLINK(...)` in a name). | admin reports | SUSPECTED (Low) |

### I. Data & DB

| ID | Edge case | Touches | Pre-verdict |
|---|---|---|---|
| I1 | Migrations apply cleanly from empty DB; partial unique indexes present. | `prisma/migrations` | needs Docker |
| I2 | Deleted account (phone erased) → old trusted devices / refresh tokens / device tokens gone; re-registering same phone creates a fresh user. | `account-deletion.service.ts` | test |
| I3 | Location history retention job (30 days) — exists? | spec §5.2 | test |

---

## 3. Proposed Phase 3 plan (pending approval)

1. **Unit-level tests (run now, no Docker):** A2, A3, A10, B1, B2, B3, B4, B5, C1, C5, D1, D2, E1, E5 — written against the existing mocked-Prisma style, failing first.
2. **Live tests (need Docker Desktop running):** B6–B9, B14, I1, the existing 50×20 concurrency run, E2E journey.
3. **Device checklist** for G1–G5 with exact repro steps.

### Fixes I'd make without further sign-off (small, scoped)
A2/A3 atomic attempt reservation · A10 · B1 (reuse/upsert the existing offer row or a clear 409) · B2 exclude own request + block ONLINE with an open customer request · B3 keep RESERVED when a pending offer exists · B4 log-and-continue on inline dispatch failure (queue + sweeper are the durable path) · B5 release provider + emit `offer.cancelled` · D1 strip secrets in `emitRequestUpdated` · D2 hide provider phone outside active statuses · D4 drop provider from room on return · E1 pickup PIN attempt cap · E5 uuid param validation → 404 · C5 bad JSON → 400.

### Needs your decision (architectural / business rules)
- **A1/A4/A5 rate limiting** — wiring `ThrottlerModule` globally touches every route and needs `trust proxy` behind Caddy. Recommend: global 60/min/IP, OTP 10/hour/IP, admin login 5/15 min/IP+email, location 1/s/provider. In-memory store is fine for the single instance.
- **B13** — should a provider be allowed to cancel after cash is collected / after IN_PROGRESS? (Recommend: block once `payment_status=PAID` or `IN_PROGRESS`; Ops cancels instead.)
- **C1** — late duplicate online payment: mark PAID but flag "refund due" without second revenue ledger rows?
- **C3** — admin mark-paid on CASH requests: forbid, or charge the commission to the provider?
- **C4** — refund after provider earning: claw back the earning?

---

## 4. Phase 3–5 results (10 Dec 2026)

Every fixed item has a test that **failed before the fix and passes after it** (`apps/api/test/qa-hardening.spec.ts`, plus `apps/api/test/auth.spec.ts` → "QA hardening"). Workspace `pnpm lint && pnpm typecheck && pnpm test`: **PASS**. API 182 → **212 tests**, shared 6/6.

### Summary table

| ID | Layer | Category | Severity | Status | Where |
|---|---|---|---|---|---|
| A2 | API | Auth / brute force | High | **Fixed** | `auth.service.ts` `verifyOtp` |
| A3 | API | Auth / brute force | Med | **Fixed** | `auth.service.ts` `pinLogin` |
| A10 | API | Input validation | Low | **Fixed** | `auth.service.ts` `refreshToken`, `logout` |
| B1 | API | Dispatch / ops | High | **Fixed** | `dispatch.service.ts` `manualAssign` |
| B2 | API | Dispatch / invariant | Med | **Fixed** | `dispatch.service.ts` candidate SQL ×3, `providers.service.ts` `setAvailability` |
| B3 | API | Concurrency / state | Med | **Fixed** | `providers.service.ts` `setAvailability` |
| B4 | API | Partial failure | Med | **Fixed** | `dispatch.service.ts` `triggerNext` |
| B5 | API | State cleanup | Low | **Fixed** | `dispatch.service.ts` `manualAssign` |
| D1 | API realtime | PII / secrets | Med | **Fixed** | `realtime.gateway.ts` `emitRequestUpdated` |
| D2 | API | PII (spec §10) | Med | **Fixed** | `requests.service.ts` `withoutInactiveProviderPhone` |
| D4 | API realtime | Authz / leakage | Low-Med | **Fixed** | `realtime.gateway.ts` `removeFromRequestRoom`, `cancelAcceptedJob` |
| E1 | API | Brute force | Med | **Fixed** | `dispatch.service.ts` `checkPickupPin` |
| E5 | API | Error handling | Low | **Fixed** | `http-exception.filter.ts` |
| C5 | API | Webhook input | Low | **Fixed** | `payments.service.ts` `handlePaystack` |
| A1/A4/A5 | API | Rate limiting | High | **Fixed (11 Dec)** | `common/throttling/rate-limits.ts`, `app-throttler.guard.ts`, `test/rate-limits.spec.ts` |
| B13 | API | Money / state | High | **Needs decision** | `cancelAcceptedJob` after cash collected |
| C1 | API | Money / idempotency | Med | **Needs decision** | `verifyAndMarkPaid` late duplicate payment |
| C3 | API | Money | Med | **Needs decision** | `markPaidManually` on CASH requests |
| C4 | API | Money | Med | **Needs decision** | `refund` after provider earning |
| B6, B7–B9, B14, I1 | API + DB | Concurrency / perf | — | **Blocked (Docker)** | live suites |
| G1–G5 | Mobile | Device | Med | **Blocked (devices)** | see §6 |

### Per-finding detail

**A2 — OTP tries could be multiplied by sending guesses in parallel.**
Repro: 12 concurrent `POST /auth/otp/verify` calls with wrong codes for one phone. Expected at most 5 checked. Actual: all 12 checked (`INVALID_OTP_CODE` ×12).
Root cause: read `attempts` → slow argon2 → increment. Every request read `0`.
Fix: before argon2, `updateMany({ where: { id, consumedAt: null, attempts: { lt: 5 } }, data: { attempts: { increment: 1 } } })`. PostgreSQL re-checks the condition under the row lock, so at most 5 pass. The test uses a conditional counter that behaves like that row lock.
**A3** is the same pattern on `users.pin_failed_attempts`. "Tries left" is now read back after the failure.

**A10.** `POST /auth/refresh` with `{}` or a number made `createHash().update(undefined)` throw a TypeError and return a 500. It now returns 401 `INVALID_REFRESH_TOKEN`. Logout with a bad body is a no-op success.

**B1 — manual assign returned a 500.**
Repro: a provider declines (or lets the offer expire, or hands the job back), then Ops assigns them from the eligible list. `INSERT dispatch_offers` violated `UNIQUE(request_id, provider_id, round)` (P2002).
Fix: look up `requestId_providerId_round` and update that row to ACCEPTED; only create a row when none exists. Ops can now also assign the provider who currently holds this request's pending offer: the eligibility check allows RESERVED when it comes from this request's own pending offer.

**B2 — a provider could be offered their own request.**
Repro: provider account goes offline → requests help as a customer → goes online.
Fix: `pp.user_id <> sr.customer_id` in the candidate query, the eligibility recount, `eligibleProviders` and `manualAssign`. Going online with an open own request is refused with 409 `PROVIDER_HAS_OPEN_CUSTOMER_REQUEST`.

**B3 — going online could wipe a reservation.**
Repro: a provider holds a pending offer (RESERVED) → pauses → un-pauses (ONLINE). The next dispatch for another request picks them and hits `uq_provider_one_pending_offer`.
Fix: when ONLINE is requested and a pending offer exists, store RESERVED.

**B4 — matching errors leaked into committed actions.**
`triggerNext` awaited `dispatchNext` inline, so a Maps/DB error returned 5xx to a create, decline, returned job or search-again that had already committed.
Fix: catch and log the error. The BullMQ job (with 5 retries) and the 15 s sweeper are the durable path.
Behaviour change: a dispatch error that used to be visible as an HTTP error is now only in the logs (`Inline dispatch:next failed …`).

**B5.** Manual assign cancelled other providers' pending offers but left them RESERVED for up to 15 s, and their offer screen stayed open. They are now set back to ONLINE in the same transaction, and `offer.cancelled` is emitted to them.

**E1 — unlimited pickup PIN guesses.**
Fix: under the request row lock, count `PICKUP_PIN_FAILED` events from the last 15 minutes. At most 5 wrong PINs are allowed. The fifth returns `PICKUP_PIN_LOCKED` and sends `admin.alert` `PICKUP_PIN_LOCKED`; later attempts are refused without checking the PIN. The lock clears on its own after 15 minutes. No migration (it uses the append-only events table). The app already shows the server's message for any error code.

**D1.** `transition`, `cancel`, `respond` and `manualAssign` passed whole DB rows to `emitRequestUpdated`. Those rows reach the request room, including the assigned provider, and admins. `emitRequestUpdated` now strips `pickupPinHash`, `pickupPinEncrypted` and `shareToken`, so one place covers every caller.

**D2.** `GET /requests` and `GET /requests/:id` now return `provider.phone = null` outside ASSIGNED/EN_ROUTE/ARRIVED/IN_PROGRESS. Checked: the app only uses the phone on the active-trip screens.

**D4.** In `cancelAcceptedJob`, the returning provider's sockets leave `request:{id}`, so they no longer receive the next responder's location.

**E5.** The global filter maps P2023 and P2010/22P02 (uuid) to 404 `RESOURCE_NOT_FOUND`, P2025 to 404, and P2002 to 409 `CONFLICT`. Other errors stay a logged 500 with a generic message.
Behaviour change: a duplicate-key race that used to return a 500 now returns a 409.

**C5.** A body with a valid signature but invalid JSON now returns 400 `INVALID_WEBHOOK_PAYLOAD` and records no webhook event.

### 5. Untested / unknowns and how to verify

| Item | Why not run | Command / steps |
|---|---|---|
| 50×20 concurrency, B7–B9, B14 | Docker Desktop not running | Start Docker, then `docker compose -f infrastructure/docker-compose.yml up -d postgres redis` and `cd apps/api && npx prisma migrate deploy && npx ts-node test/dispatch-concurrency.live.ts` |
| B1/B2 SQL against real PostgreSQL (compound unique lookup, `<>` clause) | mocked Prisma only | same stack, then `pnpm --filter api test:e2e` (journey), then in admin: decline an offer with provider A → escalate → Assign A |
| I1 migrations from empty DB | Docker | `npx prisma migrate reset --force` on a throwaway DB |
| E1 on device | needs phones | Provider app → active job → Arrived → enter a wrong PIN 5 times → expect the lock message and an admin alert; after 15 min the right PIN works |
| G1 SecureStore buffer size | device | Android: go online, airplane mode for 10 min while moving, turn the network back on → admin live map should show the whole trail (check `provider_location_history` rows) |
| G5 device clock skew | device | Set the phone clock 10 min ahead → Go online → expect `INVALID_LOCATION_TIME`. Decision: trust server time for `recordedAt`? |

### 6. Residual risk and recommendations

1. **Wire rate limiting (A1/A4/A5) — highest remaining risk.** `ThrottlerModule` globally (60/min/IP), `@Throttle` on `otp/request` (10/hour/IP), `otp/verify` and `pin/login` (10/10 min/IP), `admin/auth/login` (5/15 min per IP plus a per-email lockout), and location (1/s/provider). Set `app.set('trust proxy', 1)` because Caddy sits in front. Needs your OK: it touches every route.
2. Decide B13 / C1 / C3 / C4 (money rules); each is a small change once decided.
3. Move the Google Routes call out of the dispatch transaction (B6) if load grows: rank first, then lock and insert.
4. Alert on log line `Inline dispatch:next failed` and on `admin.alert PICKUP_PIN_LOCKED` frequency.
5. Not fixed (logged only): A8 push token kept after logout, D3 other providers' ids in customer-visible events, D5 unpaginated history, E2 unbounded text fields, B12 sweeper not emitting availability, H3 CSV injection. All Low.

---

## 7. Round 2 recon — 11 Dec 2026 (Phase 1–2 only, nothing changed yet)

Baseline with the round-1 fixes still uncommitted: `apps/api` Jest **27 suites, 249/250 pass**. The one failure is the flaky test T1 below, not a product bug. Docker is still not running, so the live suites remain blocked.

This round covers what round 1 skimmed: the round-1 fixes themselves, wallet/payouts, storage, public share, notifications, mobile client and location task, and admin-web.

### Architecture additions
- **Payout state machine** (round 1 listed it only): REQUESTED → APPROVED → PAID | REJECTED. The balance is debited **only at PAID** (`wallet.service.ts` `markPaid`). Nothing reserves funds at REQUESTED or APPROVED.
- **Secrets derived from `JWT_ACCESS_SECRET`:** access tokens, the rate-limit tracker, storage signed URLs, and the **pickup PIN key and verifier** (`pickup-pin.ts`, because `REQUEST_SECRET_KEY` is undocumented and unset).
- **OTP issuance:** a global advisory lock serialises every code request. Limits are 3/number/24 h, 3/install/24 h (the install id is **client-supplied**) and 600/day overall. `otp/request` has no per-IP limit by design.
- **Mobile location path:** the background task appends to a SecureStore buffer (≤200 points). Flushes drop points older than 5 min by the **device clock**. The server rejects the **whole batch** if any point is more than 60 s in the future or more than 5 min old by the **server clock**.

### Catalog: new items

| ID | Layer | Edge case | Touches | Pre-verdict |
|---|---|---|---|---|
| W1 | API money | **Double payout.** Balance ₦50k → request ₦50k → Finance approves → provider requests ₦50k again. Only a *REQUESTED* payout blocks a new one, and an APPROVED one reserves nothing, so the balance check passes again. Both get marked paid: ₦100k out, balance −₦50k. `markPaid` never re-checks the balance either (round-1 C8). | `wallet.service.ts` `requestPayout`, `markPaid` | **LIKELY BUG (High)** |
| W2 | API money | Two admins approve and reject the same payout at once: both read REQUESTED, last write wins, and two contradictory audit rows are written. | `admin.service.ts` `decidePayout` | LIKELY BUG (Low) |
| W3 | API | `mark-paid` with no `reference` in the body → `undefined.trim()` → 500. | `wallet.service.ts` `markPaid` | LIKELY BUG (Low) |
| X1 | API abuse | **Global OTP ceiling as a kill switch.** One script with 200 random numbers × 3 codes (install id omitted or randomised) hits the 600/day ceiling in minutes. That blocks every new SMS sign-in for 24 h, including first-time customers stuck at the roadside. Only `otp/request` lacks a per-IP limit. | `auth.service.ts` `requestOtp`, `auth.controller.ts` | **NEEDS DECISION (Med-High)** |
| X2 | API | Rate-limit counters live in memory, so every deploy or restart resets them (documented single-instance assumption). | `rate-limits.ts` | Note |
| K1 | API data | **Rotating `JWT_ACCESS_SECRET` breaks requests.** The PIN key is derived from it, so after rotation `revealPickupPin` throws inside `listOwned`/`getOwned`. Every returning customer's `GET /requests` then returns 500, and in-flight jobs' PINs never verify (and trip the E1 lock after 5 tries). | `pickup-pin.ts:4`, `requests.service.ts` `withCustomerSecrets` | **LIKELY BUG (Med)** |
| S1 | API state | `setAvailability(OFFLINE/UNAVAILABLE)` is accepted while BUSY or RESERVED. Then `transition(COMPLETED)` sets the provider **ONLINE**, so a provider who went offline mid-job gets new offers right after finishing. The admin map also shows them OFFLINE while on a job. | `providers.service.ts` `setAvailability`, `request-state.service.ts:43-48` | SUSPECTED (Med; need to confirm whether the app exposes the toggle during a job) |
| S2 | API concurrency | Round-1 B3 fix is count-then-write. If dispatch reserves the provider between the `count` and the `update`, the update overwrites RESERVED with ONLINE, and the one-pending-offer problem returns. Fix: a conditional update instead of the read. | `providers.service.ts` `setAvailability` | LIKELY BUG (Low-Med) |
| P1 | API privacy | The public share link `/public/requests/:token` never expires. It shows the pickup address and provider name and plate forever after completion. | `public-requests.controller.ts` | NEEDS DECISION (Low-Med) |
| P2 | API privacy | `GET /requests` returns the decrypted pickup PIN for completed and cancelled requests too. It is only needed while the job is active. | `requests.service.ts` `withCustomerSecrets` | LIKELY BUG (Low) |
| A8 | API + app | **Confirmed by code:** sign-out never removes the Expo push token (`App.tsx` `signOut` → `signOutSession` only revokes the refresh token). A signed-out phone keeps getting the previous user's job and payment pushes until another account registers that token. | `App.tsx:376`, `auth.service.ts` `registerDevice` | **LIKELY BUG (Med, privacy)** |
| M1 | Mobile + API | **Device clock more than 60 s fast** → every point rejected (`INVALID_LOCATION_TIME`), single and batch. The provider can't go online (stale location) and tracking dies, with no clear UI cue. Common on Android phones set to manual time. | `providers.service.ts:387,448`, `locationTask.ts` | **LIKELY BUG (Med)** |
| M2 | Mobile | The location buffer is not cleared at sign-out. If a different provider signs in on the same phone within 5 min, the previous user's last points are uploaded under the new account. | `locationTask.ts`, `App.tsx:380` | LIKELY BUG (Low) |
| M3 | Mobile | The background task and the foreground flush both read-modify-write the buffer, so points can be lost when they overlap. | `locationTask.ts` | SUSPECTED (Low) |
| G1 | Mobile | Downgraded: `expo-secure-store` 58.0.3 has no JS size cap. Still needs one offline drive on a real Android phone. | — | device |
| T1 | Tests | `pickup-pin.spec.ts` tamper test fails about 1 run in 16. A 32-byte blob is 43 base64url chars, and the last char carries only 2 real bits, so replacing it with `x` sometimes decodes to the same bytes. | `test/pickup-pin.spec.ts:27` | **CONFIRMED (flaky test)** |
| H1 | Admin web | No `dangerouslySetInnerHTML` anywhere, and React escapes provider-supplied strings. Tokens in `localStorage` remain an XSS amplifier. | `admin/page.tsx` | OK (by inspection) |
| H3 | Admin web | CSV reports contain ids, enums and dates; the only free text is the admin-entered `paidReference`. Formula injection is low risk. | `admin.controller.ts` `report` | OK-ish (Low) |

### Coverage gaps (what tests do not touch)
- `wallet.spec.ts` has 2 tests: nothing on APPROVED payouts, concurrency or missing bodies.
- `support`, `notifications`, `public-requests`: 2 tests each.
- Nothing exercises the advisory-lock OTP SQL, the `pickup_pin` key rotation or device clock skew.
- Mobile apps have no automated tests at all (typecheck and lint only).

### Proposed round-2 Phase 3 plan
1. **Failing tests first, then fix (small, scoped):** W1 (count APPROVED payouts against the balance and re-check at mark-paid), W2 (conditional status update), W3, K1 (decrypt failure → `pickupPin: null` and a logged warning; document `REQUEST_SECRET_KEY`), S2 (conditional update), P2, T1 (flip a real byte), A8 (`DELETE /devices/:token` on sign-out, plus an API endpoint if missing), M2 (clear the buffer at sign-out).
2. **Needs your decision:** X1, S1 (refuse OFFLINE while BUSY/RESERVED, or remember "go offline after this job"?), M1 (trust server receive time when the device clock is off?), P1 (expire share links N hours after completion?), plus round-1 B13 / C1 / C3 / C4, still open.
3. **Blocked:** live suites (B6–B9, B14, I1, the OTP advisory-lock SQL) need Docker Desktop running. Device items (M1, G1–G5) need a phone.

### Round 2 results (11 Dec 2026)

Client decisions taken: W1 remove payouts; S1 block availability changes during a job; X1 points 1–4; P1 2-hour share-link expiry. All of these are in DECISIONS item 19 and SPEC.

| ID | Severity | Status | Fix | Test |
|---|---|---|---|---|
| W1 (+C3) | Low (no payouts) | **Fixed** | Payout request and bank-account routes and UI removed; cash "mark paid" charges commission instead of crediting earning | `qa-round2` W1, C3 ×3 |
| X1 | Med-High | **Fixed** | Ceiling counts and blocks only numbers without an account; half-ceiling warning; 30/hour/IP on `otp/request`. Prefix rule was already in place | `auth.spec` X1 ×2, `rate-limits.spec` |
| K1 | Med | **Fixed** | `REQUEST_SECRET_KEY`; undecryptable PIN → `null` + warning | `qa-round2` K1 ×2 |
| A8 | Med | **Fixed** | Push token sent with logout, removed for the refresh token's owner | `qa-round2` A8 ×4 |
| M1 | Med | **Fixed** | `sentAt` clock correction beyond 60 s; app dialog beyond 1 h | `qa-round2` M1 ×4 |
| S1 | Med | **Fixed** | 409 during a job; offline with a waiting offer declines it | `qa-round2` S1 ×4 |
| S2 | Low-Med | **Fixed** | Provider row lock around read and write | `qa-round2` S2 |
| P1 | Low-Med | **Fixed** | 404 two hours after the request ends | `qa-round2` P1 ×3 |
| P2 | Low | **Fixed** | PIN only while open | `qa-round2` P2 ×6 |
| W2 / W3 | Low | **Fixed** | Conditional decision; reference validated | `qa-round2` W2, W3 |
| M2 / M3 | Low | **Fixed** | Buffer cleared at sign-out; buffer operations serialised | typecheck only (no mobile test runner) |
| T1 | Test | **Fixed** | Flip a real byte | 0/5,000 misses (was 349/5,000) |

Still open: round-1 B13 (provider hands back after cash collected), C1 (late duplicate online payment), C4 (refund after earning). C4 is moot while providers are never credited earnings. Docker-only live suites, and device checks of M1, A8 and the new Earnings tab.
