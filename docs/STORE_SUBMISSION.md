# Submitting RoadAid to Google Play and the App Store (Expo / EAS)

One app, `co.roadaid.provider`, for both customers and providers. Built and uploaded with EAS from
`apps/provider-mobile`. Do the parts in order and tick each box. Do not skip Part 1. Most first-time
rejections come from items in that part.

All commands are run in PowerShell from `apps/provider-mobile`:

```powershell
cd C:\Users\USER\Documents\GitHub\Roadaid\apps\provider-mobile
```

---

## Part 1: Before any build (blocking)

Reviewers use the real production app against the real production server. If anything here is missing
they see a broken app and reject it.

- [ ] **Production API is live on HTTPS and always on.** `https://api.roadaid.ng/health` opens in a
      browser and shows `"status":"ok"`. Do not use a host that sleeps when idle (for example a free Render instance). The first
      request then takes about a minute, and reviewers report the app as "not loading".
- [ ] **Latest migrations applied** on the production database, including
      `20261209090000_newsletters` and `20261209100000_commission_bank_transfers`.
- [ ] **Production server env** (`.env.production` on the server):
  - `NODE_ENV=production`
  - `STORE_REVIEW_LOGINS=+2348000000001:482913,+2348000000002:739164`. Use your own two numbers and
    codes, one for the customer and one for the provider. A code may not be one repeated digit or a
    straight run like 123456.
  - `COMMISSION_BANK_NAME`, `COMMISSION_ACCOUNT_NUMBER`, `COMMISSION_ACCOUNT_NAME` (RoadAid's account)
  - `CASH_COMMISSION_LIMIT_KOBO=1500000`, or leave it unset.
- [ ] **Websites open without a login:**
  - https://roadaid.ng: has the Support section with WhatsApp and call
  - https://roadaid.ng/privacy
  - https://roadaid.ng/delete-account
- [ ] **privacy@roadaid.ng receives mail.** The privacy policy and deletion page name it.
- [ ] **At least one approved provider is online in Abuja** while the app is in review, or the reviewer's
      test request finds nobody. The provider review account in Part 4 can be that provider.
- [ ] **Rotate the Android upload key.** The old EAS keystore was exposed in git history. See Part 2,
      step 3, before the first Play upload.

---

## Part 2: One-time setup

### 1. Accounts you need

| Account | Notes |
|---|---|
| Expo account `leroicodes` | Owns the EAS project (`56bfab39-…`). |
| Google Play Console (US$25 one-off) | **Organization** account if RoadAid is a registered company: it needs a D-U-N-S number. A **personal** account created after Nov 2023 must run a closed test with **12 testers for 14 days** before it can publish to production (Part 3, step 6). |
| Apple Developer Program (US$99 / year) | **Organization** enrolment needs a D-U-N-S number and can take 1–2 weeks to approve. Start it now. |
| Google Cloud (Maps) | The `RoadAid Production` project from `docs/DEPLOYMENT.md` §7. |

### 2. Install and sign in to EAS

```powershell
pnpm dlx eas-cli@latest login
```

```powershell
pnpm dlx eas-cli@latest whoami
```

`whoami` must print `leroicodes`.

### 3. Set the production build variables in EAS

These are read during the build. Without them the build stops on purpose: `app.config.ts` refuses a
production build with no HTTPS API URL or no Maps keys.

```powershell
pnpm dlx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_API_URL --value https://api.roadaid.ng/v1 --visibility plaintext
```

```powershell
pnpm dlx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY --value YOUR_ANDROID_PRODUCTION_KEY --visibility sensitive
```

```powershell
pnpm dlx eas-cli@latest env:create --environment production --name EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY --value YOUR_IOS_KEY --visibility sensitive
```

Check them:

```powershell
pnpm dlx eas-cli@latest env:list --environment production
```

If a variable already exists, use `env:update` with the same arguments instead of `env:create`.

### 4. Rotate the Android upload key (do this before the first Play upload)

```powershell
pnpm dlx eas-cli@latest credentials --platform android
```

Choose **production** → **Keystore** → **Set up a new keystore** (or delete the old one, then generate a
new one). Expo stores the new key. Nobody keeps a copy in git.

Then **back it up** from the same menu: **Download existing keystore**. Store the `.jks` file and its
passwords in a password manager, not in the repository.

### 5. Android push notifications (FCM)

Offers reach providers by push. Android push through Expo needs a Firebase service account key:

1. Firebase console → the project that `google-services.json` belongs to → Project settings →
   **Service accounts** → **Generate new private key**. A JSON file downloads.
2. Upload it to EAS:

   ```powershell
   pnpm dlx eas-cli@latest credentials --platform android
   ```

   Choose **production** → **Google Service Account** → **Manage your Google Service Account Key for
   Push Notifications (FCM V1)** → upload the JSON.
3. Delete the downloaded JSON from your computer afterwards.

iOS push is set up during the first iOS build (Part 4, step 1).

---

## Part 3: Google Play

### 1. Build

```powershell
pnpm dlx eas-cli@latest build --platform android --profile production
```

It takes 15–25 minutes. The result is an `.aab` file. `autoIncrement` raises the version code every
build, so each upload is accepted.

### 2. Create the app in Play Console

Play Console → **Create app**:

- App name: `RoadAid: Roadside Help`. Keep it at 30 characters or fewer, and use the same name for both
  stores.
- Default language: English (United Kingdom) or English (United States)
- App, **Free**
- Accept the declarations.

### 3. First upload: by hand (Google allows no API upload until one exists)

1. Open the build on expo.dev (the link printed by step 1) → **Download** the `.aab`.
2. Play Console → **Test and release → Testing → Internal testing** → **Create new release**.
3. Play App Signing: choose **Use Google-generated key** (the default).
4. Upload the `.aab`. Release name `1.0.0 (1)`. Notes: `First release`. **Save → Review → Roll out**.
5. **Testers** tab: create an email list with your own Gmail addresses → copy the opt-in link → install
   from the Play Store on a real phone.

### 4. Fix the map for Play-installed copies (important)

Google re-signs the app with its own **app signing key**, so the Android Maps key must also allow that
certificate. Otherwise the map is blank in the store build even though your EAS test build worked.

1. Play Console → **Test and release → App integrity → App signing**. Copy the
   **App signing key certificate** SHA-1, and the **Upload key certificate** SHA-1 too.
2. Google Cloud console → Credentials → the **Android production key** → Android restriction → add both
   SHA-1s with package `co.roadaid.provider`. Save.
3. Wait about 5 minutes, reopen the app installed from Play, and check the map shows streets.

### 5. Store listing and App content

**Main store listing** (Grow users → Store presence → Main store listing):

- Short description (80 characters at most): `Fuel delivery, towing and lockout help in Abuja, tracked live to your location.`
- Full description: what customers can request, how a responder is matched and tracked, and how
  payment works (card or cash). Add a short section for providers: verified providers receive nearby
  jobs while online. Abuja only.
- App icon: `docs/store/play-icon-512.png`.
- Feature graphic: 1024 × 500 PNG/JPG (make one: the logo on `#191D23` with "Roadside help in Abuja").
- Phone screenshots: 4–8, portrait, from a real phone. Show the customer home, choosing a service, the
  price, live tracking, the provider job center and the provider Earnings tab. No emulator frames or
  debug banners.

**App content** (Policy and programs → App content). Answer each one:

| Section | Answer |
|---|---|
| Privacy policy | `https://roadaid.ng/privacy` |
| App access | **All or some functionality is restricted** → add the two review logins (see "Review notes" below). |
| Ads | No ads |
| Content rating | Questionnaire, category **Utility / Productivity / Other**. No violence etc. Expect "Everyone"/PEGI 3. |
| Target audience | **18 and over** only. |
| News app | No |
| Data safety | See the table below. |
| Government app | No |
| Financial features | **My app doesn't provide any financial features.** Paying for a roadside service is not a financial feature. |
| Health | No |
| Location permissions | **No background location.** RoadAid asks only for "While using the app", so Play does not ask for the background location declaration. If Play still shows it, the build includes `ACCESS_BACKGROUND_LOCATION` by mistake: check the merged manifest before submitting. |
| **Foreground service** | Type **Location**, task "User-initiated location sharing". Purpose: "When a provider taps Go online, RoadAid shows a persistent 'You're online' notification and shares their location so we can offer nearby roadside jobs and show the customer live arrival tracking. It stops when they go offline." Upload a **video** (30–60 s, YouTube unlisted link): sign in as provider → Go online → location prompt "While using the app" → the "You're online" notification → lock the phone → unlock → Go offline. |
| Account deletion | `https://roadaid.ng/delete-account`. Deletion is also in the app. Customer: the support (help) button on the home screen → **Delete my account**. Provider: Account tab → **Delete my account**. |

**Data safety** answers: data is **encrypted in transit: yes**; users **can request deletion: yes**.
No data is shared with third parties for advertising.

| Data type | Collected | Purpose | Optional? |
|---|---|---|---|
| Location: precise and approximate | Yes | App functionality | Customers: required to request help. Providers: required to go online. |
| Personal info: name | Yes | App functionality, account management | Optional for customers |
| Personal info: phone number | Yes | Account management, app functionality | Required |
| Personal info: email | Yes, if given | Account management | Optional |
| Financial info: user payment info | **Providers only**: bank account for payouts | App functionality | Required for payouts |
| Financial info: purchase history | Yes: requests and payments | App functionality | Required |
| Photos and videos / Files and docs | **Providers only**: ID and licence documents | Fraud prevention, security | Required for providers |
| Messages: other in-app messages | Support and feedback text | Customer support | Optional |
| App activity: other actions | Ratings, request history | App functionality | Required |
| Device or other IDs | Push notification token | App functionality | Required for notifications |

Customers pay the responder in cash, so the app collects no card details.

### 6. Closed testing: only for a personal developer account

Play Console → **Testing → Closed testing** → create a track → upload the same build (or **Promote** the
internal release) → add at least **12 testers** who opt in and keep the app installed for **14 days**.
After 14 days, **Apply for production access** in the Dashboard. Organization accounts skip this step.

### 7. Production

**Test and release → Production → Create new release** → **Add from library** (the build already
uploaded) → Release notes → **Next → Save → Send for review**. Countries: **Nigeria**.

First reviews usually take 1–7 days.

### 8. Later Android updates (automated)

1. Play Console → Setup → **API access** → create a Google Cloud **service account** with **Release
   manager** permission for RoadAid → download its JSON key.
2. Give it to EAS: `pnpm dlx eas-cli@latest credentials --platform android` → **production** →
   **Google Service Account** → **Upload a Google Service Account Key** (for submissions).
3. Each update:

   ```powershell
   pnpm dlx eas-cli@latest build --platform android --profile production --auto-submit
   ```

   This builds and uploads to the **internal** track as a draft (`eas.json` → `submit.production`).
   Promote it to Production in Play Console.

---

## Part 4: Apple App Store

### 1. Build (the first one sets up Apple certificates)

```powershell
pnpm dlx eas-cli@latest build --platform ios --profile production
```

Answer the prompts in the terminal:

- **Log in to your Apple account?** Yes. Use the Apple ID on the Developer Program team, and enter the
  2-factor code on your iPhone yourself.
- **Generate a new Apple Distribution Certificate?** Yes.
- **Generate a new Apple Provisioning Profile?** Yes.
- **Set up Push Notifications / generate a Push Key?** **Yes.** Without it, offers never reach iPhones.
- The bundle ID `co.roadaid.provider` is registered automatically.

### 2. Create the app record in App Store Connect

https://appstoreconnect.apple.com → **Apps → + → New App**:

- Platform iOS · Name `RoadAid: Roadside Help` · Primary language English (U.K.) ·
  Bundle ID `co.roadaid.provider` · SKU `roadaid-ios`
- User access: Full access

### 3. Upload the build

```powershell
pnpm dlx eas-cli@latest submit --platform ios --latest --profile production
```

Sign in with the same Apple ID when asked. EAS uploads to App Store Connect. After 10–30 minutes the
build appears under **TestFlight**. It answers the encryption question by itself:
`ITSAppUsesNonExemptEncryption` is already set to false.

**Test it on TestFlight first:** install it on an iPhone, sign in with both review numbers, request
help, and watch the provider side get the offer and the map load.

### 4. App information and privacy

**App Information:** Category **Navigation** (or Travel). Secondary: Utilities. Content rights: does not
contain third-party content. Age rating questionnaire: all "None" → **4+**.

**App Privacy** → Privacy Policy URL `https://roadaid.ng/privacy` → **Get started** → "Yes, we collect
data". For every type below choose **Linked to the user's identity: Yes** and **Used for tracking: No**.

| Apple data type | Purpose |
|---|---|
| Contact Info → Name, Phone Number, Email Address | App Functionality |
| Location → Precise Location, Coarse Location | App Functionality |
| Financial Info → Other Financial Info (provider bank account) | App Functionality |
| Purchases → Purchase History | App Functionality |
| User Content → Photos or Videos / Other User Content (provider documents, support messages) | App Functionality |
| User Content → Customer Support | App Functionality |
| Identifiers → User ID | App Functionality |
| Usage Data → Product Interaction (ratings, request history) | App Functionality |

**Pricing and Availability:** Free · Availability: **Nigeria** only.

### 5. Version page (1.0)

- Screenshots: **6.9-inch iPhone** (1320 × 2868 or 1290 × 2796), 3–10 images. Take them in the iOS
  Simulator (iPhone 16 Pro Max) or on a real large iPhone. No Android status bars.
- Promotional text and description: the same wording as Play. Keywords:
  `roadside,towing,tow truck,fuel delivery,lockout,car,breakdown,abuja,mechanic,help`
- Support URL: `https://roadaid.ng/#support` · Marketing URL: `https://roadaid.ng`
- Build: choose the TestFlight build.
- **Sign-In Information:** tick "Sign-in required", enter the customer review number and code (the
  provider one goes in the notes).
- **Notes:** paste the "Review notes" text below.
- Version release: **Manually release this version**, so you choose the launch day.

**Add for Review → Submit.** First reviews usually take 1–3 days.

### 6. Later iOS updates

```powershell
pnpm dlx eas-cli@latest build --platform ios --profile production --auto-submit
```

Then in App Store Connect: **+ Version**, select the new build, **Submit for Review**.

---

## Part 5: The two review accounts (both stores)

1. Choose two Nigerian numbers you control or reserve (they never receive an SMS). Choose a 6-digit code
   for each. Put them in `STORE_REVIEW_LOGINS` on the production server and restart the API.
2. **Customer account:** in the store build choose **Customer**, sign in with number 1 and code 1,
   create the 6-digit PIN, and add a name. Done.
3. **Provider account:** on "How will you use RoadAid?" choose **Provider**, sign in with number 2 and
   code 2, then fill the
   application, choose services, upload real-looking sample documents → in the admin
   (**Providers → review**) tick the checklist and **Approve**. Set the provider's location to Abuja
   (the provider phone can be anywhere: reviewers are not in Nigeria, but their *requests* must be).
4. Keep both accounts approved and the codes unchanged until **both** stores approve. After approval,
   empty `STORE_REVIEW_LOGINS` and restart the API.

### Review notes (paste into Play "App access" and Apple "Notes")

```
RoadAid connects drivers in Abuja, Nigeria with roadside help (fuel delivery, towing, lockout).
The same app has a Customer mode and a Provider (responder) mode.

Sign-in uses a one-time SMS code. These review numbers accept a fixed code and send no SMS:
  Customer:  +234 800 000 0001   code 482913
  Provider:  +234 800 000 0002   code 739164
After the code the app asks you to create a 6-digit PIN; use any PIN that is not a simple run.

Service is limited to Abuja. To test a customer request from outside Nigeria, move the pickup pin
on the map to central Abuja (e.g. Wuse 2), choose a service and confirm. Customers pay the
responder in cash for the roadside service; there are no in-app purchases.

Provider mode: sign in with the provider number and tap "Go online", then allow location
"While using the app". While a provider is online their location is shared, including with the
phone locked, so we can offer them nearby jobs and show the customer live arrival tracking. It
stops when they go offline. A persistent "You're online" notification (Android) / the blue location
indicator (iOS) is shown the whole time. RoadAid never asks for "Always" location.

Account deletion: customer home → support button → "Delete my account";
provider Account tab → "Delete my account".
Support: WhatsApp / call +234 813 888 8271.
```

Replace the numbers and codes with your real `STORE_REVIEW_LOGINS` values.

---

## Part 6: If a review comes back rejected

Reply in the store's message thread. Do not rebuild unless the code has to change.

| What they say | What to do |
|---|---|
| "Could not sign in" / "app not loading" | Check the API is up, `STORE_REVIEW_LOGINS` is set, and the numbers in the notes match exactly. Reply with the numbers again. |
| Apple 2.5.4: background location mode | Reply that the `location` background mode is used only while a provider has chosen to go online (dispatch and live job tracking), with "While using" permission and the blue indicator always visible, and that it stops when they go offline. Attach the Play video link. |
| Apple 2.1: "no providers / could not complete a request" | Make sure the provider review account is online in Abuja, reply with step-by-step instructions. |
| Play: foreground service declaration | Check the video shows tapping **Go online**, the "You're online" notification, and going offline, then resubmit. |
| Play: blank map in screenshots | Part 3, step 4: the App signing SHA-1 is missing on the Maps key. |
| Apple 4.3 / 2.3: metadata | Make the screenshots show only real app screens; the name and description must not promise areas outside Abuja. |

---

## Quick reference

| What | Command or place |
|---|---|
| Android build | `pnpm dlx eas-cli@latest build --platform android --profile production` |
| iOS build | `pnpm dlx eas-cli@latest build --platform ios --profile production` |
| Upload iOS | `pnpm dlx eas-cli@latest submit --platform ios --latest --profile production` |
| Upload Android (after the first manual one) | `pnpm dlx eas-cli@latest submit --platform android --latest --profile production` |
| Version shown to users | Raise it (1.0.1, 1.1.0…) for every store release in **two** places: `"version"` in `apps/provider-mobile/app.json` (iPhone) and `versionName` in `apps/provider-mobile/android/app/build.gradle` (Android, because the `android` folder is kept in git). The build number raises itself. |
| Build variables | `pnpm dlx eas-cli@latest env:list --environment production` |
| Signing keys | `pnpm dlx eas-cli@latest credentials` |
