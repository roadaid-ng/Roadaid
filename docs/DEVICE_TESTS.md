# RoadAid Device Tests

Record the date, device/OS, build identifier and PASS/FAIL evidence for every run. Use Abuja test locations and non-production accounts.

## Phase 3 dispatch gate

Required devices: one customer phone, two approved provider phones, and the admin dashboard. Provider testing must use an EAS development build for background push; Expo Go may be used only for foreground polling checks.

Two physical phones can verify the customer-to-one-provider happy path, payment and tracking. They cannot prove sequential fallback between two independently locked/backgrounded providers. For the complete Phase 3 gate, use a third physical phone or an Android/iOS simulator as provider 2; do not mark steps 6, 9 or the multi-provider uniqueness evidence as passed with only one provider session.

1. Start PostgreSQL, Redis, API and admin. Confirm `/health`, Redis connectivity and all three devices can reach the API.
2. On both provider phones, grant notification and precise-location permission, publish fresh GPS and go online for the same approved service.
3. On the customer phone, create a request within the configured radius. Confirm status changes to `SEARCHING`.
4. Confirm only the best-ranked provider receives the first offer. Verify pickup, service, distance, ETA and server expiry time.
5. Lock/background provider phone 1. Confirm the MAX-importance offer notification opens the offer screen. Decline it.
6. Confirm provider 1 returns online and provider phone 2 receives the next sequential offer. Provider 1 must not receive the same request again in that round.
7. Accept on provider 2. Confirm exactly one assignment, provider 2 becomes busy, and the customer sees provider identity and phone.
8. Progress the provider through `EN_ROUTE`, `ARRIVED`, `IN_PROGRESS`, and `COMPLETED`. Confirm the customer status follows and provider 2 returns online after completion.
9. Repeat with provider 1 allowing the offer to expire. Confirm provider 2 receives the fallback offer after server expiry even if push is disabled.
10. Cancel a customer request while an offer is pending. Confirm the offer becomes cancelled and the reserved provider returns online.
11. Accept then cancel from the provider. Confirm the request returns to `SEARCHING` and that provider is excluded for the current round.
12. Exhaust all providers. Confirm `ESCALATED`, admin alert, re-dispatch with a new round, manual assignment and admin cancellation.

## Network and recovery matrix

- Disable provider data during an offer, then restore it: polling/resync must recover current server state.
- Kill and reopen each app: pending offer, active job and customer status must resync.
- Deny location: provider must not go online and must receive a recovery instruction.
- Stop provider GPS for more than the configured stale threshold: provider must be excluded from new candidates.
- Leave an idle provider stale for 15 minutes: sweeper must set `OFFLINE`.
- Enable battery saver and lock the provider phone: record whether push opens and document any OEM restriction.

## Phase 4 tracking and payment gate

Required build: the unified RoadAid EAS development APK on both phones (Expo Go is not valid for background-location evidence), and an API reachable by both devices. Sign in with a Customer account on one phone and a Provider account on the other.

Record: date/time in `Africa/Lagos`, provider device model/Android or iOS version, build identifier, request code, and a screen recording or timestamped screenshots.

### Location, routing and payment-return preflight

1. On the Customer details screen, type at least three characters into location search. Confirm Nigeria results appear, rapid typing never replaces a newer result with an older response, and selecting a result moves the pin.
2. Drag the pin away from the selected result. Confirm the address refreshes, then tap Confirm. Reopen the picker and verify the saved pin/address are restored.
3. Deny GPS permission and confirm manual address/coordinate entry remains available. Remove the server Maps key in a test environment and confirm the recovery message is actionable while existing route display falls back safely.
4. For towing, select both pickup and destination from the map. Confirm the locked quote uses the road-route distance when Google Routes is configured and remains an integer-kobo amount.
5. On an active job, pan/zoom the map manually, then trigger a new provider coordinate. Confirm route geometry follows roads, the camera contains responder and pickup, and normal map interaction is not permanently locked.
6. Start online payment, return to RoadAid before and after Paystack completion, and background/foreground the app. Confirm “Confirming payment” appears, the Pay button is suppressed, and only the server-confirmed `PAID` state unlocks service progression.
7. During sequential dispatch, verify the customer text changes from checking responders to “reviewing your request” only after `OFFER_SENT`, and explains retrying only after decline/expiry. It must not claim multiple providers are responding at once.

