# ROADAID — BUILD PROGRESS TRACKER

## Client changes: responder wording, petrol only, clearer money — 2 Jan 2027
- Decisions and reasons: DECISIONS 25. Raising the fee was not built (`docs/UPCOMING_FEATURES.md` item 6).
- **Website, admin and API (live once deployed):** "responder" everywhere people read; social links in the footer; petrol only in the service guide; "No responder is available" notification; "Money today" in the admin overview instead of "Revenue".
- **App (next store build, Android and iPhone):** "responder" wording and "Nigeria's verified response network"; petrol only; lockout for keys locked inside only, with the shorter note; "No responder is available"; earnings without the fuel cost on the offer, earnings and jobs pages.
- **Older app versions keep working:** the API still accepts diesel, lost key and broken key, and keeps every field version 1.0.0 reads.
- Verification: API and shared tests (new `client-changes.spec.ts`), typecheck and lint for all three apps, both app bundles, website build; website footer and "Money today" seen at phone and desktop widths. The app screens have not been seen on a phone yet.

## First iPhone build — 1 Jan 2027
- Build 1 failed: Expo's `ios.config.googleMapsApiKey` asks for the `react-native-google-maps` pod, which react-native-maps 1.29 no longer has. `app.config.ts` now uses the `react-native-maps` plugin instead.
- iPhones now show Google Maps (SPEC §2 and Google's terms) through `PROVIDER_GOOGLE`; before, they would have shown Apple Maps.
- Build 2 (1.0.0) finished and was checked: live API only, production push, ROADAID LTD signing, iPhone only, location as the only background mode. Installed from TestFlight on an iPhone: it opens and the map shows. The full test list is still to do.
- Found on the iPhone: a signed-in provider briefly saw the sign-in page while the app opened, because the loading screen ended before the profile arrived. `App.tsx` now keeps the loading screen, and offers "Try again" if the profile cannot load. Type and lint checks pass; needs iPhone build 3 to confirm. Android gets it in the first update after Google's review.
- Found on the iPhone: providers could not go online. An iPhone standing still reports heading and speed as -1, and the API refused the location. `locationUpdateSchema` now treats negative values as unknown, so every app version works once the API is deployed.
- For the next app builds: switching to Customer mode while online asks the provider to go offline first, and the home page no longer cuts off "Provider mode" on iPhone. Not seen on a phone yet.
- Found on the Infinix: its page said ONLINE while the server found nobody for a request. The app never rechecked its status after the server took it offline. The API now puts such a provider back online when their location returns (all app versions), and the next app builds recheck every 30 s and on reopening.
- For the next app builds: the provider page shows the age of the location in minutes, hours or days ("updated 5 min ago") instead of seconds, and only while online.
- For the next app builds: opening the map to choose a towing destination or change the pickup closed the app on iPhone (build 2). Only a minimum zoom was set; the map library sent 0 as the maximum and Google Maps throws when the maximum is below the minimum. Both are now set. Not seen on an iPhone yet.
- iPhone review of the whole app (code and the iPhone side of its libraries, 1 Jan 2027). Not seen on an iPhone yet:
  - Alerts had no sound on iPhone; the API now asks for one (works for installed versions once deployed).
  - For the next builds: a locked iPhone could not read the saved session, so an online provider stopped sending their location; pins already present when a map opens were not drawn; the map picker could show a false "outside Abuja" message on opening; the keyboard left a large empty gap on forms; the tracking link was shared twice; location sending is limited to one every 4 seconds.
  - Still open: on iPhone, provider documents can only be chosen from the Files app, not from Photos.
- Idle providers: the API now keeps a provider whose phone went quiet available for 4 hours and alerts them if it takes them offline (DECISIONS 24). Checked with tests and on a temporary copy of the local database; not yet on an idle, unplugged phone. Still to build: battery guidance (SPEC §9.1) in the next app update.

## Google Play forms — 31 Dec 2026
- All Play Console declarations saved, including Data safety, foreground service, precise location and advertising ID. Answers are in `docs/STORE_SUBMISSION.md` Part 3.
- Data safety now also covers what the Google Maps SDK and Firebase collect (crash logs, diagnostics, app interactions, device IDs).
- Submitted for review on 31 Dec 2026: production, build 2 (1.0.0), Nigeria only. Managed publishing is on, so approval does not make the app public until someone presses Publish.

## Google Play internal test — 31 Dec 2026
- First store build: 1.0.0, version code 2, uploaded to the Internal testing track. Checked before upload: EAS upload key, live API address only, target SDK 36, 16 KB page support, no camera, storage or background location permission.
- Google signs new apps with up to three keys. The Android production Maps key must list all of their SHA-1s; the third was only visible on the installed app. The key is now limited to Maps SDK for Android (Places removed; address search uses the server key).
- Verification on the Play install: map, address search and road route; an offer reached the provider with the phone locked in about 2 seconds; a full fuel job with rating. Provider on Android 12, customer on Android 11.
- Known gap: not tested on Android 13 or newer, where the app must ask before showing notifications.

## Reviewer accounts and expired sessions — 31 Dec 2026
- Both store review accounts are set up on the live server: customer with a name, provider approved for Fuel with labelled sample documents, and two completed cash jobs rated by both sides. Checked live at the same time: address search, road routes, offer alert, fee and commission.
- Review notes in `docs/STORE_SUBMISSION.md`: what to do when the app asks for a PIN, and the real button names.
- App fix: when a session expired, only the login was forgotten, so the next person on the phone saw the previous name in the provider form. It now clears the same details as a sign-out, keeps the "session has expired" message, and returns a known phone to its PIN page.
- Verification: on the Samsung against the local server (session expired on opening and while in use, then a new provider signed up: empty form); app typecheck and lint.
- Known gap: document uploads failed on the live server because the Supabase project (free plan) had been paused. It was restored and uploads work. The client will move documents to Cloudflare R2 after launch (`docs/UPCOMING_FEATURES.md`). `STORAGE_DRIVER=s3` is accepted by the settings but not built: it falls back to local storage.

## Google Play graphics — 31 Dec 2026
- `docs/store/`: 1024 × 500 feature graphic and six 1080 × 1920 screenshots (`android/`), approved by the client. Real app screens from the Samsung with test accounts, at a public spot in Wuse 2.
- The local server has no Google key, so the tracking screenshot uses an OpenStreetMap road route supplied to the test server. No project code was changed for this.
- The foreground service video (go online, allow location, notice, lock, unlock, go offline) is on RoadAid's YouTube channel as Unlisted. The link is in the private launch plan.
- App: the responder card said "1 verified jobs"; now "1 verified job".
- Verification: picture sizes, the video opens signed out, app typecheck and lint.

## Android phone tests — 30 Dec 2026
Debug build on an Infinix X665B (Android 11) and a Samsung A31 (Android 12) against a local server.
- **Passed:** required name for new and existing customers and providers; provider application with uploads; a full fuel job (decline, expiry, accept, wrong and right PIN, cash, receipt, ratings both ways); towing and lockout prices; no provider available; cancel; support message; offer alert on a locked phone; Call and WhatsApp; Forgot PIN; refused location in both modes; account deletion in both modes; first open after clearing the app's data; a full towing job (₦22,863, 20% commission); a full lockout job (₦12,000, 20% commission); provider phone locked for 2½ minutes during a job (on USB power) with a location update about every 5 seconds.
- **Fixed in the app:** backspacing in the phone field added digits ("+23423"); pasted numbers with spaces were cut short; a wrong mobile prefix gave a technical error; towing without a vehicle condition seemed to do nothing because the error was off screen; "Someone else" reached the review page with no name or number; Google's keyboard rewrote names ("Sani" to "Dani"); tapping the address search typed into the middle of the old address; status bar icons were invisible on the pickup map; the back arrow on the review page skipped the details page; small layout fixes.
- **Fixed in the API:** the sign-in code limit now says "tomorrow" when that is when the next code is allowed.
- **Known, not fixed:** on the Android 11 phone the status bar icons stay dark on dark headers after a pop-up closes. Fine on the Samsung.
- **Not tested:** Call buttons on a device that cannot call (skipped on Android; check on an iPad or iPhone without a SIM); refusing notifications (needs Android 13 or newer); address search (the local server has no Google key); a locked phone on battery; a store build.
- Verification: 301 API and 11 shared tests, app and API typecheck, app lint.

## Company details and commission bank account — 29 Dec 2026
- **Website:** the homepage footer and privacy policy name the company, ROADAID LTD (RC 9797976), from `packages/shared` constants. The deletion page and the app's deletion message no longer mention bank details, which the app does not collect.
- **Bank account in the portal (client request):** Admin → Finance → "RoadAid bank account". Super admins change it after comparing old and new details; Finance reads it; each change is audited in the same transaction. Migration `20261229130000_commission_bank_account`; the `COMMISSION_*` server settings are gone. The provider API response is unchanged, so installed apps show it.
- Verification: 300 API and 11 shared tests, lint and typecheck; on a local server Finance got 403, no login 401, a short number 400, and a super admin's change showed in the provider wallet and audit log. Screen checked at phone and desktop widths.

## Store rejection audit — 29 Dec 2026
Checked the app against a ten-point store checklist and three articles the client supplied.
- **Fixed:** the three Call buttons on a live job did nothing on a device without calling (Apple may review on one); they now show the number (`openLink.ts`, also used by both support screens). The provider commission text no longer reads as unfinished when no bank account is configured. iPhone builds no longer declare the unused `fetch` background mode, and the location, motion and Face ID messages are RoadAid's own instead of library defaults.
- **Already in order:** account deletion (records anonymised, documents and files removed), no social sign-in, no digital goods, no placeholder text or empty buttons found in the code, reviews are not shown to other users, support contact in the app, privacy policy linked in the app and live.
- Verification: app typecheck and lint, the introspected iPhone settings, 291 API and 11 shared tests. **Not tested on a device yet.**

## Names for customers and providers — 14 Dec 2026
Client report: the admin listed every customer as "Unnamed customer". The app never asked for a name, although SPEC §10 and §12 require it. The client approved the screens first, then asked that the new version enforce it without breaking older ones (DECISIONS item 22).
- **App:** `NameStep` ("What's your name?", no skip, only Sign out) after the PIN for new customers, and on the next open for existing accounts without a name (`useAccountName.ts`, which keeps a known name on the phone). Provider sign-up step 1 asks "Full name (as on your ID)" instead of "Business name (optional)"; the provider account page shows the name, or the saved business name. A provider with an offer or job is asked afterwards.
- **API:** unchanged. Names stay optional; the app uses the existing `GET/PATCH /me`.
- **Admin:** customers without a name read "No name yet", and "Delete account" on computers is red-outlined like on phones.
- Verification: against a local API, a scripted copy of the old app's calls completed sign-up, provider registration with a business name, request, offer and acceptance with no names. Two API tests guard this. Lint, typecheck and tests pass (291 API, 11 shared). **Not tested yet: the new screens on a device.** The emulator could not run the phone build and was cancelled; test on the two phones before releasing.

## Homepage phone menu and admin status colours — 14 Dec 2026
- **Homepage menu:** below 768 px the three-line icon was only a link to Services. It is now a "Menu" button (`_home/PhoneMenu.tsx`) that opens Services, How it works, For providers, Support and Get RoadAid; it closes on a choice, Close, Escape or a tap outside.
- **Admin status labels:** completed, cancelled and every other request status shared amber. Now completed is green, cancelled grey (as in the customer app), no provider accepted red, accepted to in progress blue, and waiting amber.
- Verification: both checked at 375 px against a local mock API; not checked on the live website.

## Admin sign-in after leaving the tab open — 14 Dec 2026
Client report: returning to an admin tab after about an hour showed the login page, then the same page again with "Your session expired"; a refresh fixed it.
- **Cause:** browsers pause timers in a background tab, so the 15-minute token ran out before the renewal timer fired. On return the data reload ran with the old token and ended the session while the late renewal was succeeding.
- **Fix (`admin/page.tsx`, web only):** every signed-in request renews an expired token before sending, and requests that arrive together share one renewal. A 401 is renewed and retried once. The admin is signed out only when the server refuses the renewal; losing the connection no longer signs them out.
- Verification: local mock API with a simulated paused tab. The old page reproduced the report; the new one stayed on its page with one renewal and no refused request. Also checked: no connection on return and recovery, opening the page with an expired token, and a refused renewal (login page with the message). Not checked on the live website.

## Admin portal on phones — 13 Dec 2026
Client report: the Waitlist tab could not be found on a phone (the tab bar scrolled sideways with nothing to show it, ending exactly after "Customers" at 390 px). The client approved phone designs for the whole portal before building (DECISIONS item 21). Layout only: no API, database or permission changes.
- **Below 1024 px:** `admin/PhoneHeader.tsx` shows the section name and one Menu button with the number of items that need attention; the menu lists the sections the role may open, each with its own count. A request or provider opens as its own page with a back arrow.
- **Lists instead of tables:** Customers (tap to expand), Waitlist (city buttons, WhatsApp link, delete, export) and commission owed. Overview puts "Requires attention" first. Finance is split into Commission, Payments, Payouts and Reports; Audit log into Admin changes and Notifications. Buttons and fields are at least 44 px high.
- **From 1024 px:** same layout as before. Small changes there too: the tabs wrap instead of scrolling, Requests shows the number of escalated requests, a request in "Live response field" now opens (it did nothing visible before), and request statuses and audit actions use readable wording.
- Verification: run locally against a mock API. Every section at 320, 390, 768, 1024 and 1366 px has nothing cut off; checked menu, back arrow, Escape, sign-out, the menus of all three roles, and that approving a payout, recording a transfer, deleting a waitlist number and ticking a provider check send the right request. Workspace lint, typecheck, tests and the admin-web production build pass (289 API and 11 shared tests). Not checked: a real phone, the live API's data, and the map with a real key. The phone's own Back button leaves the portal instead of closing an open request; use the arrow at the top.

## Live two-phone test and fixes — 12 Dec 2026
Local debug build on an Infinix X665B (Android 11, customer) and a Samsung A31 (Android 12, provider), against the hosted test API. Steps from `BUILD_TEST_APPS.md` Part F.
- **Passed:** consent, OTP, PIN rules, sign-out and PIN sign-in, Forgot PIN (code, new PIN, old PIN refused), home prices, Learn more, litre stepper and totals, pickup search, Help number and WhatsApp, news switch, Delete account, provider application and approval, going online (foreground notification), offer, decline, offer expiry, search again, a full cash fuel job (accept → driving → wrong and right pickup PIN → arrived → service → cash → complete → receipt → rating), customer cancel during the trip (provider told, ₦0 fee per DECISIONS 2), offer and status push notifications with the app in the background, no internet ("RoadAid can't be reached") and recovery, large font.
- **Towing destination:** a typed destination was never geocoded and used a fixed point, so the price and the place were wrong. It is now chosen only on the map (`ServiceDetails` card like the pickup); the price button stays off until it is chosen; the picker starts at the pickup and returns to the towing form; the quote review shows the destination. Picker wording for destinations, and its button label no longer reads "Confirm confirm pickup".
- **Provider job details:** the job card now shows what the job needs (`jobNeeds`): litres and fuel type, tow destination and vehicle condition, lock problem and notes, pickup note. Towing offers show "Tow to …".
- **Provider "Today":** counts completed jobs today (Lagos), so cash jobs show; it read "₦0 · 0 jobs" after a cash job.
- **Offers on the account page:** a new offer brings the provider back to the job center; it used to expire unseen.
- **Expired sign-in token:** screens kept the token they got at sign-in; after a background refresh every call was refused once and refreshed again. `request()` now uses the live session token when the screen's copy has expired.
- **Dialogs after a font-size change:** Android rebuilds the screen and the old `DialogHost` unmounted after the new one mounted, so every later dialog (cancel, sign out, cash) was queued and never shown. The host now clears only its own hook.
- **API, rough positions:** a provider fix with accuracy worse than 200 m no longer replaces a good fix from the last 60 s (indoors the phone gave a 640 m fix and the customer map jumped about 5 km, ETA 22–33 min). Not deployed yet. An app-side filter was tried and removed: indoors it sent nothing and the provider dropped out of matching.
- **Test API settings:** it ran with `NODE_ENV=test` (see 7 Dec), so offers never expired and pushes were off. Now `development` with Redis; expiry and pushes verified.
- **Offer alert while the app is open:** SPEC asks for offer sound and vibration, but Android hid the push while RoadAid was in front (account pages, Customer mode). A notification handler now shows `OFFER_NEW` pushes with sound on the `offers` channel; other notifications stay quiet. Verified on the Samsung with the account page open.
- **Offer countdown line:** shrinks smoothly to zero (native-driver animation) instead of stepping once a second. Confirmed by the client.
- **Request codes** use the Lagos date (`APP_TZ`): a request at 00:20 on 12 Dec is RA-20261212-…, not RA-20261211-….
- **News switch:** tapping anywhere on the "RoadAid news and offers" row toggles it (one switch for screen readers).
- **Admin "Your checks":** check rows have inner padding, so the checkbox no longer touches the hover background or focus box; the focus box shows only for keyboard focus.
- Decline already falls through to the next nearest eligible provider (SPEC dispatch); in this test only one provider was online, so a decline ended the search.
- Not fixed (minor): Back from history once closed the app (not reproduced since); provider service checkboxes and the four upload buttons have unclear screen-reader labels; "Update failed" stays until the next tap after the connection returns; the customer sees no name or vehicle for the responder; no thank-you after rating; test API cash commission limit is ₦50,000.
- **Locked provider phone:** Samsung locked during EN_ROUTE for 3.5 min; the location service stayed in the foreground and the customer saw "Responder location is live" throughout.
- Not tested: towing and lockout jobs (the test provider offers fuel only), the same locked-phone check on an iPhone, airplane mode, battery saver, iPhone, admin commission transfer.

## Website and app client changes — 11 Dec 2026

Client decisions: DECISIONS item 20. Mockups were approved before building.
- **Merge:** `qa-hardening` (e87ff67) checked (workspace lint, typecheck, API 281/281, shared 8/8) and fast-forwarded into master.
- **Support number:** 0813 888 8371 / `+2348138888371` in `packages/shared` constants (website footer, customer Help, provider Account) and in SPEC §12.1, HANDOVER, BUILD_TEST_APPS, STORE_SUBMISSION and this file. Store listings are edited in Play Console / App Store Connect, not here.
- **Learn more:** `SERVICE_GUIDES` in `packages/shared` (client text; towing cost without "and vehicle size"). Website: a "Learn more" button on each service card opens a dialog (bottom sheet on phones). App: a "Learn more" link under each "What do you need?" row opens `customer/ServiceGuideSheet.tsx`, with a request button once the pickup is found; it is a separate button from the row so screen readers reach it.
- **Fuel minimum:** 5 to 15 litres (`MIN_FUEL_LITRES`) in the shared request and quote schemas and the app's litre stepper ("From 5 to 15 litres per delivery.").
- **"How it works" picture:** `apps/admin-web/src/app/_home/AppShowcase.tsx` draws the app on three phones in code (two below 460 px), prices from `DEFAULT_PRICING`. The old photo `public/roadaid-abuja-hero.png` is no longer used.
- **Waitlist:** "Serving Abuja · More cities coming soon." and the "Not in Abuja?" form (`_home/WaitlistForm.tsx`) with a fixed city list (`WAITLIST_CITIES`). Migration `20261211120000_waitlist` adds `waitlist_entries` (unique phone + city). `POST /v1/public/waitlist` (no sign-in, 20/hour per IP, hidden bot field, same reply for repeats); `GET /v1/admin/waitlist` and `POST /v1/admin/waitlist/:id/delete` (audited) for SUPER_ADMIN and OPERATIONS; admin "Waitlist" tab with counts per city, filter, CSV export and delete. The privacy policy (updated 11 Dec) mentions waitlist numbers.
- **Website copy:** the providers list says "Track earnings and the commission you owe" (no provider payouts since QA round 2).
- Verification: workspace `pnpm lint`, `pnpm typecheck` and `pnpm test` PASS (API 289/289 with 8 new in `test/waitlist.spec.ts` and `rate-limits.spec.ts`; shared 11/11). The website was run locally and checked at 1280 px and 390 px: Learn more opens and closes, the waitlist refuses a non-mobile number. Not checked: the migration against a live Postgres (Docker not running), the waitlist round trip to a running API, and the app changes on a phone (need a new build).

## QA round 2 fixes — 11 Dec 2026

Catalog: `docs/qa/EDGE_CASE_CATALOG.md` section 7. Client decisions: DECISIONS item 19. Tests: `apps/api/test/qa-round2.spec.ts` (30 tests, written failing first) plus updated `auth`, `rate-limits`, `providers`, `qa-hardening`, `wallet` and `pickup-pin` specs.
- **No provider payouts (W1/C3):** `PUT /provider/bank-account` and `POST /provider/payouts` removed with the app's payout form and bank-account section; payout history stays readable. Ops "mark paid" on a cash request now charges the provider the commission (no earning credited) and is refused when no provider took the request. Consent screen and privacy page no longer mention bank details or paying providers.
- **Sign-in codes (X1):** the 600/day ceiling counts and blocks only numbers with no account; an early warning is logged at half; `otp/request` is also limited to 30 per client address per hour.
- **Pickup PIN (K1/P2):** new optional `REQUEST_SECRET_KEY` (env examples, runbook, start-up warning when unset in production); a PIN that cannot be decrypted is returned as `null` instead of failing `GET /requests`; the PIN is no longer returned for completed or cancelled requests.
- **Share links (P1):** `/public/requests/:token` returns 404 two hours after completion or cancellation.
- **Availability (S1/S2):** the change runs under the provider row lock; OFFLINE/UNAVAILABLE refused with 409 `PROVIDER_HAS_ACTIVE_JOB` during a job; going offline with an offer waiting declines it.
- **Clock (M1):** location updates accept `sentAt`; beyond a 60 s gap the points are shifted onto server time and the response returns `clockSkewSeconds`. The app sends `sentAt` and asks the provider to fix a clock more than an hour off.
- **Sign-out (A8/M2):** the app sends its push token with `POST /auth/logout`, and the API removes it for the owner of that refresh token. Unsent location points are cleared at sign-out. The location buffer is read and written one operation at a time (M3).
- **Small:** concurrent payout decisions are refused, not overwritten (W2); mark-paid without a reference is a 400 (W3); the pickup-PIN tamper test flipped a character that sometimes changed nothing (349 misses in 5,000 runs before, 0 after; T1).
- Verification: workspace `pnpm lint`, `pnpm typecheck` and `pnpm test` PASS (API 281/281, shared 8/8). Not run: live Postgres suites (Docker not running); nothing tried on a phone (needs a new app build): the clock-wrong dialog, sign-out push removal, the Earnings tab without payouts.

## Rate limits across the API — 11 Dec 2026

- Before: `@nestjs/throttler` was a dependency but no guard was registered. Nothing limited sign-in guesses, SMS sends, admin password guesses or Google-billed maps calls (QA catalog A1, A4, A5).
- API: a global `AppThrottlerGuard` with the limits in `common/throttling/rate-limits.ts` (listed in DECISIONS item 18). It counts per signed-in user, or per client IP when signed out. Sign-in routes are also capped per IP, admin sign-in per email, refresh per refresh token, and all maps calls share one hourly budget. A refused call returns 429 `RATE_LIMITED` with `retryAfterSeconds` and `Retry-After`. Webhooks and health checks are exempt; the existing 1/s location limit is unchanged.
- SMS codes (client decision): only to Nigerian mobile numbers; at most 3 per phone number (`OTP_DAILY_LIMIT_REACHED`) and 3 per app install (`OTP_DEVICE_DAILY_LIMIT_REACHED`) in any 24 hours, with the time the next code is possible; 600 for the whole app (`OTP_DAILY_CEILING_REACHED`, logged as an error). Checked in the database under one lock; migration `20261211090000_otp_device_limits` adds `otp_codes.device_id`. Replaces the 3-per-10-minutes rule; never per IP. The app sends its install ID with each code request (needs a new app build).
- Config: `TRUST_PROXY_HOPS` (default 1, Caddy), `OTP_MAX_PER_NUMBER_PER_DAY` (3), `OTP_MAX_PER_DEVICE_PER_DAY` (3) and `OTP_MAX_PER_DAY_TOTAL` (600), added to both env examples. Runbook section "Rate limits".
- Apps: no change needed. On a 429 the mobile app shows the server's message; a refused refresh keeps the person signed in; refused location points stay buffered and are resent.
- Verification: workspace lint, typecheck and tests PASS (API 243/243, 31 new in `test/rate-limits.spec.ts`: real HTTP requests through the guard, plus the configured limit on each endpoint). Not checked against a deployed API: the real client IP behind Render or Caddy (see Runbook).

## QA hardening pass (edge cases) — 10 Dec 2026

- Recon and catalog: `docs/qa/EDGE_CASE_CATALOG.md` (architecture map, about 70 edge cases, results). Tests: `apps/api/test/qa-hardening.spec.ts` plus additions to `auth.spec.ts`. Each new test failed before its fix.
- Sign-in: the 5-try limit on SMS codes and PINs is now taken atomically before the code is checked, so parallel guesses cannot get extra tries. A missing or non-string refresh token is a 401, not a 500.
- Dispatch: Ops can manually assign a provider who already had an offer this round (it is reused instead of failing with a 500), including the provider currently holding the offer. Providers whose pending offer the assignment cancels are released at once and told. A provider is never offered their own customer request and cannot go online while one is open. Going online or un-pausing while an offer is pending keeps them RESERVED. A failed matching attempt no longer turns a committed create, decline or returned job into an error; the queue and sweeper retry it.
- Pickup PIN: at most 5 wrong PINs per request in 15 minutes (`PICKUP_PIN_FAILED` events). The fifth locks it (`PICKUP_PIN_LOCKED`) and alerts Operations.
- Privacy: `request.updated` socket payloads no longer carry the PIN hash, the encrypted PIN or the share token. The customer API returns the responder's phone only while the job is active. A provider who hands a job back leaves its socket room.
- Errors: a malformed id is a 404 (was 500). A record that disappeared is a 404 and a duplicate key is a 409. A signed but malformed Paystack webhook is a 400.
- Verification: workspace lint, typecheck and tests PASS (API 212/212, 30 new; shared 6/6). Not run: the Testcontainers/live suites (Docker not running here). No migration and no app change.
- Open, needs a client decision: rate limiting (`@nestjs/throttler` is installed but not wired), a provider handing back a job after cash was collected, a late second online payment, admin "mark paid" on cash jobs, and refunds after the provider was paid.

## Shortest route for towing prices and maps — 7 Dec 2026

- Before: the route was Google's fastest in current traffic, which could detour (Durumi → Jabi came back as 17.8 km) and made towing quotes depend on traffic.
- Client decision: towing prices use the shortest route; the map uses the shortest unless it is more than 20 minutes slower than the fastest.
- API: `computeRoutes` now asks for alternative routes (up to three). `chooseRoute` picks the shortest by distance for `PRICE` and applies the 20-minute rule for `NAVIGATION` (the `/maps/route` default). Google has no "shortest" option, so this is the shortest of its alternatives. Dispatch ETAs (route matrix) are unchanged.
- Verification: API tests PASS (161/161, five new); typecheck and lint PASS. One test failed once in an earlier full run and passed on every rerun (also seen in an earlier change today); not identified. Not checked on Render yet: needs this API deployed.

## Readable status names on screen — 7 Dec 2026

- The API and database keep their codes (`EN_ROUTE`, `IN_PROGRESS`, …); screens now show words.
- Provider app: the job panel and status screen show "Accepted", "Driving to pickup", "At the pickup", "Service in progress" (`jobStatusLabel`). Customer app: the request progress label and the shared status message use the existing customer labels.
- Admin portal: one `label()` helper (`app/admin/labels.ts`) for status pills, the live map, active requests, the request timeline (event and actor), service names, roles and the settings prompts. Payout "Requested" keeps its own wording.
- Verification: mobile and admin-web typecheck and lint PASS. On the Samsung against Render: the job panel showed "Accepted", then "Driving to pickup" after Start driving (RA-20261207-62F809, cancelled afterwards). The admin portal wording was not checked in a browser.

## "No responder accepted" with search again — 7 Dec 2026

- Client decision: when nobody accepts, the customer is told so and chooses to search again or cancel, like Uber and Bolt. The request still becomes `ESCALATED` and Operations still gets the admin alert, so an admin can still assign someone.
- API: `POST /requests/:id/search-again` (owner only, `ESCALATED` only) runs the same new round as the admin re-dispatch and logs `SEARCH_AGAIN`. The customer now gets a push when no one accepts (spec §7.6 asked for one; none was sent).
- App: the tracking sheet shows "No responder accepted your request" with "Search again" and "Cancel request"; history labels it "No responder yet".
- Wording: removed the dash phrasing from the provider "Job cancelled" note and push ("… was cancelled by the customer. You can stop driving to the pickup.") and from the admin manual-assign list.
- Verification: API tests PASS (157/157, four new); API, admin-web and mobile typecheck PASS; lint PASS on changed files. On the Infinix against Render: provider offline → request → the new card with both buttons → Cancel request worked. "Search again" needs this API deployed before it can be tried on the phones.

## Stay signed in through redeploys; provider job note — 7 Dec 2026

- Cause: providers were signed out after an API redeploy. Two things did it. (1) The app deleted the saved session whenever the refresh call failed for any reason, including Render's 502/503 while restarting. (2) The provider app's screens and its background location task can refresh with the same token at the same moment; the API read the second call as a stolen token and revoked every session.
- API: refresh rotation is now atomic and records `rotated_at` (migration `20261208110000_refresh_rotation_grace`). A token rotated in the last 2 minutes gets a new pair instead of triggering reuse detection. Reuse after that, or of a signed-out token, still revokes all sessions; suspended accounts are still refused.
- App: only a 401/403 from `/auth/refresh` ends the session. Other failures say "RoadAid is briefly unavailable" and keep the person signed in.
- Provider screen: the "Job cancelled" / "Job finished" note clears itself after 15 s (tap still dismisses it) and has space above the go-online card.
- Verification: API tests PASS (154/154, six new refresh tests); API and mobile typecheck and lint PASS; migration applied locally. On the Samsung against Render: the cancelled note showed with the new spacing and was gone 15 s later. The redeploy case is not yet checked on a phone: it needs this API version deployed.

## Map route fallback and session-expiry fix — 7 Dec 2026

- Cause of the straight pickup line: on the Render test API, Google's Routes API call fails, so `/maps/route` falls back to a straight line between the two points (`source: STRAIGHT_LINE`). Place search returning nothing and pins showing "Dropped pin" point the same way: the Routes and Geocoding APIs are not enabled or not allowed for the deployed `GOOGLE_MAPS_SERVER_KEY`. Code cannot draw roads without them.
- API: the route response now says why it fell back (`fallbackReason`: `MAPS_KEY_MISSING`, `GOOGLE_<status>` or `GOOGLE_UNREACHABLE`), and Google's refusal for routes, ETAs and reverse geocoding is logged at most once per 10 minutes per API, without the key.
- App (provider job map and customer tracking map): a straight-line fallback is drawn as a thin dotted "direct line" instead of a solid line that looks like a road. The app asks for a road route again every 45 s and switches to the solid road route as soon as one arrives.
- App sign-in: a signed-in request refused with 401 now refreshes using the refresh token in secure storage even if the in-memory session is empty. When there is nothing to refresh with, it reports "Your session has expired", so the screen signs out instead of showing "JWT token verification failed or expired" (seen on the customer phone during the device test).
- Verification: API maps tests PASS (9/9, one new) and lint PASS; mobile typecheck and lint PASS. On the phones against Render: quote and request after the fix, offer, accept, and the dotted line on the provider's active job. The road route itself is not verified: it needs the Google key fix and an API redeploy.

## PIN sign-in to cut SMS cost — 7 Dec 2026

- Client decision: the SMS code is used to sign up, to sign in on a new phone and to reset a forgotten PIN. After that, a 6-digit PIN signs in on that phone.
- API: `POST /auth/pin` sets or replaces the PIN (argon2 hash; easy PINs like 111111 or 123456 are refused). `POST /auth/pin/login` needs the phone, the PIN and the device key that `otp/verify` now returns. Only its hash is stored, in the new `trusted_devices` table (migration `20261208100000_pin_sign_in`), so a PIN alone cannot sign in from another phone. After 5 wrong PINs, PIN sign-in stops until the person verifies an SMS code again. Admin sign-in is unchanged.
- App: after the first SMS code the person chooses a PIN. Returning to the app on that phone shows "Welcome back" with the PIN box, "Forgot PIN? Get a code by SMS" and "Use a different number". Signing out keeps the phone remembered, so the next sign-in is by PIN, not SMS. Typing a remembered number on the phone screen also goes to the PIN instead of sending an SMS.
- Verification: API tests PASS (147/147, nine new PIN tests); shared tests PASS (6/6); API, admin-web and mobile typecheck PASS; lint PASS on the changed files. The live API flow was checked locally with curl: weak PIN refused, PIN set, PIN sign-in, unknown device refused, lock after 5 wrong PINs, unlock by SMS code. The app screens are not yet checked on a device. The migration must be applied when the API is deployed.

## Admin review, admin users, 15 L fuel limit and approved redesign — 7 Dec 2026

- Fuel requests are capped at 15 litres (`MAX_FUEL_LITRES` in `@roadaid/shared`), enforced by the shared request schema on the API and by the app's litre stepper (shortcuts 5 / 10 / 15).
- Provider review is now one decision per provider. The admin can ask for a new upload of any document with a reason. The provider gets a push message, sees "Upload your … again" in the app (which refreshes itself), and the new upload replaces the old one. Approval needs the location, equipment and phone checks ticked (`provider_profiles.review_checks`, migration `20261208090000_provider_review_checks`), no document awaiting re-upload and an ID document. Approval and rejection push the provider.
- Admin users: super admins can add admins, change their role, reset their password and turn access off. Turning access off revokes sessions and drops live sockets at once. Admins cannot change themselves, and the last super admin cannot be removed.
- Admin portal: browser tab reads "RoadAid". The session renews itself with the refresh token. Pages update live (`provider.updated` socket event, plus a 30 s refresh while the tab is visible and on tab focus), with a Live / Reconnecting indicator. A new top bar replaces the sidebar so the portal works on a phone.
- Mobile: the client-approved redesign is applied to the shared UI primitives, home (service rows with live prices), fuel details, tracking (PIN card, ETA badge), completion and rating, and the provider job offer (countdown, earnings breakdown).
- Verification: API tests PASS (138/138); shared tests PASS (6/6); API, admin-web and mobile typecheck PASS; admin-web and mobile lint PASS. The admin review, re-upload, live refresh, admin access-off and phone layout were checked in a browser against a local API. The mobile screens are not yet checked on a device (no device attached). The migration must be applied when the API is deployed.

## Termii Messaging API compliance — 6 Dec 2026

- Audited the Termii provider against developers.termii.com (Messaging API, Token, Sender ID, Error pages).
- OTPs now use the `dnd` channel. The `generic` route is promotional, is not delivered to DND numbers, is blocked on MTN between 8PM and 8AM WAT, and can get the sender ID blocked when used for OTPs.
- The base URL is configurable through `TERMII_BASE_URL`, because Termii gives each account its own base URL on the dashboard. The default is `https://api.ng.termii.com`.
- `to` is sent in international format without `+`. Success now requires `code: "ok"` in the response body, not only HTTP 200. Requests time out after 10 seconds, and the SMS copy takes its expiry from `OTP_TTL_SECONDS`.
- `TERMII_SENDER_ID` is validated to 3–11 characters. The production env template now uses `OTP_TTL_SECONDS=600`, matching the validated default.
- Verification: `test/termii-sms.spec.ts`, `env.spec.ts` and `auth.spec.ts` PASS (19/19); API typecheck PASS; lint PASS on the changed files. Not yet checked against the live Termii API, which needs the account's API key, base URL, an approved sender ID and an enabled DND route.

## Customer map-first UX reconstruction — 3 Dec 2026

- Rebuilt the customer journey using evidence from complete RoadAid and inDrive device recordings rather than source-code inference alone.
- Made the home sheet fixed and content-sized so its heading and service choices cannot scroll away or be clipped; added one authoritative pickup control that links the address shown to the confirmed map coordinate.
- Removed free-text pickup-address editing from service details. Customers now review a map-owned pickup point, preventing the typed-address, displayed-address and submitted-coordinate mismatch observed in device testing.
- Added screen-change scroll restoration and cleared stale home errors when starting a new service, choosing a pickup or opening support.
- Reduced the unassigned dispatch sheet to the current search state, pickup, location freshness, locked total and cancellation. Provider, vehicle, payment and sharing details reveal only after assignment.
- Added native map loading backgrounds/indicators across customer, history, picker and provider maps, plus a branded dark native splash configuration, so slow tiles no longer expose an unexplained black application surface.
- Retained the established RoadAid charcoal, warm-white and amber identity, Abuja boundary, server-owned price and request state, sequential dispatch and one-active-job-per-provider invariant.
- Verification: workspace lint PASS; workspace typecheck PASS; shared tests PASS (5/5); API tests PASS (107/107); Android production bundle export PASS (2,996 modules). Device visual acceptance remains required on a fresh native build because this environment has no Android debugging bridge or connected emulator.

## Mobile location and live-map interaction correction — 3 Dec 2026

- Audited the unified mobile location journey against five public ride-hailing reference repositories and Uber's published mapping/location engineering material. The references were used for interaction and data-flow comparison only; weaker demo patterns such as browser GPS polling, client-exposed map keys and unconditional camera recentering were not copied.
- Replaced the misleading draggable-marker pickup interaction with the mature ride-app pattern: the customer moves the map beneath a fixed centre pin, and RoadAid reverse-geocodes the settled map centre before confirmation.
- Made the customer home map follow a newly resolved GPS or searched pickup instead of leaving the camera at its one-time initial region while only the marker changed.
- Reduced active customer and provider map churn by refreshing road geometry only after meaningful movement (roughly a map block) and fitting the full route once per request/job. Subsequent live GPS points no longer repeatedly seize the camera from the user.
- Preserved the server-enforced Abuja service boundary, authenticated Google Places/Routes access, stale-location messaging, background provider tracking, sequential dispatch and the one-active-job-per-provider invariant.
- Verification: unified mobile ESLint PASS; unified mobile TypeScript typecheck PASS. Physical-device validation is still required for map gesture settlement, GPS accuracy, camera feel, background movement and weak-network recovery.

## OTP delivery failure handling and ten-minute expiry — 2 Dec 2026

- Changed the production OTP lifetime from five minutes to ten minutes (`600` seconds) across the validated configuration, environment template and Termii message copy.
- OTP requests now return a recoverable `OTP_DELIVERY_FAILED` service-unavailable error when the configured SMS provider rejects delivery instead of incorrectly reporting success.
- Failed-delivery OTP records are removed, so provider outages and sender-ID rejections do not consume the phone number's three-request-per-ten-minute allowance.
- Added auth regressions covering the ten-minute expiry and failed-delivery cleanup path; the existing limit of three sends per phone per ten minutes and five verification attempts per OTP remains enforced.

## Public homepage client imagery update — 2 Dec 2026

- Promoted the client-supplied dusk emergency-fuel scene to the public homepage hero so the first image communicates the roadside problem and RoadAid response immediately.
- Produced a wide, high-detail Abuja variant for review, then retained the client-supplied JPEG as the active homepage hero following client preference; the generated variant remains unused for possible later review.
- Retained the existing Abuja provider-and-motorist photograph in the “How it works” section, giving the page both an urgent service moment and a calmer verified-provider interaction.
- Added responsive focal positioning and distinct descriptive alternative text for both images; no product scope, dispatch behavior, money handling or provider-job invariants changed.

## GitHub-gated continuous deployment — 30 Nov 2026

- Extended CI so every push to the protected production branch must pass lint, typecheck, database-backed tests and the workspace build before release images are published.
- API and admin images are now built on GitHub, tagged with the exact commit SHA and published to GitHub Container Registry; the 2-GB Droplet no longer compiles the monorepo.
- Added a serialized production deployment over host-key-verified SSH, a pre-migration PostgreSQL backup, Prisma migration ordering and public health/readiness verification.
- Production Compose now pulls immutable images while retaining the existing PostgreSQL, Redis and Caddy named volumes. The deployment path never runs `docker compose down -v`.
- Verification: production Compose configuration PASS with the example environment; workspace lint PASS; workspace typecheck PASS; shared tests PASS (5/5); API regression suite PASS (106/106); Git whitespace/error check PASS.
- First automated Droplet release preserved the database, produced a verified backup, pulled both commit-tagged images, applied migrations and brought API/admin containers up healthy. Corrected the final public smoke checks to use the deliberately unprefixed `/health` and `/ready` routes.

## Public website and admin route separation — 28 Nov 2026

- Added the approved public informational website scope to `SPEC.md` while retaining the prohibition on customer/provider web apps.
- Added a responsive RoadAid homepage at `/` presenting the three supported services, sequential dispatch journey, provider registration path and honest mobile-testing status.
- Moved the existing operations console from `/` to `/admin`; backend `/admin/*` API routes are unchanged.
- Preserved the established RoadAid charcoal, warm-white and amber identity, used no fabricated testimonials or performance claims, and included keyboard-focus and reduced-motion behavior.
- Verification: full workspace lint PASS, typecheck PASS, tests PASS (102 API + 4 shared), and production build PASS. `/` and `/admin` render successfully at desktop and 390 px mobile widths; Impeccable mechanical detector returned no findings.
- Public-navigation refinement: removed all public links to `/admin`. The admin route remains directly accessible to authorised staff.

## Client commercial policy implementation — 26 Nov 2026

- Restricted each provider account to one verified specialty: fuel dispatch, towing, or vehicle lockout. API and database enforcement prevent a second service from being added.
- Set launch pricing to ₦6,000 plus configured fuel cost, ₦27,500 towing including 5 km then ₦1,500/km, and ₦12,000 basic lockout.
- Locked exact RoadAid fees and provider payouts into the integer-kobo price breakdown: fuel ₦2,500 RoadAid fee; lockout ₦2,000; towing ₦7,500 plus 20% of additional-distance charges.
- Disabled customer online collection by default with `CUSTOMER_ONLINE_PAYMENTS_ENABLED=false`. Paystack code, webhooks and provider commission settlement remain available for a reversible future policy change.
- Verification: Prisma schema validation PASS; workspace lint/typecheck PASS; API regression suite PASS (100/100); shared tests PASS (4/4); Android production bundle export PASS (2,996 modules). The migration deliberately stops if legacy providers already have multiple services so Operations can choose the retained specialty without silent data loss.
- Corrected direct-payment timing after client review: cash is never required before service starts. The responder performs the service, confirms receipt afterwards, and only then closes the job; RoadAid notifies the customer with the recorded amount and dispute path.

## Master/test feature parity audit — 26 Nov 2026

- Reconciled the customer and provider mobile experience so both branches expose the same registration, onboarding, request, tracking, trust, payment, history and account capabilities.
- Promoted hosted CORS behavior, Supabase private-document storage support and admin container packaging to `master` so non-map operational capabilities match `test`.
- Preserved the intentional map-provider split: `master` uses Google Maps/react-native-maps while `test` uses Mapbox/MapLibre. Provider-specific map adapters, dependencies, keys, route/geocoding implementations and map rendering remain branch-specific.
- Verification: workspace lint and typecheck PASS; master API regression suite PASS (98/98); master Android production bundle export PASS (2,996 modules). Test mobile lint/typecheck PASS before its parity commit.

## Master parity without mapping-provider changes — 23 Nov 2026

- Promoted the test branch's mobile accessibility, service icon, EAS/shared-package compatibility, deployment packaging and bootstrap-admin reliability fixes to `master`.
- Added the unified customer/provider visual refinements for role selection, provider verification, service details, price review, active-request identity and request history.
- Intentionally retained master's existing Google Maps implementation. The test branch's MapLibre/Mapbox provider, custom map wrapper and provider-map changes were not promoted.
- Verification: workspace lint and typecheck PASS; API regression suite PASS (98/98); Android production bundle export PASS (2,996 modules).

## Phase 0: Foundation (COMPLETED)
**Status:** Gate Passed / Ready for Phase 1  
**Date:** 13 Nov 2026 (Timeline baseline: 9–11 Nov 2026)

---

### 1. What Was Built
1. **Repository & Tooling Foundation:**
   - Strict TypeScript monorepo using pnpm workspaces (`pnpm@12.18.0`) + Turborepo.
   - Root configuration (`turbo.json`, `pnpm-workspace.yaml`, `.gitignore`, `.env.example`, `README.md`).
   - Project specifications and operational guidance (`SPEC.md`, `AGENTS.md`, `CLAUDE.md`).
   - Architecture & decision registers (`docs/DECISIONS.md`, `docs/decisions/OPEN_DECISIONS.md`, `docs/architecture/ARCHITECTURE.md`, `docs/plan/IMPLEMENTATION_BACKLOG.md`, `docs/plan/RISK_REGISTER.md`).

2. **Shared Package (`packages/shared`):**
   - Domain enums (`Role`, `AdminRole`, `UserStatus`, `ServiceType`, `ApprovalStatus`, `OnboardingStatus`, `ProviderAvailability`, `RequestStatus`, `OfferStatus`, `PaymentStatus`, `CancelledBy`, `PayoutStatus`, `LedgerEntryType`, `VehicleType`, `DocumentType`, `LockType`, `FuelType`).
   - Domain constants (default pricing in integer kobo, dispatch timeout/radius rules, commission basis points, Abuja coordinates).
   - Zod validation schemas and TypeScript DTOs.
   - Comprehensive schema unit test suite.

3. **Backend API (`apps/api`):**
   - NestJS modular monolith with strict environment validation via Zod (`src/config/env.config.ts`).
   - Prisma schema (`prisma/schema.prisma`) mapping all domain tables with snake_case database columns and UUID primary keys.
   - Hand-written SQL migration (`prisma/migrations/20261109000000_init/migration.sql`) implementing PostGIS geometry/geography columns and mandatory database constraints (from SPEC §5.3):
     - `uq_provider_one_active_request`: at most ONE active request per provider.
     - `uq_request_one_pending_offer`: at most ONE pending offer per request.
     - `uq_provider_one_pending_offer`: at most ONE pending offer per provider.
     - Spatial GIST index `idx_provider_locations_gist`.
     - Request status index `idx_requests_status`.
     - Offer expiry index `idx_offers_expiry`.
   - Seed script (`prisma/seed.ts`) seeding bootstrap Super Admin, default pricing rules, dispatch settings, and commission settings.
   - Global HTTP exception filter with standardized error envelope `{ code, message, details?, path, timestamp }`.
   - Global Zod validation pipe.
   - Global REST prefix `/v1` with Swagger/OpenAPI documentation at `/docs`.
   - Health and readiness endpoints (`GET /v1/health` and `GET /v1/ready`).
   - Realtime Gateway skeleton (`src/realtime/realtime.gateway.ts`) using Socket.IO with JWT authentication handshake and rooms (`user:{id}`, `request:{id}`, `admin`).

4. **Frontends:**
   - **Admin Web (`apps/admin-web`):** Next.js 14 App Router, Tailwind CSS, TypeScript, layout with RoadAid branding, live system indicators, production static build verified.
   - **Customer Mobile (`apps/customer-mobile`):** Expo React Native app shell configured for Android/iOS with location permissions and shared domain branding.
   - **Provider Mobile (`apps/provider-mobile`):** Expo React Native app shell configured for Android/iOS with background location permissions, foreground service, and notifications.

5. **Infrastructure & CI/CD:**
   - `infrastructure/docker-compose.yml`: PostgreSQL 16 + PostGIS (`postgis/postgis:16-3.4`) and Redis 7 (`redis:7-alpine`).
   - `infrastructure/docker-compose.prod.yml`: Production compose configuration.
   - `infrastructure/docker/Dockerfile.api` & `Dockerfile.admin`: Multi-stage production container builds.
   - `infrastructure/scripts/backup.sh` & `restore.sh`: Tested automated backup and restore scripts.
   - `.github/workflows/ci.yml`: GitHub Actions pipeline running lint, typecheck, migrations, seed, tests, and build.

---

### 2. How to Run It

1. **Prerequisites:**
   - Node.js >= 20 (`node -v`)
   - pnpm 12 (`npm install -g pnpm`)
   - Docker Desktop running

2. **Start Database & Redis:**
   ```bash
   docker compose up -d
   ```

3. **Install & Build:**
   ```bash
   pnpm install
   pnpm --filter @roadaid/shared build
   pnpm --filter api prisma:generate
   ```

4. **Run Migrations & Seed:**
   ```bash
   pnpm --filter api db:migrate
   pnpm --filter api db:seed
   ```

5. **Run Applications in Development:**
   ```bash
   pnpm dev
   ```
   - API: http://localhost:3000
   - Swagger Docs: http://localhost:3000/docs
   - Health: http://localhost:3000/v1/health
   - Admin Web: http://localhost:3001
   - Customer App: Expo bundler
   - Provider App: Expo bundler

---

### 3. Test Results

- **Shared Package:** `pnpm --filter @roadaid/shared test` (4 passed, 4 total)
- **API Unit Tests:** `pnpm --filter api test` (5 passed, 5 total):
  - `HealthController`: verifies `/health` (status: ok), `/ready` (connected database check), and degraded error handling.
  - `EnvConfig`: verifies strict Zod environment validation and minimum 32-character JWT secret enforcement.
- **Typecheck:** `pnpm typecheck` (6 passed, 6 total across all packages and apps with 0 errors).
- **Production Builds:**
  - `pnpm --filter api build`: successfully compiled with Nest CLI.
  - `pnpm --filter admin-web build`: successfully generated static and optimized pages.

---

### 4. Known Gaps / Next Phase Requirements
- Docker Desktop daemon needs to be running on the host machine to execute containerized Postgres and Redis locally (`docker compose up -d`).
- Next phase: **Phase 1 — Identity, onboarding, admin approvals (12–15 Nov)**:
  - Phone OTP request & verification with SMS provider abstraction (Console / Termii).
  - Admin login with Argon2id password hashing.
  - Customer vehicle management.
  - Provider onboarding wizard, service registration, document uploads with signed URLs, and admin approval workflows.

---

## Phase 0 Review — 13 Nov 2026

**Result:** Gate passed, including live PostGIS migration and seed verification.

- Repaired the missing workspace ESLint toolchain and shared configuration.
- `pnpm lint`: PASS (no errors).
- `pnpm typecheck`: PASS (6/6 workspaces).
- `pnpm test`: PASS (29/29 tests across API and shared packages).
- `pnpm build`: PASS (API and admin production builds).
- `docker compose config --quiet`: PASS; Docker engine and Redis image: PASS.
- PostGIS 3.4 verified; initial migration applied cleanly and seed completed.
- Mandatory one-active-job and one-pending-offer indexes verified directly in PostgreSQL.
- Seed verified: 3 pricing rules, 3 dispatch settings, 3 commission settings and 1 bootstrap admin.

---

## Phase 1: Identity, Onboarding & Admin Approvals

**Status:** Gate passed on physical device
**Date:** 13 Nov 2026

### What Was Built

- OTP auth with rate limiting, expiry, attempt limits, cryptographic production codes and atomic one-time consumption.
- Rotating refresh tokens with reuse detection, Argon2 admin login, device tokens and active-account enforcement.
- Customer profile and ownership-protected vehicle CRUD.
- Provider profile, service applications, document upload/delete, submission and guarded availability.
- Provider mobile flow: OTP, vehicle profile, service selection, document upload, review, submission and review outcomes.
- Admin provider queue/detail with profile, service and document decisions, signed previews and audited mutations.

### Verification

- `pnpm lint`: PASS.
- `pnpm typecheck`: PASS (6/6 workspaces).
- `pnpm test`: PASS (29/29 tests).
- `pnpm build`: PASS.
- Impeccable static UI detector: PASS after resolving all findings.

### Acceptance Gate Evidence — Passed 14 Nov 2026

- On a physical provider phone: register, upload documents and submit.
- In admin: approve FUEL and reject TOWING with a reason.
- Confirm the provider phone displays both decisions and cannot go online without an approved service and fresh location.

The user confirmed the complete physical provider/admin journey, including per-service approve/reject decisions and provider-side reflection. Phase 2 is authorized.

### Mobile Compatibility Update — 14 Nov 2026

- Upgraded provider and customer apps from Expo SDK 52 to SDK 58 (React Native 0.88 / React 19.3).
- Aligned all Expo native modules with `expo install --fix`.
- Expo Doctor: 20/20 checks passed for both mobile apps.
- Removed obsolete SDK 52 app-config fields and missing placeholder asset references.
- Updated removed React Native 0.88 `StatusBar` usage.
- Provider Metro bundler starts successfully on port 8081.
- Full repository typecheck and 29/29 tests pass after the upgrade.

### Phase 1 Device-Test Fix — 14 Nov 2026

- Fixed Prisma `BigInt` response serialization encountered while saving a provider profile.
- Added a global exact-integer JSON serializer for all kobo-valued API responses.
- Unsafe values above JavaScript's exact integer range fail explicitly instead of losing money precision.
- Added three regression tests; API suite passes 28/28 tests.
- Replaced the obsolete React Native pseudo-file multipart upload with SDK 58 `File` + `expo/fetch`.
- Provider mobile lint/typecheck and Expo Doctor (20/20) pass after the upload fix.

### Phase 1 Device-Test Hardening — 14 Nov 2026

- Replaced transient Android document-picker URIs with SDK 58 `File.pickFileAsync` file handles so selected documents retain readable native permissions during upload.
- Added an 8 MB client-side upload check and API multipart limits before files are buffered.
- Added server-side JPEG, PNG, WEBP and PDF signature validation instead of trusting the submitted MIME type.
- Persisted rotating refresh tokens securely and added one-time automatic session refresh for expired access tokens.
- Added a 15-second mobile request timeout with cancellation and clear network errors.
- Made local storage writes, reads and deletes asynchronous, confined storage paths to the upload root and used constant-time signed-URL token comparison.
- Added `PUBLIC_API_URL` so signed document URLs are no longer tied to localhost.
- Full workspace verification: lint PASS, typecheck PASS, tests PASS (30/30), and provider Expo Doctor PASS (20/20), including upload-signature regressions.
- Normalized mobile and admin API base URLs to include the backend `/v1` prefix, preventing `Cannot POST /auth/otp/request` when an environment URL supplies only the host and port.
- Fixed admin document previews/downloads by signing MIME and filename metadata, returning explicit safe response headers, and inferring an extension when a mobile picker supplies no filename extension. Existing uploaded documents receive the correct format through their stored MIME metadata.

---

## Phase 2: Requests and Pricing

**Status:** Gate passed on physical device and admin dashboard
**Started:** 14 Nov 2026

### Backend slices completed

- Quote endpoint for FUEL, TOWING and LOCKOUT with server-owned pricing rules and integer-kobo arithmetic.
- Cross-field validation prevents service types from being paired with the wrong details payload.
- Towing distance fallback uses integer metres; money is rounded in kobo without floating-point monetary calculations.
- Customer request creation recalculates and locks the price server-side, verifies vehicle ownership, stores the PostGIS pickup point and appends the `CREATED` event transactionally.
- Ownership-protected customer request history/detail endpoints.
- Central request state-transition service with row locking, transition-table enforcement, event logging and realtime emission.
- Audited admin pricing-rule endpoints plus admin request queue/detail/event timeline endpoints.
- Phase 2 pricing regression tests added; API suite passes 33/33 tests.

### Interfaces completed

- Customer mobile OTP, service selection, service-specific details, GPS pickup capture, quote confirmation, request submission and history for all three services.
- Admin dashboard pricing controls, request queue, locked-price display and request event timeline in `Africa/Lagos` time.
- Impeccable guidance extended the established RoadAid design language with explicit loading, error, empty and confirmation states.

### Verification

- Full workspace lint and typecheck: PASS.
- API/shared tests: PASS (37 total: API 33, shared 4).
- API and admin production builds: PASS.
- Live journey: PASS for FUEL, TOWING and LOCKOUT with 18 realtime updates and exact integer-kobo commission/earning reconciliation.
- Live PostGIS/API gate data:
  - FUEL quote and locked price: 1,050,000 kobo (`RA-20261114-C6A885`).
  - TOWING quote and locked price: 2,006,850 kobo (`RA-20261114-8DDBD7`).
  - LOCKOUT quote and locked price: 800,000 kobo (`RA-20261114-8985F2`).
  - All three were stored as `REQUESTED` with matching quote and locked prices.

### Acceptance Gate Evidence — Passed 14 Nov 2026

- Physical customer flow produced FUEL, TOWING and LOCKOUT requests with locked prices.
- Admin dashboard screenshot confirmed all three service types in the request queue with their locked prices and `REQUESTED` status.
- Selected request displayed its append-only `CREATED · CUSTOMER` event in the Lagos-time timeline.
- Pricing controls displayed the active integer-kobo rules for all three services.

Phase 3 dispatch is now authorized.

---

## Phase 3: Dispatch

**Status:** Gate passed on physical devices
**Started:** 14 Nov 2026

### Slice 1 — Location and transactional offers

- Provider location endpoint validates device timestamps and upserts the latest PostGIS geography point with server receipt time.
- Location history is written only while a provider has an active request.
- New customer requests transition from `REQUESTED` to `SEARCHING` and enqueue an idempotent BullMQ dispatch job.
- Candidate selection enforces approved provider/service/account, online state, no active request, fresh location, radius, prior-offer exclusion and `FOR UPDATE OF pp SKIP LOCKED`.
- ETA falls back to distance at approximately 30 km/h and uses deterministic distance/workload tie-breaking.
- Only one provider is reserved; the database partial indexes remain the last defense against conflicting offers and assignments.
- Delayed expiry jobs, a 15-second sweeper, orphaned reservation recovery and stalled-search recovery are active.
- Provider accept and decline paths use row locks; acceptance atomically sets the request `ASSIGNED` and provider `BUSY/current_request_id`.
- Provider phone can publish GPS, go online, poll/resync pending offers every five seconds and accept or decline.

### Verification so far

- API and provider mobile typecheck: PASS.
- Existing API regression suite: PASS (33/33).

### Slice 1 remaining-work snapshot

- Provider job status progression and customer/provider cancellation recovery.
- Customer searching/assigned UI, realtime resync and provider contact details.
- Push notification delivery and background offer handling.
- Admin escalation, re-dispatch, manual assignment and cancellation controls.
- Dispatch settings editor and full sweeper/offline behavior.
- Mandatory dispatch authorization, expiry, fallback and 50-request/20-provider concurrency tests.

### Slice 2 — Lifecycle, intervention and concurrency — 14 Nov 2026

- Central request state service now owns provider job progression and releases the provider atomically on completion or cancellation.
- Customer cancellation cancels pending offers, releases reserved/assigned providers and is blocked after arrival as specified.
- Provider app now resyncs the active job and exposes `EN_ROUTE`, `ARRIVED`, `IN_PROGRESS` and `COMPLETED` progression controls.
- Customer app polls live request status, shows assigned provider name/phone and permits cancellation only during allowed states.
- Added dispatch rounds through migration `20261114090000_phase3_dispatch_round`; admin re-dispatch increments the round so previously declined providers can be reconsidered without violating offer uniqueness.
- Admin APIs and dashboard controls now support re-dispatch, eligible-provider discovery, atomic manual assignment and cancellation.
- State-machine/cancellation regression suite added; API suite passes 38/38.
- Added and executed the isolated live 50-request/20-provider concurrency harness with scoped cleanup.
- The first concurrency run exposed premature escalation when all eligible rows were briefly `SKIP LOCKED`; candidate selection now retries when eligible providers remain visible but locked.
- Final live result: 50 requests, 20 providers, 20 pending offers, 20 unique pending providers, zero duplicate-provider offers and zero duplicate-request offers.

### Remaining Phase 3 work

- Push notification delivery/background handling and customer socket integration.
- Provider cancellation-after-acceptance recovery and offline/stale-provider sweeper behavior.
- Admin dispatch settings editor and stronger manual-assignment UX.
- Complete offer expiry, authorization, IDOR, decline-fallback and assignment-race automated suites.
- Two-phone physical dispatch acceptance gate.

### Slice 3 — Recovery, notifications and offer security — 14 Nov 2026

- Provider cancellation after acceptance returns the request to `SEARCHING`, releases the provider and excludes them through the existing accepted offer in the current dispatch round.
- The sweeper now moves idle providers with locations older than 15 minutes to `OFFLINE`.
- Provider job routes now match the contract at `/provider/jobs/current`, `/:id/status` and `/:id/cancel`.
- Notifications persist in the database, emit over Socket.IO and attempt high-priority Expo delivery without affecting dispatch correctness when delivery fails.
- Provider EAS builds register an Android MAX-importance `offers` channel and push token using the EAS project ID embedded in Expo app configuration; Expo Go retains five-second polling fallback.
- Added validated, audited admin dispatch-settings APIs for offer timeout, radius, maximum offers, shortlist size, location staleness and maximum search duration.
- Added offer ownership, expiry, accept and decline regression tests.
- Full verification: workspace lint PASS, typecheck PASS, API tests 43/43, shared tests 4/4, API build PASS and admin production build PASS.

### Gate blockers requiring device/account evidence

- Configure an Expo/EAS project ID and create a provider development build; remote push/background behavior cannot be validated in Expo Go.
- Run the two-provider-phone plus customer-phone fallback demo: first provider declines or times out, second provider accepts, customer sees assignment.

### Slice 4 — Realtime, configuration and build readiness — 14 Nov 2026

- Customer and provider apps now connect to Socket.IO for immediate resync while retaining five-second polling as the delivery-independent fallback.
- Request-room joins now enforce customer/provider ownership or admin role, closing the realtime IDOR path.
- Admin dashboard displays and edits validated dispatch timers, radius, maximum offers and freshness/search limits.
- Expo push responses remove device tokens reported as `DeviceNotRegistered`.
- Added `expo-dev-client`, the notifications config plugin and an internal Android APK development profile in `apps/provider-mobile/eas.json`.
- Added `docs/DEVICE_TESTS.md` with the complete multi-phone dispatch, background, timeout, cancellation, escalation and recovery matrix.
- Impeccable detector: PASS with no findings on the changed admin target.
- Provider Expo Doctor: PASS (20/20).
- API 43/43 tests, admin/provider/customer lint and typecheck: PASS.
- Expo authentication check: `Not logged in`; EAS project initialization and APK creation require the project owner's Expo login.

### Slice 5 — Automated gate hardening — 14 Nov 2026

- Prisma client regenerated successfully after the Phase 3 dispatch-round migration.
- Added automated expiry recovery, provider-cancellation recovery and admin re-dispatch round tests.
- Added Socket.IO request-room tests proving customer ownership enforcement, cross-customer denial and admin access.
- API suite now passes 49/49 tests across 10 suites.
- Live 50-request/20-provider concurrency harness rerun: 20 pending offers, 20 unique providers, zero duplicate-provider offers and zero duplicate-request offers.
- PostgreSQL catalog verification confirms all mandatory partial unique indexes:
  - `uq_provider_one_active_request`
  - `uq_provider_one_pending_offer`
  - `uq_request_one_pending_offer`
- PostGIS and Redis containers were restarted for live verification and remain available.

**Pre-gate evidence request:** Expo account login/project initialization, provider development APK, background push on a locked phone, and the physical customer + two-provider sequential fallback journey.

### Acceptance Gate — Passed 16 Nov 2026

- The user confirmed Phase 3 was tested and authorized the move to Phase 4.
- Phase 3's automated gate remains green: API dispatch/security/recovery tests and the isolated 50-request/20-provider concurrency run pass without duplicate provider or request assignments.

---

## Phase 4: Tracking, Payments, Wallet & Reports

**Status:** In progress
**Started:** 16 Nov 2026

### Slice 1 — Payment and wallet invariants

- Added the Paystack gateway abstraction and transaction initialization using exact integer-kobo amounts.
- Added raw-body HMAC-SHA512 webhook verification, Paystack server-side re-verification, currency/amount matching and replay-safe webhook event storage.
- Paid transactions atomically update the request and create customer-payment and platform-commission ledger entries.
- Provider earnings are credited exactly once when both completion and payment conditions are satisfied, supporting both configured payment modes.
- Provider progression to `IN_PROGRESS` is blocked until payment in `ONLINE_AFTER_ACCEPT` mode.
- Added ledger-derived wallet and earnings APIs, bank-account management and payout requests with row locking, one-pending-request enforcement and balance validation.
- Added batched provider location ingestion (up to 200 points), ordered oldest-first and validated point-by-point for offline recovery.

### Verification so far

- API lint: PASS (pre-existing warnings only).
- API typecheck: PASS.
- API tests: PASS (54/54 across 12 suites).
- New regressions cover invalid Paystack signatures, verified amount mismatch, exact-kobo commission/earning reconciliation, payout-over-balance rejection and payment-gated job progression.

### Remaining Phase 4 work

- Background provider tracking configuration, offline buffer persistence, ETA refresh and customer stale-location UI.
- Customer receipt polish and provider wallet/earnings/payout interfaces.
- Admin live-map, KPI, payment/payout and report dashboard surfaces (the backing APIs and CSV exports are complete).
- Full webhook replay, refund, payout ledger, tracking authorization and device acceptance suites, followed by the paid journey gate for all three services.

### Slice 2 — Finance operations, feedback and reporting — 16 Nov 2026

- Added audited FINANCE/SUPER_ADMIN controls for manual payment, refunds, payout approval/rejection and manual bank-transfer completion.
- Refunds and paid payouts lock their source rows and append exact negative integer-kobo ledger entries, preventing replay from double-writing financial state.
- Failed webhook processing now removes its idempotency reservation so Paystack can retry safely; successfully recorded event IDs still short-circuit replays.
- Added customer rating and dispute endpoints with ownership filtering, terminal-state rules, one-rating/one-dispute enforcement and append-only request events.
- Provider rating aggregates update transactionally with the completed request rating.
- Added admin dashboard KPIs, live provider/job snapshot, payment/payout queues and requests/revenue/providers/payouts reports in JSON or escaped CSV.
- Customer mobile now exposes payment, rating and dispute actions in the live request history; admin request detail exposes manual payment and refund actions.

### Slice 2 verification

- API typecheck: PASS.
- API tests: PASS (59/59 across 13 suites).
- Workspace lint and typecheck: PASS; lint reports seven pre-existing unused-import warnings and no errors.
- API and admin production builds: PASS.
- New coverage includes exact negative refund and payout ledger entries alongside the existing signature, amount and commission reconciliation tests.

### Slice 3 — Background tracking and provider wallet — 16 Nov 2026

- Registered the provider background location task at module scope for locked-phone execution in an EAS development/production build.
- Tracking switches between 30-second/100-metre idle updates and 5-second/10-metre active-job updates, with the Android foreground-service notification required by the platform.
- Added a persistent 200-point offline buffer, five-minute server-window pruning and oldest-first batch replay; only the newest replayed point is emitted as live to customers.
- Background tracking stops while the provider is offline and requires explicit foreground plus background permission before going online.
- Location uploads older than five minutes are now rejected server-side; points with accuracy worse than 200 metres are stored with a warning but excluded from dispatch eligibility.
- Added 30-second server-owned ETA refresh during `EN_ROUTE`, using the specified straight-line/fixed-speed fallback and realtime `request.eta` emission.
- Customer mobile now distinguishes live, delayed (>30 seconds) and connection-lost (>120 seconds) provider positions without presenting stale coordinates as current.
- Provider mobile now includes the ledger-derived available balance, recent earnings, bank-account form, payout request controls and payout history with pending-request protection.
- Impeccable hardening guidance shaped explicit permission, offline-buffer, empty-wallet, disabled-action and stale-location states; its detector reports no findings in the changed mobile screens.

### Slice 3 verification

- API tests: PASS (61/61 across 13 suites), including oldest-first batch replay and the 200-point boundary.
- Workspace lint: PASS with seven pre-existing warnings and no errors.
- Workspace typecheck: PASS (all six workspaces).
- Impeccable detector: PASS (no findings).

### Slice 4 — Admin live operations and finance workspace — 16 Nov 2026

- Added a role-aware admin workspace: OPERATIONS no longer requests forbidden finance resources, FINANCE no longer fails on provider-review resources, and SUPER_ADMIN retains the combined view.
- Added Lagos-day KPI reporting for requests, active/completed jobs, completion rate, online providers, escalations, collected revenue and average acceptance time.
- Added the specification-selected Google Maps React integration with online/busy provider markers, active-request pickup markers and a clear configuration fallback when the browser key is absent.
- Admin sockets now update provider positions in place and debounce broader refreshes for request, alert and availability changes.
- Added payment and payout queues with audited manual-payment, refund, approve/reject and bank-transfer completion controls exposed only to finance-capable roles.
- Added Lagos-time payout timestamps, explicit empty states and date-range CSV downloads for requests, revenue, providers and payouts.
- Hardened report date validation and aligned “today” calculations with `Africa/Lagos` rather than UTC midnight.
- Added the mandatory webhook replay regression: duplicate Paystack event IDs return success without a second gateway verification or ledger write.
- Impeccable guidance shaped responsive metric density, overflow handling, permission-aware surfaces, loading/empty/error states and keyboard-visible controls; the detector reports no findings.

### Slice 4 verification

- API tests: PASS (62/62 across 13 suites), including duplicate-webhook replay.
- Shared tests: PASS (4/4).
- Workspace typecheck: PASS (all six workspaces).
- Workspace lint: PASS; only the seven existing API unused-import warnings remain.
- API and admin production builds: PASS.
- Impeccable detector: PASS (no findings on the admin workspace).

### Slice 5 — Paid-journey gate, receipts and realtime money safety — 16 Nov 2026

- Replaced the broken `pnpm e2e:journey` target (which referenced a missing Jest configuration) with the specification-required HTTP + Socket.IO journey harness.
- The harness creates isolated customer/provider identities, approves one provider for each service, dispatches and accepts sequential offers, records payment, completes each job, observes realtime updates, verifies provider release and asserts exact ledger reconciliation before cleaning up its data.
- Added customer receipt details for completed requests: service, exact total, payment gateway/reference and Lagos-time completion timestamp.
- Customer-owned request responses now include only that customer’s payment receipt metadata.
- Added payment IDOR regressions proving customers cannot initialize or inspect payments belonging to another customer.
- Added the mandatory webhook replay regression and a realtime regression for exact-safe Prisma `BigInt` serialization.
- The live journey exposed Socket.IO attempting to serialize Prisma `BigInt` values during offer acceptance; realtime payload serialization is now centralized and uses the same exact-integer safety policy as REST responses.
- Impeccable hardening guidance shaped the receipt hierarchy and long-reference handling; its detector reports no findings.

### Slice 5 live gate evidence

- `pnpm e2e:journey`: PASS.
- FUEL: 1,050,000 kobo = 157,500 commission + 892,500 provider earning.
- TOWING: 1,578,150 kobo = 236,722 commission + 1,341,428 provider earning.
- LOCKOUT: 800,000 kobo = 120,000 commission + 680,000 provider earning.
- Realtime: 18 `request.updated` events observed across the three journeys.
- All three providers were released from `current_request_id` after completion; test identities and financial rows were removed by scoped cleanup.
- API regression suite: PASS (65/65 across 13 suites).
- Shared tests: PASS (4/4); workspace lint/typecheck and API/admin production builds: PASS.
- Impeccable detector: PASS (no findings on the customer receipt surface).

### Slice 6 — Provider authorization and physical-device gate hardening — 16 Nov 2026

- Added explicit `PROVIDER` role enforcement to dispatch offers, provider job lifecycle, service onboarding mutations, availability and location ingestion routes; customer tokens can no longer invoke provider-only operations.
- Kept provider profile creation available to authenticated users so the documented customer-to-provider onboarding transition remains possible.
- Enforced the specification's maximum location-ingestion rate of one request per provider per second across single-point and batch endpoints, returning `429 LOCATION_RATE_LIMIT` before service work is performed.
- Added authorization and throttling regressions proving a customer role is rejected and rapid repeated provider location calls are blocked.
- Expanded `docs/DEVICE_TESTS.md` into the Phase 4 physical acceptance script covering locked-phone tracking, 30/120-second stale states, offline buffering and oldest-first replay, exact receipts/ledger reconciliation, wallet/payout behavior and battery-saver evidence.

### Slice 6 verification

- API regression suite: PASS (67/67 across 14 suites).
- `pnpm e2e:journey`: PASS for FUEL, TOWING and LOCKOUT with exact integer-kobo reconciliation and 18 realtime updates.
- Workspace typecheck: PASS (all six workspaces).
- Workspace lint: PASS with no errors; six unrelated pre-existing unused-import warnings remain.
- Phase 4 automated gates are green. The remaining acceptance item is execution and evidence capture for the physical-device cases in `docs/DEVICE_TESTS.md`.

### Slice 7 — Admin session-expiry hardening — 19 Nov 2026

- Fixed the admin dashboard restoring an expired JWT from browser storage and continuing to render protected surfaces with failed data requests.
- Admin JWT metadata is now validated before session restoration; malformed or expired tokens are removed before any dashboard request is made.
- Active sessions now end at the token's server-issued `exp` time, and every authenticated API `401` (including CSV reports) centrally clears the session and protected dashboard data.
- Expired sessions return to the sign-in screen with a specific recovery message instead of showing an authenticated dashboard with `JWT token verification failed or expired`.

### Slice 7 verification

- Admin lint: PASS with no warnings or errors.
- Admin typecheck: PASS.
- Admin production build: PASS.
- Impeccable detector: PASS (no findings on the changed session and error-state surface).

### Cross-surface brand integration — 19 Nov 2026

- Adopted the V2 RoadAid shield, route and location-pin mark across the customer app, provider app and admin dashboard.
- Replaced the temporary `RA` monograms with the real brand asset and configured it for both Expo launcher icons and Android adaptive icons.
- Standardised the V2 palette across all three interfaces: amber `#F4AE3E`, green `#64CF99`, ink `#191D23`, dark surface `#252A32`, canvas `#F6F7F5`, muted `#6B7280` and danger `#EC6969`.
- Preserved all existing product flows, dispatch behavior and the frozen three-service scope.
- Customer/provider lint and typecheck pass; Expo resolves both app-icon configurations; admin lint, typecheck and production build pass; the Impeccable detector reports no mechanical findings.

### Approved scope change — unified RoadAid mobile app — 19 Nov 2026

- Replaced the separate shipping-app model with one Expo workspace package named `mobile`, using the existing provider-capable native project so background location, notifications and EAS development builds remain available.
- Added a unified entry choice for Customer or Provider use. New identities may select provider registration during their first authenticated session; an established Customer account cannot self-promote.
- Provider accounts can switch between Provider and Customer modes without a second login. Customer accounts never receive the Provider-mode switch or provider operations.
- Moved the complete customer request, tracking, payment, receipt, rating and dispute experience into the unified app and connected it to the same rotating mobile session used by Provider mode.
- Expanded customer API authorization to `PROVIDER` accounts while retaining ownership checks. Realtime request rooms now authorize a provider as either the request's customer or assigned provider.
- Provider accounts must be offline and have no active provider job before creating a customer request, preserving safe availability behavior and the one-active-job invariant.
- Push registration now records the account's authoritative role, and provider background-location permissions are still requested only when going online in Provider mode.
- Renamed the Expo display app and slug to `RoadAid` / `roadaid`. The existing provider bundle identifiers and EAS project are retained as the upgrade path; the legacy customer source is retained temporarily but excluded from the pnpm workspace and all build gates.
- Updated `SPEC.md`, `PRODUCT.md`, `docs/DECISIONS.md`, `README.md` and the physical-device test instructions for the approved asymmetric role model.

### Unified-app verification

- Workspace lint: PASS across five packages; only five unrelated pre-existing API unused-import warnings remain.
- Workspace typecheck: PASS across all five active packages.
- API/shared tests: PASS (72 API + 4 shared), including provider access to customer capabilities, realtime dual ownership, first-session provider enrollment and established-customer conversion rejection.
- Expo public configuration resolves the unified `RoadAid` app with provider background-location capabilities.
- `pnpm e2e:journey`: PASS for FUEL, TOWING and LOCKOUT with exact integer-kobo ledger reconciliation and 18 realtime updates.
- Remaining acceptance work: install the unified EAS development build on both physical phones and rerun the updated role-switch plus locked-phone/offline matrix in `docs/DEVICE_TESTS.md`.

### Client-requested active-service experience — 19 Nov 2026

- Added service-specific customer language and vector visuals: dispatch rider/motorcycle for FUEL, tow operator/tow truck for TOWING and roadside technician/tools for LOCKOUT, while retaining the single secured provider domain role.
- Reworked assigned and active requests around the supplied interaction reference using RoadAid's own visual system: service headline, ETA, seven-step progress strip, responder identity, one-tap phone action and live map.
- Added pickup coordinates to customer-owned request responses so restored requests can render both the customer and responder markers without trusting stale client state.
- Added explicit live, delayed (>30 seconds) and disconnected (>120 seconds) map states and preserved the existing payment, cancellation, receipt, rating and dispute actions.
- Added `react-native-maps`, `react-native-svg` and `lucide-react-native`; code-native vector icons were selected over generated raster imagery so service symbols stay crisp, accessible and consistent across screen densities.

### Active-service verification

- Unified mobile lint and typecheck: PASS.
- API typecheck and regression suite: PASS (72/72).
- Live FUEL, TOWING and LOCKOUT paid journeys: PASS with exact integer-kobo reconciliation and 18 realtime updates.
- Physical visual QA remains part of the Phase 4 unified-device gate.

---

## Phase 5: Freeze and Hardening

**Status:** Implementation complete; physical release evidence remains pending
**Started:** 20 Nov 2026

### Slice 1 — Production security and release safety

- Production environment validation now fails closed when `CORS_ORIGINS` is absent, a fixed development OTP is configured, console SMS is selected, Termii or Paystack credentials are absent, development JWT secrets are reused, or the default bootstrap password remains active.
- Production browser CORS is restricted to the configured allowlist while native clients without an Origin header remain supported.
- Swagger remains available for development contract work but is no longer exposed by a production API process.
- `/ready` now raises service-unavailable semantics when PostgreSQL cannot answer instead of returning a misleading HTTP 200 degraded response.
- Secret scanning found only documented placeholders/test fixtures; no committed live-looking credential was found.

### Slice 2 — Backup, recovery and deployment hardening

- Production Compose now requires explicit PostgreSQL and Redis passwords instead of silently accepting repository defaults.
- The authenticated Redis health check now uses the configured password.
- Backup and restore scripts accept explicit container/user/database targets, validate the container and gzip archive, reject empty backups and require `CONFIRM_RESTORE=RESTORE` before destructive restoration.
- Removed obsolete Compose version declarations.

### Slice 3 — Documentation and operational handoff

- Added `docs/API.md` with authentication, ownership, exact-kobo, realtime and recovery contracts.
- Added `docs/RUNBOOK.md` with deployment, rollback, backup/restore, stuck-dispatch, payment-incident, outage and secret-rotation procedures.
- Added `docs/ADMIN_GUIDE.md` with role-specific provider, dispatch, finance and reporting procedures.
- Added `docs/HANDOVER.md` with client-owned accounts, environment ownership, release cadence, known limitations and final evidence requirements.
- Updated the README for the unified Customer/Provider mobile application, development-client startup and exact-kobo journey command.

### Phase 5 verification

- Workspace lint: PASS with no warnings or errors.
- Workspace typecheck: PASS across all five active packages.
- API/shared regression suites: PASS (74 API + 4 shared).
- API and admin production builds: PASS.
- Live `pnpm e2e:journey`: PASS for FUEL, TOWING and LOCKOUT with 18 realtime updates and exact integer-kobo reconciliation:
  - FUEL: 1,050,000 = 157,500 commission + 892,500 provider earning.
  - TOWING: 1,578,150 = 236,722 commission + 1,341,428 provider earning.
  - LOCKOUT: 800,000 = 120,000 commission + 680,000 provider earning.
- Impeccable native hardening review was applied to the current map-first unified-app work; automated lint/typecheck pass. Physical-device visual, accessibility, background and battery-saver evidence is still required.

### Remaining acceptance evidence

- Complete the updated unified-app device matrix in `docs/DEVICE_TESTS.md`, including smallest supported screen, large text, TalkBack/VoiceOver, keyboard-open sheets, locked-phone push/location, weak/offline recovery and battery saver.
- Run and record a production-like Compose deployment using a real secret file, then perform the documented backup/restore and rollback drills in an isolated environment.
- Freeze new feature work after acceptance; subsequent changes are release defects, security fixes or store-readiness work only.

### Slice 4 — Uber/Bolt-style journey refinements — 20 Nov 2026

- Added authenticated, server-side Google Places autocomplete, place resolution, reverse geocoding and Google Routes integration with request timeouts, bounded coordinate validation and deterministic routing fallback.
- Replaced coordinate-first customer entry with a searchable, draggable-pin confirmation screen for pickup and towing destination while preserving manual/GPS recovery.
- Towing pricing now uses server route distance when configured; all prices, balances and daily earnings remain integer kobo.
- Active customer and provider maps render road geometry and fit both endpoints without a permanently controlled camera.
- Customer dispatch messaging now reflects recorded sequential-offer events, including review, decline/expiry retry and operations escalation.
- Payment return now polls authoritative server status on foreground, prevents duplicate payment taps while verification is pending and clearly tells the customer not to pay twice.
- Provider command center now reports GPS accuracy/freshness, resyncs both offers and active job after every accept/decline attempt, and shows Lagos-day paid-job count and earnings.
- Added explicit destructive cancellation confirmation and expanded accessible labels/live status announcements.
- Extended physical-device acceptance instructions for location search, pin confirmation, route pricing, map camera behavior, payment return and the limits of a two-phone Phase 3 run.

### Slice 4 verification

- Workspace lint: PASS with no warnings or errors.
- Workspace typecheck: PASS across all five active packages.
- API/shared regression suites: PASS (77 API + 4 shared), including Maps validation/fallback and route-backed towing pricing.
- API and admin production builds: PASS.
- Physical-device validation remains required for native Places interaction, draggable-pin behavior, map camera animation and Paystack app-return behavior; the exact evidence steps are in `docs/DEVICE_TESTS.md`.

### Slice 5 — Cash collection and commission settlement — 20 Nov 2026

- Added customer choice between secure in-app payment and cash to the assigned provider, captured before request submission.
- Cash jobs show the exact locked amount to both parties; the provider can confirm receipt only after arrival, and service cannot begin before confirmation.
- Cash confirmation records a MANUAL customer payment and an exact negative provider commission ledger entry. It does not credit provider earnings because the provider already holds the gross cash.
- Provider wallet now exposes total cash commission due and each unsettled request. Providers can pay an individual commission through Paystack, with foreground verification and duplicate-payment suppression.
- Verified commission settlement adds one equal positive adjustment, reducing provider debt. Cash debt participates in the ledger-derived available balance, so it offsets online earnings and constrains payouts.
- Added ownership, exact-kobo cash commission and duplicate-safe settlement coverage; expanded the physical-device matrix for the full cash journey.

### Slice 5 verification

- Workspace lint: PASS with no warnings or errors.
- Workspace typecheck: PASS across all five active packages.
- API/shared regression suites: PASS (80 API + 4 shared), including assigned-provider ownership, exact cash commission debt and idempotent commission settlement.
- API and admin production builds: PASS.
- Existing live FUEL, TOWING and LOCKOUT Paystack journeys: PASS with 18 realtime updates and exact integer-kobo reconciliation.
- Physical-device cash handover and real Paystack commission settlement remain acceptance evidence to capture using `docs/DEVICE_TESTS.md`; automated tests use the gateway abstraction and do not claim a real bank transaction occurred.

### Slice 6 — Cash commission exposure controls — 20 Nov 2026

- Added the integer-kobo `CASH_COMMISSION_LIMIT_KOBO` policy with a ₦50,000 default and exposed debt, limit, remaining allowance and blocked status in the provider wallet.
- Providers at or above the ceiling cannot go online or enter automatic dispatch candidate results. An active job is never interrupted; the provider is returned offline after completion if the ceiling has been reached.
- Provider mode clearly explains the block and removes its go-online action until verified repayment reduces debt below the threshold.
- Cash confirmation sends an immediate high-priority repayment notification. A server reminder pass runs on startup and every six hours, with database-backed 24-hour deduplication per provider.
- Added automated coverage proving an otherwise eligible provider cannot go online at the exact debt ceiling.

### Slice 6 verification

- Workspace lint and typecheck: PASS.
- API/shared regression suites: PASS (81 API + 4 shared).

### Phase 5 marketplace trust and notification hardening — 20 Nov 2026

- Added a per-request four-digit pickup PIN with AES-256-GCM encryption, a separate keyed verifier and customer-only plaintext retrieval. Providers must verify it before marking arrival; provider payloads strip all PIN secrets and private share tokens.
- Enriched the assigned-provider customer experience with verified provider identity, rating, completed-job count and service vehicle details.
- Added server-calculated offer economics (customer price, commission and provider net) using integer kobo arithmetic, alongside payment mode, ETA and distance context.
- Added an authenticated customer/provider notification inbox API with ownership-scoped list, mark-one-read and mark-all-read operations, plus a customer mobile inbox entry point.
- Added database fields and migration groundwork for beneficiary, scheduling, private request sharing and reciprocal ratings without exposing unfinished flows in the mobile UI.
- Verification: Prisma client generation PASS; workspace lint/typecheck/build PASS; full API regression suite PASS (86/86), including pickup-PIN cryptography and notification ownership tests.

### Phase 5 delegated, scheduled and support experience — 20 Nov 2026

- Added beneficiary booking with validated Nigerian contact details carried through the customer review, provider active-job handoff and request history.
- Added scheduled requests for one hour or the next day in mobile, with server validation for the 30-minute to 30-day window, delayed BullMQ activation and database sweeper recovery after Redis loss or process restarts.
- Added private request-status sharing through a random 128-bit token and an explicit redacted public projection that excludes account, payment, event and pickup-PIN secrets.
- Added provider job history and one-time provider-to-customer ratings for completed assigned jobs.
- Added provider notification inbox read controls alongside the customer inbox.
- Added persisted customer/provider support cases, request ownership validation, an Operations queue, audited status changes and admin dashboard controls.
- Verification: Prisma generation, workspace lint/typecheck/build PASS; API regression suite PASS (95/95), including scheduled-window, private-share, reciprocal-rating and support ownership assertions.

### Phase 5 operations control-centre redesign — 22 Nov 2026

- Replaced the single scrolling admin page with a role-aware Operations application shell covering Overview, Requests, Providers, Customers, Finance, Support, Configuration and Audit Log.
- Added an urgent-work queue with badges for escalated requests, submitted provider applications, open support cases and pending payouts.
- Added local search and status filtering for request and provider queues, customer account visibility, stored notification history and clearer empty/loading/error states.
- Added marketplace-health measures for offer acceptance, cancellations, support workload and payout backlog alongside live operational KPIs.
- Added audited per-service commission configuration using integer basis points; existing jobs retain their locked commission snapshot.
- Enriched provider review with completed jobs, provider cancellations, commission debt/blocking state and wallet balance.
- Verification: workspace lint/typecheck/build PASS; API regression suite PASS (98/98), including audited commission validation and redacted notification-history coverage.
- Commission-sensitive targeted suites: PASS (41/41 across dispatch, provider availability, request state, payments and wallet).
- API and admin production builds: PASS.
- Physical push delivery, 24-hour reminder deduplication and at-limit device behavior remain listed acceptance evidence in `docs/DEVICE_TESTS.md`.

### Unified mobile experience refinement — 23 Nov 2026

- Extended the map-first RoadAid direction across customer and provider flows using the interaction patterns common to mature ride-hailing apps: a single dominant action, progressive disclosure, high-contrast status, and compact supporting actions.
- Refined provider registration with service-specific capability icons, clear role selection, segmented verification progress and explicit document upload/verified states.
- Refined customer service details and price review with service identity carried between screens, and converted request history into scannable service cards with status, payment and live-tracking context.
- Kept RoadAid's charcoal, warm-white and amber identity; no competitor branding or out-of-scope services were introduced.
- Verification: workspace lint and typecheck PASS; API regression suite PASS (99/99); Android production bundle export PASS (3,034 modules). Device visual acceptance remains required on the fresh EAS build because native map rendering cannot be validated in the TypeScript toolchain.

### Phase 5 location-pipeline reliability — 26 Nov 2026

- Made latest-provider-location writes monotonic by device `recorded_at`, so delayed offline-buffer delivery cannot move the authoritative position backwards or publish a stale point to customers.
- Added idempotent active-job history storage with a unique provider/timestamp key; the migration safely removes pre-existing retry duplicates before creating the constraint.
- Replaced per-point buffered replay transactions with one validated, ordered bulk-history insert plus one latest-position upsert for batches of up to 200 points.
- Preserved server-owned 30-second ETA refresh and request-room location fan-out for the newest accepted batch point.
- Request-room joins now send the latest stored assigned-provider position directly to the joining socket, giving customer reconnects an immediate map snapshot before the next live GPS event.
- Verification: workspace lint and typecheck PASS; Prisma schema validation PASS; focused provider/realtime regressions PASS (23/23); full API regression suite PASS (102/102).

### Production edge and deployment hardening — 28 Nov 2026

- Added Caddy as the sole public edge for `roadaid.ng`, `www.roadaid.ng` and `api.roadaid.ng`, with automatic HTTPS, persistent certificate state, compression and baseline response headers.
- Removed direct host exposure of the API and Next.js ports; PostgreSQL and Redis remain container-network only.
- Added production health checks and explicit migration ordering. Normal API restarts no longer run the seed script; administrator bootstrap is an explicit one-time tools-profile command.
- Made the admin API URL and Google Maps browser key available at Next.js build time and restored frozen-lockfile Docker builds.
- Tuned containerized PostgreSQL/Redis for the initial 2-GB Droplet budget and retained Redis AOF persistence.
- Added a complete first-deployment guide covering client-owned accounts, SSH, reserved IP/firewalls, swap, Docker, private Git access, secrets, OneBit DNS, Google Maps key restrictions, storage, EAS builds, integration setup, verification, backups, release and capacity monitoring.
- Verification: production Compose configuration renders successfully using the checked-in example environment; workspace lint and typecheck PASS; API/shared regressions PASS (102 API + 4 shared); workspace production build PASS. A local Docker image build could not run because Docker Desktop's engine was not running, so the guide requires the image build on the provisioned Ubuntu host before deployment.
- Corrected the admin production image after first Droplet startup exposed a pnpm workspace runtime-path failure. The image now carries the admin workspace dependency links and shared package, and starts the app-local Next executable instead of looking for a non-existent root-level executable.

### Expo SDK 58 Android release hardening — 2 Dec 2026

- Diagnosed the preview APK cold-start failure from an Android bug report: SDK 58 release minification removed constructors that AndroidX WorkManager and Room instantiate through reflection, causing `InitializationProvider` to terminate the process before React Native started.
- Added Expo's build-properties plugin and the verified Room/WorkManager R8 keep rules for preview and production Android builds.
- The rules also protect the same constructor paths used by WorkManager-based Expo modules if they are introduced later; RoadAid does not currently depend directly on the separately affected Expo GL/UI modules.
- Added the SDK-compatible `expo-system-ui` native module so the configured light interface style is applied without an Android prebuild warning.

### Public homepage redesign — 29 Nov 2026

- Rebuilt the public RoadAid homepage around a bright, editorial mobility-site structure with a compact header, oversized centered promise, paired customer/provider actions, large original Abuja roadside-assistance photography and spacious service content.
- Preserved RoadAid's shield mark, charcoal/warm-white/amber identity, “BUILT FOR CERTAINTY” tagline and the three in-scope services only: fuel delivery, towing and vehicle lockout.
- Kept provider messaging aligned with sequential dispatch and the one-active-job-per-provider invariant; no external performance claims, testimonials or unsupported services were introduced.
- Added responsive desktop/mobile layouts, visible keyboard focus, reduced-motion-safe styling and descriptive hero-image alternative text.
- Verification: admin production build PASS; workspace typecheck PASS; desktop (1440×1000) and mobile (390×844) browser visual checks PASS.

### Abuja service-area enforcement — 29 Nov 2026

- Replaced the soft Abuja search bias with one shared, fixed Abuja metropolitan pilot boundary used by mobile and server code.
- Restricted Google Places autocomplete results to the service rectangle and rejected resolved places, reverse-geocoded pins, customer GPS choices and dragged pins outside the area.
- Enforced the same boundary independently in shared quote/request schemas and the pricing service for both pickup and towing destination, preventing direct API bypasses.
- Kept provider location reporting and active-job routing unrestricted so responders remain visible and can return safely if they travel outside the customer service boundary.
- Added clear mobile recovery copy and automatic map recentering without changing dispatch, money or one-active-job invariants.
- Verification: workspace lint PASS; workspace typecheck PASS; shared tests PASS (5/5); full API regression suite PASS (106/106), including autocomplete payload, reverse-geocode, place-resolution and pricing boundary coverage.

### Dispatch worker stall recovery — 5 Dec 2026

- Fixed a production failure mode where a request could remain `SEARCHING` when Redis accepted `dispatch:next` but the BullMQ worker did not consume the job.
- Immediate dispatch triggers now retain the durable BullMQ job and also run the idempotent matcher in the API process. Existing row locks, pending-offer constraints and provider reservations keep concurrent queue/inline execution safe and preserve the one-active-job-per-provider invariant.
- Applied the same recovery path to initial matching, offer decline/expiry, provider cancellation, admin re-dispatch and the stalled-request sweeper.
- Added explicit Redis/worker readiness and failure logs so Render exposes queue startup and job-processing failures without revealing secrets.
- Verification: API lint PASS; API typecheck PASS; dispatch regression suite PASS (13/13), including queue-success and Redis-enqueue-failure recovery tests.

### Existing journey reliability and mobile closure — 5 Dec 2026

- Verified the shared backend/mobile audit against the current source and separated confirmed defects from stale findings and product-expansion suggestions.
- Hardened BullMQ dispatch with bounded exponential retries, failed-job removal and explicit worker concurrency while retaining database row locks and the one-active-job-per-provider constraints.
- Preserved the offer ETA on assignment, kept the original search deadline when a provider returns a job, cleared stale provider/ETA/PIN state, and moved pickup-PIN verification into the same transaction as the ARRIVED transition.
- Enforced cash collection before a provider can complete a cash job and unified online, manual and completion-time commission/earning calculations through the locked integer-kobo commercial split.
- Serialized customer payment initialization on the request row and reused an existing pending charge instead of creating duplicate Paystack attempts.
- Added provider go-offline control, foreground live-position updates, offer-expiry disabling, provider-cancellation confirmation and active-job response merging so pickup, route and customer details no longer disappear after a status action.
- Added customer notifications for en-route, arrived, in-progress, completed and provider-returned journeys; cancelled pending offers now notify the reserved provider in real time.
- Corrected customer escalation and provider-returned copy, hid stale ETA after arrival, retained the pickup PIN at arrival, routed post-completion users to the receipt/rating history, stopped rendering active tracking on terminal jobs and surfaced failed/refunded payment recovery.
- Verification: API/mobile lint PASS; API/mobile typecheck PASS; full API regression suite PASS (110/110); focused dispatch, payment, request-state and realtime suites PASS (37/37).

### Uber reference comparison — 5 Dec 2026

- Compared RoadAid with the supplied Uber system-design repository and separate Expo UI archive, treating both as reference material rather than product instructions.
- Adopted customer-scoped request idempotency so mobile retries and repeated taps reuse the original roadside request instead of creating duplicate jobs; the database constraint remains authoritative during concurrent submissions.
- Replaced numeric rating entry with an accessible five-star selector while preserving RoadAid's existing review and dispute flow.
- Rejected out-of-scope reference features including broadcast dispatch, surge pricing, chat, passenger rides and pre-request driver browsing; retained PostGIS-authoritative sequential dispatch and the one-active-job-per-provider invariant.
- Verification: API and mobile typechecks PASS; API and mobile lint PASS; full API regression suite PASS (110/110). Prisma client regeneration was blocked by a Windows file lock, but the migration and new queries do not depend on generated accessors.
### Dashboard schema mismatch recovery

- The default API container startup applies pending migrations before accepting traffic. Unexpected database errors are logged on the server and return a generic error to clients.

### Active trip tracking and route controls — 5 Dec 2026

- Confirmed live fuel offer and assignment on both Android phones.
- Joined newly created requests to the customer socket room so provider location updates reach the active map immediately.
- Added a responder map recenter control and kept provider pickup route guidance inside RoadAid.
- Reworked the live customer and provider sheets around a map-first compact summary with expandable secondary details, following the supplied Expo RideLayout pattern. Hid stale ETA when responder location is delayed and corrected the fuel responder label.
- Corrected the active map sheet's bottom alignment after device inspection exposed a large gap beneath the sheet. The customer build was visually checked on a connected Android phone.
- Checked the Infinix installation after an apparent logout: both encrypted session keys were still present, and a fresh launch restored the authenticated app after its brief startup screen. Added a session-restoring gate so the sign-in form is not shown before SecureStore reads finish; restoration failures now show a specific recovery message. Mobile typecheck, lint and diff check PASS.
- Demo UI pass on connected Infinix: fixed the home service sheet clipping below Android navigation by giving it a measured height and scrollable content, keeping Fuel/Towing/Lockout plus Activity/Help accessible. Positioned the GPS control above the sheet. Applied Android safe-area insets to the pickup map search and confirm controls, corrected destination confirmation copy, and replaced coordinate/dropped-pin fallback labels with a clear pinned-location label. Device screenshots confirmed the home and picker layouts.

### Trip lifecycle audit and fixes — 5 Dec 2026

- Audited backend and Expo app against a full trip lifecycle; gap table in `docs/TRIP_LIFECYCLE_AUDIT.md`.
- Background provider location uploads now refresh an expired access token (15 min TTL) instead of failing until the app is reopened, so backgrounded providers stay eligible for dispatch and visible to customers.
- Realtime sockets read the current access token on every reconnect; the API now rejects sockets with an invalid/expired token (`auth.error` + disconnect) and the app refreshes and reconnects instead of staying silently anonymous.
- A provider returning a job restarts the search window (`search_started_at`, offer budget) so long trips cascade to the next responder instead of escalating immediately; the returning provider stays excluded for that round.
- Customer or admin cancellation now notifies the assigned provider (`job.cancelled` socket event to the provider's user room, plus inbox/push). The provider app explains why a job ended (cancelled by customer/Operations, or completed with amount). Provider job history now includes `cancelledBy` (additive field).
- The customer map only shows a position from the currently assigned responder, so a previous responder's last point is never shown as live after a hand-back.
- `pnpm e2e:journey` now drives the production default cash flow for fuel, towing and lockout (live location, wrong-PIN rejection, cash collection, exact kobo ledger), plus a 30-minute hand-back cascade, customer cancellation reaching the provider, and invalid socket token rejection. The hand-back check was confirmed to fail against the previous code.
- Verification: `pnpm test` PASS (API 115/115, shared 5/5), `pnpm typecheck` PASS, `pnpm lint` PASS, `pnpm e2e:journey` PASS against PostgreSQL 16 + PostGIS, Redis 7 and the built API.
- No migration or new env vars.

### Device UI pass in Abuja — 5 Dec 2026

Ran a full customer fuel journey on the connected Samsung in Abuja against the local API: search → escalation → cancel → new request → offer → accept → en route with live responder movement → PIN arrival (wrong PIN rejected) → in progress → completion refused before cash → cash collected → completed receipt. The provider side was played through the API because the Infinix stayed locked.

Fixed from what the phone showed:

- **Theme**
  - Maps are pinned to the light style to match the app's light theme. Before this, Google Maps followed the phone's dark mode, leaving status bar icons unreadable.
  - Map screens use dark status bar icons.
- **Layout**
  - Trip sheets size from the real window height instead of percentages. Percentages didn't resolve inside the absolutely positioned sheet, which hid Contact Operations and Cancel below the fold.
  - Sheets clear the transparent Android navigation bar.
  - The home sheet sizes to its content, and the locate button follows it.
- **Map**
  - The route fit waits for the map to be ready and pads by the measured sheet height, so the responder and pickup are never hidden behind the sheet, including after a cold start.
  - The responder is drawn as a branded marker, because Android ignored the dark pin colour and drew a generic blue pin.
- **Quote screen**
  - The total and the Request button are pinned to the bottom of the screen.
  - The timing choice sits above the payment note.
  - The button reads "Schedule assistance" for later bookings.
- **Trip states**
  - Escalation copy no longer mentions "another responder" when none was tried, and offers Contact Operations.
  - The live chip shows only once a responder is assigned.
  - After arrival the pickup PIN and route link are hidden, and the cash amount due is shown instead.
- **Activity**
  - Cancelled requests show "No charge" and no share button.
  - Cash receipts read "Cash to responder" instead of the internal reference.
  - Customer screens show readable service, status and payment labels instead of enum names.
  - Provider offer, job, history, service, document and payout labels are readable too.
- **Sign-in**
  - Phone input is normalised to +234 and limited to 10 digits.
  - The OTP step has Resend and Use a different number, and Android Back returns to the phone step instead of leaving the app.
  - A failed network call shows a plain "can't be reached" message instead of the raw Java error.
- **Addresses:** when the API has no maps key, the device geocoder supplies the address before falling back to the pinned-location label (`address.ts`).

Verification:

- `pnpm test` PASS (API 115/115, shared 5/5), `pnpm typecheck` PASS, `pnpm lint` PASS.

### Two-phone live journey — 6 Dec 2026

Ran the journey with real devices on both sides: the Infinix as provider (+2348200000001, local test account) and the Samsung as customer, both in Abuja, against the local API. Covered offer → accept → start driving → PIN arrival → start service → cash → complete → receipt, plus an expired offer and a customer cancellation of an en-route job.

**Backend fix: requests stuck in SEARCHING**

- If the only nearby provider had already been offered this round and declined or let it expire, the eligibility check still counted them.
- Dispatch then retried every 250 ms for the full search window (10 min), so the customer saw "Finding the best responder" the whole time.
- The check now applies the same this-round exclusion as candidate selection, so the request escalates to Operations immediately.
- Retries still happen when eligible providers are only hidden by `SKIP LOCKED`.
- New unit test in `dispatch.spec.ts`.

**Provider UI fixes**

- The map follows the provider's GPS fix instead of the default view, and re-centres when a job ends.
- The offer countdown stays visible next to a long pickup address.
- `mapFit.ts` sets a minimum zoom span when fitting a route, so very short routes no longer zoom to street level, where GPS jitter detached the marker from the route.
- The map re-fits when the sheet changes size with the trip status.
- The sheet lifts above the keyboard during pickup PIN entry; edge-to-edge Android doesn't resize the window for the keyboard. The PIN field now has spacing above it.
- The pickup route button is hidden after arrival.
- Confirming cash now needs a "Received ₦X in cash?" confirmation, and the header shows "Cash received" afterwards.

**Customer UI fixes**

- The sheet shows "Cash payment confirmed" once the provider records cash.
- Activity has a "Request roadside help" button at the top instead of a link below the whole history.

**Verification**

- `pnpm test` PASS (API 116/116, shared 5/5), `pnpm typecheck` PASS, `pnpm lint` PASS.
- `pnpm e2e:journey` PASS against the rebuilt API.

### Minor-gap fixes and ride-hailing polish — 6 Dec 2026

**Road-based ETA (SPEC §7, §9)**

- Dispatch now ranks the candidate shortlist by Google Routes `computeRouteMatrix` drive time. The call has a 2.5 s limit and results are cached for 60 s (origin rounded to 3 decimals). Each provider without a route answer falls back to straight-line distance at 8.3 m/s.
- The en-route ETA refresh, still every 30 s, now uses the same road travel time with the same fallback.
- Local development has no `GOOGLE_MAPS_SERVER_KEY`, so it still runs on the fallback. The Routes call is covered by unit tests only; confirm it on staging with a real server key.

**Provider app**

- Pending offers now include the pickup coordinates (`request.pickupLat` and `request.pickupLng`). The offer map shows the pickup with a dashed line from the provider and fits both on screen.
- The offer card leads with the provider's earnings, ETA to the pickup and pickup distance. Pickup distance is required by SPEC §8.2 item 14 and was missing.
- The customer contact with a call button stays visible for the whole job (SPEC §12.2).
- Pickup markers are a custom square, because Android ignores non-hue `pinColor`.

**Sign-in**

- The keyboard's submit key sends the code from the phone field.
- The code field auto-focuses, offers SMS autofill and verifies itself when the sixth digit is entered.

**Customer app**

- "Cancel request" stays visible while the responder is assigned or on the way. Before, it was hidden behind "Trip details".
- There is a four-step trip progress strip (Assigned, On the way, Arrived, In service; SPEC §12.1).
- An animated bar shows while searching.
- The pickup marker matches the provider app.

**Not added**

- inDrive-style fare bargaining. Prices are locked on the server at creation (SPEC §8), and bargaining is not in SPEC.

**Verification**

- `pnpm test` PASS (API 121/121, shared 5/5), `pnpm typecheck` PASS, `pnpm lint` PASS.
- Two-phone run in Abuja (Samsung customer, Infinix provider) against the local API. Checked:
  - keyboard-only sign-in: Enter sends the code, and the sixth digit verifies without tapping Verify
  - customer searching screen: animated bar, Cancel and square pickup pin
  - offer card and offer map: pickup shown above the card
  - assigned: call-customer row, and the progress strip advancing through all four steps
  - customer Cancel visible until arrival, then hidden
  - PIN arrival, cash confirmation, completion and receipt
  - decline → escalation → customer cancel with "No charge"

**Fixes from the device run**

- Short-route map fits passed equal latitude and longitude spans. On a portrait screen Google zooms to fit the width, so the southward shift was about half what it needed to be and markers sat under the sheet. Spans now match the screen's shape. Centring targets the band between the floating top bar and the sheet; the provider's idle centring has the same fix.
- The offer map now fits after the offer card has laid out. The offer card dropped its "You receive" and "Payment" rows, because the earnings headline already shows both.
- The previous job's "Job finished" notice is hidden while a new offer is showing.

**Local testing notes**

- `apps/provider-mobile/.env` points `EXPO_PUBLIC_API_URL` at the hosted test API. Start Metro with `EXPO_PUBLIC_API_URL=http://localhost:3000/v1` to test local API changes.
- Don't start Metro with `CI=1`: it turns off file watching, so edits never reach the phones.

### Moving responder marker — 6 Dec 2026

**Customer tracking maps (`ResponderMarker.tsx`)**

- The responder marker glides from each position to the next over roughly the time between updates, capped at 0.8–6 s.
  - Android uses the native `animateMarkerToCoordinate`.
  - iOS, which has no native equivalent, uses a frame-by-frame JavaScript animation. iOS has not been tested on a device.
- While moving, the marker shows an arrow that rotates to the direction of travel.
  - The direction comes from the GPS heading, or from the bearing between the last two fixes when the heading is missing or 0.
  - Below 1 m/s the marker shows the upright service truck instead.
  - Android keeps the image a marker was first drawn with, so switching between truck and arrow rebuilds the marker at the latest point.
- The pickup pin is hidden once the responder is within 30 m. Android draws markers in no fixed order, and `zIndex` had no effect, so the pin otherwise covered the vehicle.

**Map fitting (`mapFit.ts`)**

- Routes of every length are now fitted with a computed region. The `fitToCoordinates` path for routes over about 700 m was removed.
- With a tall sheet, its padding zoomed in on the pickup and left the responder off-screen. This was first seen with a responder 700 m away; earlier device runs had the phones side by side.

**Verification**

- `pnpm test` PASS (API 121/121, shared 5/5), `pnpm typecheck` PASS, `pnpm lint` PASS.
- Samsung customer, with a simulated drive posted through the provider location API (12 fixes 4 s apart, about 700 m toward the pickup):
  - the marker moved between screenshots taken about 0.85 s apart
  - the arrow pointed toward the pickup
  - both points stayed in view above the sheet
  - a stop at the pickup showed the upright truck
- Not yet checked with a real vehicle drive.

### Vehicle markers — 6 Dec 2026

- `VehicleIcon.tsx` adds original top-down RoadAid vehicles, drawn nose-up so they can rotate to the direction of travel:
  - dispatch bike with delivery box (fuel)
  - tow truck with flatbed and boom (towing)
  - service car (lockout)
- They replace the dark circle markers on both customer tracking maps and on the provider's own position marker. The provider's marker uses its job, offer or approved specialty.
- Android only reads a marker's rotation when it is created. A turn of 15° or more therefore rebuilds the marker at the point it is leaving, with the new rotation, and then glides it to the new point. Straight driving needs no rebuild.
- GPS heading is used only above 1 m/s; otherwise the bearing between fixes is used. A parked vehicle keeps its last direction.
- Verification: typecheck and lint PASS. Not yet checked on device: the phones disconnected before the run.

### Blank map in the preview APK and off-network dev builds — 6 Dec 2026

- **Cause of the blank map:** the Android Maps key's application restriction allows `co.roadaid.provider` with the local debug signing SHA-1 (`5E:8F:16:…:F6:25`) but not the EAS keystore SHA-1 (`B2:A1:1A:BA:E3:99:3D:A5:5B:D7:01:6A:89:EA:9F:20:2F:74:82:65`) that signs EAS preview builds. Evidence: Google accepted the key's application restriction for the debug certificate and rejected it for the EAS certificate ("This IP, site or mobile application is not authorized"). The key itself was present in the APK, so the map drew its empty background with no tiles. Fix in Google Cloud: add the EAS SHA-1 to the key. The installed preview APK should then load tiles without a rebuild.
- `apps/provider-mobile/android/` is committed, so EAS does not run prebuild and ignores `android.config.googleMaps` from `app.config.ts`. The key was hardcoded in `AndroidManifest.xml`. It now comes from a `googleMapsApiKey` manifest placeholder that `android/app/build.gradle` fills from `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` (EAS environment), falling back to the app's untracked `.env` for local builds. Running `expo prebuild` again would write a literal key back into the manifest, so restore the placeholder if prebuild is ever rerun.
- Removed the unused `app.config.js`; Expo resolves `app.config.ts` first, so it never ran.
- Corrected `docs/DEPLOYMENT.md` §7/§12: every EAS profile is signed by the same EAS keystore, so EAS development builds also need the EAS SHA-1.
- Added `pnpm --filter mobile start:tunnel` (`expo start --dev-client --tunnel`) and a README section for an off-network demo: EAS `development` environment variables, development build, hosted `EXPO_PUBLIC_API_URL`, and the tunnel.
- Verification: see the Gradle manifest check in the session report. No EAS build was run, and the Google Cloud key change has not been made yet.
- Known gaps: the Maps key value and the EAS upload keystore (`@leroicodes__roadaid-provider.jks`) are still in git history; consider rotating the key and removing the keystore from the repository.

### Branded confirmation sheets — 6 Dec 2026

- The five `Alert.alert` system dialogs looked different on every Android skin (grey box, upper-case buttons) and did not match the app. `apps/provider-mobile/Dialog.tsx` adds `showDialog(title, message, buttons)`, the same call shape as `Alert.alert`, rendered by a `DialogHost` mounted once at the app root as a bottom sheet in RoadAid colours: amber primary action, red destructive action, grey cancel underneath. Android back and a tap outside close it as Cancel.
- Replaced: provider cash confirmation and "Return this job?"; customer "Cancel this request?", "Sign out of RoadAid?" and "Support request received".
- Verification: typecheck and lint PASS. On two phones through the public dev tunnel (Samsung on 4G): sign-out sheet closes via Cancel, back and backdrop without signing out; provider "Return this job?" → Keep job leaves the job ASSIGNED; customer "Cancel this request?" → Cancel request cancels RA-20261206-A4B855, and the provider sees "Job cancelled" and returns to offers. The cash confirmation and support sheets use the same component but were not opened in this run.
- Also this session: a full ride (RA-20261205-D05718: arrive with PIN → service → ₦12,750 cash → complete → customer receipt) passed on the debug development build through the tunnel, with the map loading on both phones.

### Admin map key and preview map follow-up — 7 Dec 2026

- Admin "Map key not configured": the admin image is built in GitHub Actions and receives `NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY` from the **repository variable** `vars.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY`, not from the server's `.env.production`. No `AIza` key was found in the live admin's JavaScript. `docs/DEPLOYMENT.md` §7 step 6 said to set it in `.env.production`; corrected. CI now prints a warning when the variable is empty.
- Preview map: an EAS-built APK (`co.roadaid.provider`) is signed with SHA-1 `B2:A1:1A:BA:E3:99:3D:A5:5B:D7:01:6A:89:EA:9F:20:2F:74:82:65` (read with `apksigner`). On 7 Dec Google still rejected that certificate for the Android key in `apps/provider-mobile/.env`, so the Google Cloud restriction change has not reached that key yet.
- Update, 7 Dec: after the key was updated in the EAS environment, the map loads on the preview build (reported by the user). The preview APK is being rebuilt to include the manifest placeholder change.

### All-services run on the development build — 7 Dec 2026

Two phones over USB (Metro via `adb reverse`), hosted test API `roadaid-test-api.onrender.com`. Customer on a Samsung; three separate provider accounts, one per service, signed in on one Infinix in turn.

- **Lockout** — RA-20261207-5CA244, ₦12,000 cash: accepted → en route → arrived with pickup PIN → service → cash confirmed → complete → receipt → 5★ rating with review. Commission ₦2,000, provider net ₦10,000. PASS.
- **Towing** — RA-20261207-294273, ₦27,500 call-out + ₦6,012 distance = ₦33,512 cash, destination picked on the map: PIN → arrived → service → cash → complete → customer receipt. Commission ₦8,702.40 (₦7,500 + 20% of the distance charge; the wallet shows ₦8,702 and ₦41,297 allowance). PASS.
- **Fuel** — RA-20261207-1CB4F2, 5 L petrol ₦12,750 cash, full journey to COMPLETED / PAID. Commission ₦2,500. PASS. (An earlier fuel run, RA-20261205-D05718, also passed.)
- Fixed: signing out kept the previous account's state, so a newly registered provider saw the last provider's onboarding form, services, wallet and job. `signOut()` now resets every per-account field; verified with a fresh number.
- Fixed: duplicate request on a flaky connection. The towing request was created twice (RA-20261207-C409CC and RA-20261207-294273) after "RoadAid can't be reached" on the first tap. If the request was created but the follow-up history refresh failed, the app stayed on the review screen with the error, and the next tap used a new idempotency key. `CustomerExperience.create()` now leaves the review screen as soon as the request exists and refreshes the list in the background. Typecheck and lint PASS; not yet reproduced on a bad network.
- **Found, not fixed: the hosted test API runs with `NODE_ENV=test`** (Swagger `/docs` is 404, and dev OTP works, so it isn't production). In that mode `DispatchService.onModuleInit` returns early: no BullMQ workers, no offer-expiry jobs and no 15 s sweep. An unanswered offer (RA-20261207-03B936, offer expired 12:35:10 UTC) was never expired: no fall-through to the next provider, no escalation, and the provider stayed `RESERVED` until it went offline. Push notifications and commission reminders are also off in test mode. Fix on Render: `NODE_ENV=development` plus a reachable `REDIS_URL`. Without Redis, BullMQ `queue.add` waits for a connection and dispatch stalls.
- Not fixed, for review: provider "Sign out" has no confirmation and leaves the account `ONLINE` on the server; a provider registration abandoned before step 1 is saved leaves the number as a customer that can no longer become a provider; the account page says "Complete the location check to go online" while the provider is already online; towing destination search for "Wuse Market" showed no suggestions; the destination confirm button's accessibility label reads "Confirm confirm towing destination".

### Client changes: pricing, request resume, launch screen, review UI — 7 Dec 2026

- **New pricing (client-approved):** fuel ₦2,800 delivery + ₦1,310 per litre; towing ₦22,000 including 5 km, then ₦700/km; lockout ₦12,000. Migration `20261207120000_client_pricing_dec_2026` sets the rules and the commission for new quotes; existing requests keep their locked price and split. Seed, `DEFAULT_PRICING` and SPEC §8.1/§19 updated.
- **Commission is now 20% and editable:** `commercialSplit` takes `commission_settings.commission_bps` (was fixed fees of ₦2,500 / ₦2,000 / ₦7,500 + 20% of distance). Fuel takes the percentage of the delivery fee only, since the fuel cost goes to the provider; towing and lockout take it of the whole price. Floored to the kobo and locked in the quote breakdown with `commissionBps` and `perLitreKobo`.
- **Admin pricing editor:** Settings → Pricing control is now an inline form in naira per service (delivery or call-out price, price per litre or per extra km, included km, RoadAid commission %), converted to integer kobo. The browser prompts in kobo are gone, and the "dormant fallback" commission card is now "RoadAid commission".
- **Price per litre for customers:** new `GET /v1/pricing/rates`; the fuel details screen shows today's price per litre with a running estimate, and the review line reads "Fuel (5 L × ₦1,310)".
- **Scheduling removed from the customer app:** the "When do you need help?" choices are gone; every request is for now. The API keeps its scheduling support (SPEC §15 updated).
- **One unfinished request per customer:** `RequestsService.create` locks the customer row and refuses a second open request with `409 ACTIVE_REQUEST_EXISTS`. When a create fails (timeout or 409), the app reloads the list and returns the customer to the open request. On launch it shows "Checking your requests…" until the list arrives, so a reopened app goes straight back to an unfinished request.
- **Rating form:** each completed request has its own form (the shared state meant a review typed on one card showed on every card). No star is preselected, the button reads "Tap a star to rate" until one is chosen, and the review box is spaced from the button.
- **Status pill:** compact rounded pill, green for Completed, grey for Cancelled, amber while in progress (it used to stretch to the card's height).
- **Pickup marker:** the black square in a white box is replaced by a shared `PickupPin` (amber badge with a map pin) on the customer home map, the customer trip map and the provider job map.
- **Launch screen:** the native splash was Expo's grey placeholder grid on white. It is now the RoadAid shield on #191D23 (`drawable/splashscreen.xml`, Android 12+ background in `values-v31`). It is followed by an animated intro (`LaunchIntro.tsx`): the shield springs in, bold "ROADAID" and "BUILT FOR CERTAINTY" rise in, and a road line draws, for at least 1.7 s and until the session is restored; with reduced motion it shows still. The native part needs a new build.
- **Website copy:** lockout card reads "Locked your keys inside your vehicle? We’re here to help you get back in."; step 02 is "Get connected to a provider" / "RoadAid sends your request to eligible providers one at a time until a provider accepts."; the "Learn more" labels were removed because they linked nowhere, and the hover lift went with them.
- Verification:
  - API typecheck PASS and lint PASS; API tests 126/126 PASS.
  - Local API against Postgres with the new migration:
    - rates return the new values;
    - a 5 L fuel quote is ₦9,350 with a ₦560 fee;
    - lockout is ₦12,000 with a ₦2,400 fee;
    - replaying an idempotency key returns the same request;
    - a new key while a request is open → 409;
    - four parallel creates with different keys → exactly one 201.
  - Mobile typecheck and lint PASS. On the Samsung dev build (hosted API, old code): the intro plays; the history pill, empty stars and rating submit work (4★ "Fast and polite" saved on RA-20261207-1CB4F2); scheduling is gone from the review; the per-litre line shows.
  - Not yet checked: the admin pricing form in a browser; the new native splash (needs a rebuild); the 409 path in the app against the hosted API (needs deployment).

### Mobile refactor: shared UI primitives and per-screen files — 7 Dec 2026
- No behaviour or visual change intended; no new features.
- `apps/provider-mobile/ui/`: one file each for `Field`, `Button`, `SecondaryButton`, `Link`, `Summary`, `Notice`, `Choices`, plus `theme.ts` (brand colours, `BOTTOM_INSET`). Customer and provider screens had slightly different form colours and spacing; a `UiToneContext` (`tone.ts`) keeps each mode's exact look, and provider screens wrap themselves in the `provider` tone.
- `CustomerExperience.tsx` (1,748 → 398 lines) is now the container for the booking flow. Screens live in `customer/`: `HomeScreen`, `ServiceDetails`, `QuoteReview`, `RequestHistory` (with `RatingForm`, receipt and `ActiveTracking`), `ActiveTrip` (`CustomerActiveMap`), `Notifications`, `Support`. `useCustomerRequests` owns history polling, realtime, payment confirmation, cancel, pay, rate and dispute. `create()` stays in the container, unchanged (idempotency key and `ACTIVE_REQUEST_EXISTS` handling).
- `App.tsx` (1,901 → 372 lines) keeps session, sign-in and onboarding state. `api/` holds the API client and session refresh; `provider/` holds the auth and onboarding steps, `StatusScreen` with the account and earnings panels, `ProviderCommandCenter` and its sheet panels, the background location task, and the `useProviderJobs` (offers, one current job), `useProviderAccount` and `useProviderLocation` hooks.
- Verification: mobile typecheck and lint PASS; `expo export --platform android` bundles; a script compared every StyleSheet entry and colour prop before and after (only unused styles were dropped). Not yet checked: a manual smoke test on the dev build.

### Store-submission blockers, sign-out and admin checklist fixes — 8 Dec 2026
- **Account deletion:** `POST /v1/auth/account/delete` (`AccountDeletionService`). "Delete my account" sits in customer Help and on the provider pages, behind a confirmation. A SUPER_ADMIN can delete on request from the Customers table or a provider's file. See SPEC §10 and DECISIONS 15.
- **Privacy:** `/privacy` and `/delete-account` pages on the public site. The privacy text is a draft from what the app really collects, for the client to approve. A one-time consent screen (`ConsentScreen.tsx`) appears before sign-in, with privacy policy links in the app.
- **Background location notice:** before "Allow all the time", providers see what is collected and when it stops, and can choose "Not now".
- **Reviewer sign-in:** `STORE_REVIEW_LOGINS` env (`+234…:code`). No SMS is sent for those numbers, and it works in production.
- **Sign-out kept the account after a restart:** a token refresh still in flight when Sign out was tapped wrote a new session back to secure storage. Sign-out now:
  - invalidates in-flight refreshes, and revokes any session they return;
  - revokes the refresh token on the server (`/auth/logout`, which the app never called);
  - stops background location updates.
- **Admin review checklist:** every tick reloaded the whole dashboard (about 13 API calls) behind the shared busy lock, so each box took tens of seconds and froze the others. Now:
  - a tick shows at once and saves only that check;
  - other boxes stay usable;
  - Approve waits for pending saves.
- **Concurrent ticks:** the server wrote the whole checklist object back, so two quick ticks could overwrite each other. It now changes one key atomically in SQL.
- **Build config:**
  - `ios.config.usesNonExemptEncryption: false` (merged in `app.config.ts`);
  - clearer iOS location purpose strings;
  - unused Android permissions removed;
  - `expo-image-picker` removed.
- Verification: see the turn's test run (API tests, typechecks, lint). Not yet checked on a device:
  - the consent screen;
  - the delete flow;
  - the location notice;
  - sign-out after restart;
  - the merged Android manifest. These need a new build.


### Provider account page redesign and support contact — 8 Dec 2026
- **Support:** customer Help and the provider Account tab have "Chat on WhatsApp" (`wa.me/2348138888371`) and "Call 0813 888 8371" (SPEC §12.1; constants in `packages/shared`).
- **Provider account page** (`provider/AccountPage.tsx`) replaces the long status page for approved providers:
  - a fixed dark header with a back arrow to the job center, business name, service, approval and online state;
  - four tabs:
    - **Earnings:** balance card with today's total and an inline payout request; a commission meter with one "Pay" row per cash job; the last 6 ledger and payout entries; the saved bank account as one row with "Change".
    - **Jobs:** compact history with tap-to-rate stars.
    - **Inbox:** unread dots and a count on the tab.
    - **Account:** services and documents (re-upload in place), WhatsApp and call, customer mode, privacy policy, sign out and delete.
  - Pull to refresh.
  - Going online, offers and the tracking card were removed from this page; the job center already has them.
- `StatusScreen` now only covers providers under review, rejected or suspended. `EarningsPanel.tsx` and `AccountPanels.tsx` were removed.
- **Fix:** `Summary` rows no longer squeeze the value into one character per line when the label is long. The label wraps and the value keeps its width.
- Verification: mobile typecheck and lint PASS. Not yet seen on a device.

### Push newsletters, privacy approval and history clean-up — 8 Dec 2026
- **Newsletters (SPEC §13):** migration `20261209090000_newsletters` adds `users.marketing_opt_in` / `marketing_opt_in_at` and the `newsletters` table.
  - `NewslettersService`: opt-in audience counts, one send per 7 days under an advisory lock, delivery in batches (inbox rows plus Expo push on the `news` channel), status SENDING → SENT/FAILED. `NotificationsService.pushMany` sends 100 messages per Expo request.
  - Admin → Newsletter: audience cards with opted-in counts, title and message with limits, a lock-screen preview, confirmation with the reach, and the send history.
  - App: a "RoadAid news and offers" switch (off by default) in customer Help and the provider Account tab. The Android `news` channel has normal importance.
  - Account deletion clears the opt-in.
- **Privacy policy:** approved by the client. It now also describes the opt-in news pushes.
- **Git history:** the committed EAS keystore (`apps/provider-mobile/@leroicodes__roadaid-provider.jks`) and the provider ID uploads (`apps/api/uploads/`) were removed from every commit on the local branches with `git filter-branch`. `.gitignore` now blocks `*.jks`, `*.keystore` (except the public debug keystore), `*.p8`, `*.p12` and `apps/api/uploads/`. The remote still holds the old history until it is force-pushed, and the keystore must be treated as exposed (see HANDOVER).
- Verification: see the test run in this change. Not yet run against Postgres: the migration and the advisory-lock SQL.

### Cash commission by bank transfer; limit lowered to ₦15,000 — 8 Dec 2026
- **Limit:** `CASH_COMMISSION_LIMIT_KOBO` default lowered from 5,000,000 to 1,500,000 kobo (₦15,000) in code, env examples, SPEC §8 rule 11 and DECISIONS 13. A deployed server that sets the variable explicitly must be changed there too.
- **API:** migration `20261209100000_commission_bank_transfers` adds `commission_payments`. `WalletService.recordCommissionPayment` locks the provider, refuses zero, more than is owed (`OVERPAYMENT` with `dueKobo`/`extraKobo`), nothing owed, or a repeated bank reference, then writes `Cash commission settlement for <code> (bank transfer <ref>)` adjustments oldest job first, a `COMMISSION_SETTLED` event per job, raises the wallet balance, audits `COMMISSION_PAYMENT_RECORDED` and notifies the provider. Routes `GET /admin/commissions`, `POST /admin/providers/:id/commission-payments` (SUPER_ADMIN, FINANCE). The wallet now returns `transferReference` and `settlementAccount` (from `COMMISSION_BANK_NAME`, `COMMISSION_ACCOUNT_NUMBER`, `COMMISSION_ACCOUNT_NAME`, validated as a 10-digit NUBAN). `POST /payments/commission/initialize` removed.
- **Admin → Finance:** "Cash commission owed" table (provider, reference, owed, jobs, since, offers paused) with a record-transfer form (naira parsed as text to integer kobo, overpayment shown before sending) and recent transfers.
- **App → Earnings:** the per-job Paystack "Pay" buttons are replaced by RoadAid's bank details and the provider's reference (long-press to copy), the jobs owed, and when the balance updates. Reminder and notification texts point to Earnings.
- **Waiting on the client:** RoadAid's bank name, account number and account name for the three env variables.
- Verification: see the test run in this change. Not run against Postgres: the new migration and the allocation SQL.

### Final store-review pass — 8 Dec 2026
- iOS icon: `assets/icon-ios.png`, the mark on `#191D23` with no alpha channel (App Store Connect refuses transparent icons). Play listing icon `docs/store/play-icon-512.png`.
- iOS `UIBackgroundModes`: removed the unused `remote-notification` (no silent pushes); `location` stays.
- `eas.json`: production `autoIncrement` (each upload gets a new build number); `submit.production` uploads Android to the internal track as a draft.
- `app.config.ts` stops a production EAS build without an HTTPS `EXPO_PUBLIC_API_URL`, which would otherwise fall back to the emulator address.
- Website: support section (WhatsApp, call, privacy, account deletion) on roadaid.ng for Apple's Support URL; removed "Android testing opens soon".
- `docs/STORE_SUBMISSION.md`: step-by-step EAS submission for both stores, form answers and review notes. `docs/DEPLOYMENT.md` §7: the Android Maps key also needs Play's app signing SHA-1.
- Not verified here: an EAS build of either platform, and the TestFlight / Play internal install.

### Provider location: "While using" only — 8 Dec 2026
- `useProviderLocation`: going online asks only for foreground permission; the background explanation dialog and "Always" prompt are gone. The tracker starts with foreground permission, always shows the iOS location indicator, and is not restarted while the app is in the background (settings changes wait for the app to open, via an AppState listener).
- Android: `ACCESS_BACKGROUND_LOCATION` removed from the manifest (`tools:node="remove"`) and `app.json`. iOS when-in-use text now mentions the locked phone; the "Always" string stays for App Store Connect's binary check.
- Copy: "Turn on location sharing" button, consent screen and privacy page wording; SPEC §location, DECISIONS 17, DEVICE_TESTS, store guide (no background location declaration; foreground service video instead).
- Needs a real-phone test before submission: go online with "While using", lock the phone for 2+ minutes during a job on both Android and iPhone, and confirm the customer keeps getting updates.

### Pre-build check and test-app guide — 8 Dec 2026
- Checks: typecheck and lint for every package, 182/182 API tests, admin `next build`, and `expo export` bundles for Android and iOS all pass. `expo-doctor`: 19/20; the remaining warning (native `android/` folder with app-config fields) is expected because `android/` is maintained by hand.
- Expo packages brought to SDK 58's patch versions (`expo`, `expo-file-system`, `expo-location`, `expo-notifications`, `expo-task-manager`).
- iOS launch screen: the top-level `splash` key is no longer read in SDK 58, so iPhones would have shown a blank launch screen. Now configured with the `expo-splash-screen` plugin (dark background, logo). It is excluded from Android autolinking because the hand-kept Android splash theme does not use it.
- Introspected iOS Info.plist: `UIBackgroundModes` location (+ `fetch`, added by expo-task-manager), encryption exemption, both location strings, Maps key, `SplashScreen` storyboard.
- `eas.json`: new `production-apk` profile (production settings as an installable APK). The HTTPS API check now covers every EAS build except `development`.
- Live checks: `https://api.roadaid.ng/health` and `/ready` OK, the deployed API includes the bank-transfer commission routes; roadaid.ng still serves the old homepage until this change is deployed.
- New `docs/BUILD_TEST_APPS.md`: building and installing preview / production APKs from scratch, plus the preview test checklist.

### Production maps and provider map fixes — 8 Dec 2026
- Production (`api.roadaid.ng`) was falling back to straight lines and failing address search: the server key's IP restriction did not include the Droplet's outgoing IP (`188.166.169.0`, different from the public `188.166.136.40`), and Routes API was not permitted. Fixed in Google Cloud; road routes confirmed by the client on a phone. DEPLOYMENT.md now says to restrict the key to the outgoing IP (`curl -4 ifconfig.me` on the Droplet).
- Provider incoming offer: the map shows only the provider and pickup pins (no line); no Google route call is made per offer, since the card already shows road distance and ETA. The road route is fetched after Accept.
- Provider map now centres on the provider after sign-in even while offline: the position is read once if location is already allowed (no prompt, nothing sent to the server).
- "Show pickup route on map" also requests the road route again when only a straight line is shown.
- Typecheck passes; not yet tested on a phone.
