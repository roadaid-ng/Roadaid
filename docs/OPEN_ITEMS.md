# RoadAid — Open items (as of 7 Dec 2026)

Each item lists what it is, how it would be built, and what is needed from the client before work can start. Items 1–2 change `SPEC.md`, so they need the client's go-ahead (SPEC §0). Money stays in integer kobo throughout.

---

## 1. Low SMS balance alert (Termii wallet)

**Why:** sign-up, new-phone sign-in and "Forgot PIN" all need an SMS code. If the Termii wallet runs dry, nobody new can sign up and nobody locked out can get back in. The admin should not have to log in to Termii to check.

**How it would work**
- Every 3 hours the API asks Termii for the balance: `GET {TERMII_BASE_URL}/api/get-balance?api_key={TERMII_API_KEY}`, which returns `{ user, balance, currency }`.
- The balance arrives as a decimal naira amount. It is converted to integer kobo by parsing the string, never with floating-point maths.
- If the balance is below the threshold, an alert goes out:
  - a red banner in the admin portal, at the top of every page until the balance is back above the threshold;
  - a live `admin.alert` (type `SMS_BALANCE_LOW`) to any admin who has the portal open;
  - an email to each alert address;
  - optionally an SMS to one alert phone (this costs one SMS from the same wallet, so it is sent at most once a day).
- Alerts repeat once a day while the balance stays low. They stop as soon as a check sees it above the threshold, and a "Balance restored" message is sent.
- A last-resort alert: if an OTP send fails because of a Termii balance error, an alert goes out at once instead of waiting for the next check.
- The admin portal Settings page shows the current balance, when it was last checked, and the threshold, which is editable by SUPER_ADMIN and stored in kobo.
- Same scheduling pattern as the existing commission reminders (`setInterval` in a service). A new `sms_balance_checks` table, or a row in settings, keeps the last balance and the last alert time, so a restart doesn't re-send the same alert.

**Spec changes:** a new §13 notification type, a new admin settings field, the `admin.alert` type, and `.env.example` entries for the alert addresses.

**Needed from the client**
| # | What | Example |
|---|---|---|
| 1 | Threshold to alert at | ₦10,000 (about 2,000–2,500 SMS at Termii DND rates) |
| 2 | Email address(es) to alert | ops@…, owner@… |
| 3 | Email service to send from (the API has none yet) | Resend, Mailgun, Brevo or an SMTP mailbox, with its API key / SMTP login and a sending domain or address |
| 4 | Optional alert phone for an SMS warning | +234… |
| 5 | Termii API key and the account's base URL (from the Termii dashboard) on the deployed API | already needed for OTP |

---

## 2. Google and Apple sign-in

**Why:** both are free per sign-in, unlike SMS, and quicker for new customers.

**Rules that shape it**
- **Apple:** the App Store requires "Sign in with Apple" on iOS whenever Google (or any other social sign-in) is offered.
- **Phone number:** RoadAid still needs a confirmed phone number, because providers and customers call each other during a job. A Google or Apple sign-up therefore confirms the phone once by SMS. After that it is one SMS per person, like the PIN flow.
- **Providers:** they can keep using phone + PIN. Social sign-in could be limited to customers to start with; decide below.

**How it would work**
- **App:**
  - Android: "Continue with Google" via `@react-native-google-signin/google-signin`.
  - iOS: "Continue with Apple" via `expo-apple-authentication`, with Google also offered on iOS.
  - These buttons sit above the phone-number option on the sign-in screen.
- **API:** `POST /auth/google {idToken}` and `POST /auth/apple {identityToken, nonce, fullName?}`.
  - The server checks the token signature against Google's and Apple's public keys, plus the audience, expiry and the nonce for Apple.
  - Then it finds or creates the user through a new `user_identities` table (`provider` GOOGLE|APPLE, `subject`, `email`, `user_id`; unique on `provider` + `subject`).
- **Phone step:** if the account has no confirmed phone, the response says `phoneRequired: true`. The app runs the usual SMS code step once (`POST /auth/phone/link`).
  - If that number already belongs to an account, the Google/Apple identity is linked to it, so one person never ends up with two accounts.
- The device key and PIN work the same afterwards, so the person can also sign in with phone + PIN.
- **Native rebuild:** a new development build and new store builds are needed (new native modules). The app's privacy policy must mention Google/Apple sign-in data (name, email).

**Needed from the client**
| # | What | Notes |
|---|---|---|
| 1 | Customers only, or providers too? | Recommend customers only at first |
| 2 | Google Cloud project with an OAuth consent screen | App name, support email, privacy policy URL |
| 3 | Google OAuth client IDs: Android (package `co.roadaid.provider` plus the SHA-1 of the EAS signing key and the Play App Signing key), iOS, and Web (the server checks against it) | I can read the SHA-1s from EAS once the project exists |
| 4 | Apple Developer Program membership ($99/year) | Needed anyway for the iOS app |
| 5 | Apple: "Sign in with Apple" turned on for the app's bundle ID, a Services ID, and a Sign in with Apple key (.p8, Key ID, Team ID) | The key is only needed if we later revoke tokens on account deletion, which Apple requires for account deletion |
| 6 | Updated privacy policy text | Mention Google/Apple sign-in |

---

## 3. Small follow-ups (no client input needed)

- **Change PIN while signed in:** today a PIN is changed through "Forgot PIN", which costs one SMS. A "Change PIN" option in the profile (current PIN, then new PIN) would avoid that. Not in the spec; ask before adding.
- **Admin: turn off a lost phone:** an admin or the user could revoke a remembered phone (`trusted_devices.revoked_at`), for example after a phone is stolen. Today, disabling the account or a "Forgot PIN" on the new phone covers this.

## 4. Release checklist for the current changes

- [ ] Commit the work (nothing is committed yet) and push when approved.
- [ ] Deploy the API. The two new migrations run on deploy: `20261208090000_provider_review_checks` and `20261208100000_pin_sign_in`.
- [ ] Redeploy the admin web (new review page, admin users, live refresh, "RoadAid" tab title).
- [ ] Ship the app update. It is JavaScript only (PIN screens, redesign, 15 L limit, re-upload card), so an over-the-air update or the next build is enough.
- [ ] Device check on real phones: PIN sign-in, redesign screens, provider re-upload after a push, 15 L limit, map. Record it in `docs/DEVICE_TESTS.md`.
- [ ] Road routes on the map: in Google Cloud, for the project of the Render `GOOGLE_MAPS_SERVER_KEY`, enable the **Routes API**, **Geocoding API** and **Places API**. Make sure the key's "API restrictions" allow them and that it has no Android-app restriction (it is used by the server). After redeploying the API, `POST /v1/maps/route` should return `source: "GOOGLE_ROUTES"`. If not, `fallbackReason` and the Render logs say why.
- [ ] Preview APK map check (`application-2d189786-….apk`).
- [ ] On this computer: an old API copy is running on port 3000 (PID 23668) and holds the Prisma engine file. Stop it, then run `npx prisma generate` in `apps/api` once.