1. Sign in as an approved provider, grant precise location “While using the app” (RoadAid no longer asks for “Allow all the time” / “Always”), then go online. On iPhone, confirm the blue location indicator shows while online. Confirm the persistent “RoadAid: You’re online” notification appears on Android.
2. In Customer mode, create a request; accept it from Provider mode on the other phone. Start driving so the request is `EN_ROUTE`; confirm Provider mode reports “Live job tracking” and Customer mode shows a fresh location plus ETA.
3. Lock the provider phone for at least 90 seconds while moving safely. Confirm customer updates continue at approximately five-second intervals and never display stale coordinates as live.
4. Disable provider mobile data/Wi-Fi for 30–60 seconds while moving. Confirm the customer changes to “Location update delayed” after 30 seconds and retains the last known position.
5. Restore connectivity before five minutes have elapsed. Confirm buffered points flush oldest-first, the customer returns to “Provider location live”, and the latest marker/coordinates do not jump backward to an older buffered point.
6. Disable connectivity for more than 120 seconds. Confirm the customer shows “Provider connection lost”, the last-seen Lagos time, and keeps the provider call action available.
7. Complete payment and progress through `ARRIVED` → `IN_PROGRESS` → `COMPLETED`. Confirm the customer receipt shows the exact locked total, gateway/reference and Lagos completion time.
8. Confirm the provider wallet increases by exactly `price_kobo - floor(price_kobo × commission_bps / 10000)` and no second earning appears after app restart or webhook replay.
9. Request a payout, approve it as FINANCE/SUPER_ADMIN, record a manual bank transfer and confirm the wallet receives one exact negative payout ledger entry.
10. Repeat the locked-phone tracking test with battery saver enabled. Record any OEM restriction and verify the app’s settings guidance leads to the appropriate system screen.

### Cash payment and commission settlement

1. Create a request and select Cash on the quote review. Confirm the receipt total and payment method are visible before submission.
2. Accept as the provider and progress to `ARRIVED`. Confirm the provider sees the exact cash amount while the customer sees instructions to pay only the verified responder.
3. Attempt to start service before confirming cash. Confirm the control is unavailable and the API rejects a direct attempt.
4. Hand over the exact locked total and tap “Confirm cash received” once. Confirm both apps show paid, a MANUAL payment/receipt exists, and service can start.
5. Confirm the provider wallet records exactly `floor(price_kobo × commission_bps / 10000)` as cash commission due, with no provider-earning credit for the cash job.
6. Open Account & earnings and pay that commission through Paystack. Return to RoadAid and confirm the pending state prevents a second payment.
7. Confirm the webhook creates one equal settlement credit, reduces cash commission due to zero, and replaying the webhook does not change the balance again.
8. Repeat while the provider has online-job earnings. Confirm the available balance is `online earnings − unpaid cash commissions − paid payouts`, and payout cannot exceed a positive resulting balance.
9. Set a low test `CASH_COMMISSION_LIMIT_KOBO`, accumulate cash commission to exactly the limit during an active job, and confirm that job can finish normally.
10. After completion, confirm the provider becomes offline, cannot go online, is absent from automatic/eligible-provider results, and sees the exact debt, limit and zero remaining allowance.
11. Confirm an immediate high-priority repayment notification arrives after cash confirmation. Restart the API twice within 24 hours and confirm it does not create duplicate daily reminders.
12. Repay enough commission to fall below the limit. Confirm the wallet block disappears immediately and the provider can publish fresh GPS and go online again.

### Phase 4 evidence table

| Check | Request code | Device/build | Evidence | Result |
|---|---|---|---|---|
| Locked phone updates |  |  |  | PASS / FAIL |
| 30-second delayed state |  |  |  | PASS / FAIL |
| 120-second lost state |  |  |  | PASS / FAIL |
| Offline buffer recovery |  |  |  | PASS / FAIL |
| Exact receipt and ledger |  |  |  | PASS / FAIL |
| Wallet and payout |  |  |  | PASS / FAIL |

## Evidence

Attach screenshots for offer 1, fallback offer 2, customer assignment, admin timeline and final completion. Save API event rows and the SQL uniqueness assertions with the test report.

## PIN sign-in, redesign and 15 L limit — 7 Dec 2026 (Africa/Lagos)

Build: existing EAS development client (co.roadaid.provider 1.0.0) with JS from commit 51402ad + local fixes, served by Metro over USB. API: Render test API (`roadaid-test-api.onrender.com`, fixed test OTP). Devices: Infinix X665B (Android 11) as customer +2348200000101; Samsung SM-A315F (Android 12) as new provider +2348200000103.

| Check | Result |
|---|---|
| First sign-in: SMS code → "Create your PIN" | PASS |
| Weak PIN (111111) refused with "Choose a PIN that is harder to guess" | PASS |
| PIN saved, app opens customer home | PASS |
| Sign out → "Welcome back" PIN screen with remembered number (no SMS) | PASS |
| Wrong PIN → "Wrong PIN. 4 tries left.", box cleared | PASS |
| Right PIN → customer home, no SMS | PASS |
| Home redesign: Abuja map, pickup card, service rows with live prices (₦1,310/L + ₦2,800; ₦22,000 incl. 5 km then ₦700/km; ₦12,000) | PASS |
| Fuel details: stepper, 5/10/15 shortcuts, + disabled at 15 L, live total (15 L = ₦22,450) | PASS |
| New provider: SMS code → PIN → onboarding 1/4 → services → documents (new optional equipment photo) → submit | PASS |
| Under-review screen shows "Being checked" document state | PASS |
| OTP submitted twice on fast entry ("code already used" shown over the PIN screen) | FAIL → fixed (one sign-in request at a time), re-tested PASS |
| Sign-out dialog said "You'll need a new secure code" | Fixed wording ("sign back in on this phone with your PIN") |
| Provider review summary showed raw "FUEL" and old "reviewed separately" text | Fixed wording |
| Admin "Ask for new upload" → provider push + re-upload card | Not tested (admin approved directly) |
| Admin approval → app switches to approved provider map by itself; "You are approved" in app notifications | PASS (push delivery to the notification bar not confirmed) |
| Go online: location permission, "ONLINE · Ready for offers", provider marker in Durumi, GPS ±19 m | PASS (first tap only asked for permission and stayed offline with no visible message; second tap went online) |
| Server rejects 16 L (`We can deliver at most 15 litres per request.`) | PASS |
| 10 L petrol request (API, test customer +2348200000104) priced ₦15,900 = 10 × ₦1,310 + ₦2,800 | PASS |
| Redesigned offer card: countdown + bar, "10 L petrol", 2.5 km / ~6 min, Customer pays ₦15,900, RoadAid fee −₦560, You earn ₦15,340, cash note | PASS |
| Accept → active job card (code, Collect ₦15,900 cash, call button, Start driving) | PASS (pickup line drawn straight, not along roads) |
| Customer cancel → provider sees "Job cancelled", stays online | PASS |

### Retest after the map and sign-in fixes — 7 Dec 2026, 18:36–18:46

| Check | Result |
|---|---|
| Go online | PASS (one tap this time; "Fix background location" still offered) |
| Customer "Calculate exact price" showed "JWT token verification failed or expired" | FAIL → fixed in the app's API client (refresh from stored token, else sign out), re-tested PASS after signing in by PIN |
| Customer fuel request from the Infinix app (5 L petrol, ₦9,350) → offer on the Samsung (RoadAid fee −₦560, You earn ₦8,790) → accept | PASS (RA-20261207-C91325; customer sees "on the way", 1 MIN, live location, pickup PIN 4 digits) |
| Cancel from the customer app | PASS |
| Pickup 2.8 km away (API request RA-20261207-EB694C) → accept → active job map | Dotted "direct line" shown, as intended while Render's `/maps/route` returns `STRAIGHT_LINE`. Road route NOT verified: needs the Routes API enabled for the server key |
| After the Google key fix and redeploy of a38c47d (19:00): `/maps/route` returns `GOOGLE_ROUTES` (82 points); place search and street names return Google results | PASS |
| Provider session had expired while the app showed "online" → app now signs out to the PIN screen ("Your session has expired") instead of failing silently; a request made meanwhile escalated with no offer | Fix works; re-signed in by PIN |
| Pickup 2.8 km away (RA-20261207-38EF7F) → accept → solid road route along Nnamdi Azikiwe Expy into Garki on the provider map | PASS (customer map for that job not checked: request made from the API test account) |
| Provider "Job cancelled" note (RA-20261207-D69140): spaced from the go-online card, gone by itself after 15 s | PASS |
| No provider online → customer sees "No responder accepted your request" with Search again and Cancel request (RA-20261207-4A7EC3); Cancel request works | PASS ("Search again" not tried: endpoint not yet on Render) |
| Provider job panel shows "Accepted", then "Driving to pickup" after Start driving, instead of ASSIGNED / EN_ROUTE (RA-20261207-62F809); road route drawn from Durumi to Jabi | PASS |

