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
  - `STORE_REVIEW_LOGINS=+2348000000001:CODE,+2348000000002:CODE`. Use your own two 6-digit codes, one for the customer and one for the provider. A code may not be one repeated digit or a
    straight run like 123456.
  - `CASH_COMMISSION_LIMIT_KOBO=1500000`, or leave it unset.
- [ ] **RoadAid's bank account** is filled in under Admin → Finance (super admin only).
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
| Apple Developer Program (US$99 / year) | **Organization** account (chosen 29 Dec 2026, D-U-N-S number active). See Part 4, step 1. |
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
  payment works (cash to the responder). Add a short section for providers: verified providers receive nearby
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
| Precise location | Tick **Live tracking** and **One-time location sharing**. Reason: "Live tracking is a core feature. While a provider is online, and throughout a job, we continuously use their precise position to offer nearby roadside jobs and show the stranded customer live arrival on a map. Coarse location covers about 3 sq km, too wide to match, route or find a car. A one-time button cannot provide continuous updates. Customers use precise location once to set the pickup point, or can search for an address instead." |
| Advertising ID | No |
| Account deletion | `https://roadaid.ng/delete-account`. Deletion is also in the app. Customer: the support (help) button on the home screen → **Delete my account**. Provider: Account tab → **Delete my account**. |

**Data safety** answers: data is **encrypted in transit: yes**; users **can request deletion: yes**.
No data is shared with third parties for advertising.

Checked against the app and the Maps SDK and Firebase disclosure pages on 31 Dec 2026. Every type is **collected**, **not shared**
(service providers and the person on the job are exempt), **not ephemeral**; photos, files, search and user content are **optional**, the rest **required**.

| Data type | Purpose | Why |
|---|---|---|
| Location: approximate, precise | App functionality; Fraud prevention, security and compliance | Pickup point; provider position while online |
| Personal info: name, phone number, user IDs | App functionality; Fraud prevention, security and compliance; Account management | Account |
| Personal info: address | App functionality; Fraud prevention, security and compliance | Pickup address; provider operating address |
| Personal info: other info | App functionality; Fraud prevention, security and compliance | Vehicle and plate number |
| Financial info: purchase history | App functionality; Fraud prevention, security and compliance | Requests, prices, paid or not |
| Photos | Fraud prevention, security and compliance | Provider verification |
| Files and docs | Fraud prevention, security and compliance | Provider verification |
| App activity: app interactions | Analytics | Google Maps SDK: map use |
| App activity: in-app search history | App functionality | Address search |
| App activity: other user-generated content | App functionality | Pickup notes, reviews, support messages |
| App info and performance: crash logs, diagnostics | Analytics | Google Maps SDK |
| Device or other IDs | App functionality; Analytics; Developer communications; Fraud prevention, security and compliance | Push token, install ID, Maps and Firebase IDs |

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

Checked against Apple's and Expo's own pages on 14 Dec 2026. No Mac is needed: Expo builds and uploads in
the cloud. An iPhone is needed to test and to take screenshots.

### 0. Clear these first

- [ ] Apple Developer membership is active (step 1). Nothing can be built for the store or uploaded without it.
- [ ] Install the store build from TestFlight on a real iPhone and test it. As of 14 Dec 2026 RoadAid has
      never been built for or run on an iPhone, and the required-name screens have not been run on any phone.
- [ ] `STORE_REVIEW_LOGINS` is set on the production server, and both review accounts exist (Part 5).
- [ ] A real provider for each service can be online in Abuja and accept jobs during the review. A provider
      whose location is older than 90 seconds gets no offers, and one reviewer cannot play both sides.
- [ ] iPhone screenshots are ready (step 6).

### 1. Create the Apple Developer account

**Choose the type first.**

| | Individual | Organization |
|---|---|---|
| Seller name in the App Store | Your personal legal name | The company's legal name |
| Needs | Legal ID, your own card, your real name and address (no P.O. box) | Registered company (trade names are refused), D-U-N-S number, authority to sign, a work email on the company's domain, a working website on that domain |
| Time | Not stated by Apple | D-U-N-S: up to 5 business days, then up to 2 more to reach Apple, then Apple's own check |

**Chosen: Organization (29 Dec 2026).** The company's D-U-N-S number is now active, so this replaces the
Individual choice of 14 Dec. The App Store shows the company's legal name as the seller, and a company is what
Apple expects for an app that collects identity documents (guideline 5.1.1(ix)). Apple also needs a work email
on roadaid.ng, a public website that belongs to the company, and a person with authority to sign for it.

1. Create or use an Apple Account at https://account.apple.com. Use your exact legal name and turn on
   two-factor authentication.
2. Organization only: look up or request the free D-U-N-S number at https://developer.apple.com/enroll/duns-lookup/.
   The legal name and address must match the company registration exactly.
3. Open https://developer.apple.com/programs/enroll/ (or the **Apple Developer** app on an iPhone), sign in
   and choose **Individual** or **Organization**.
4. Enter the details and complete the identity check. A passport is the safest ID.
5. Pay US$99 a year. Individuals must use their own card, and it must accept US dollar payments. An
   organization pays only after Apple approves the enrolment.
6. No confirmation 24 hours after paying: contact Apple Developer Support.
7. Sign in to https://appstoreconnect.apple.com → **Business** and accept the agreement for free apps. The
   paid apps agreement, bank and tax forms are not needed: the app is free with no in-app purchases.

### 2. Build with Expo (free plan)

The free plan allows 15 iPhone builds a month and includes uploading. Its queue is low priority: earlier
RoadAid Android builds took about 3 to 3.5 hours from start to finish. A build may run for at most 45 minutes.

```powershell
cd C:\Users\USER\Documents\GitHub\Roadaid\apps\provider-mobile
```

```powershell
pnpm dlx eas-cli@latest build --platform ios --profile production
```

Answer the prompts:

| Prompt | Answer |
|---|---|
| Log in to your Apple account? | Yes. Type the password and the 2-factor code yourself. |
| Register bundle identifier `co.roadaid.provider`? | Yes |
| Generate a new Apple Distribution Certificate? | Yes |
| Generate a new Apple Provisioning Profile? | Yes |
| Set up Push Notifications / generate a push key? | **Yes.** Without it, job offers never reach iPhones. |

### 3. Create the app in App Store Connect

**Apps → + → New App**:

| Field | Answer |
|---|---|
| Platform | iOS |
| Name | `RoadAid: Roadside Help` |
| Primary language | English (U.K.) |
| Bundle ID | `co.roadaid.provider` |
| SKU | `roadaid-ios` |
| User access | Full access |

### 4. Upload, then test on an iPhone

```powershell
pnpm dlx eas-cli@latest submit --platform ios --latest --profile production
```

The build appears under **TestFlight** after Apple processes it. The encryption question is already answered
in the app (`ITSAppUsesNonExemptEncryption` is false). If asked anyway: the app uses only standard
encryption (HTTPS), which is exempt.

Add yourself under **TestFlight → Internal Testing**, install the app with the TestFlight app, and check:

- [ ] The app opens, and the consent, sign-in, PIN and name screens work.
- [ ] The map loads and shows the Google logo. Both iPhones and Android phones use Google Maps.
- [ ] With the phone outside Abuja or location refused, a pickup can still be chosen on the map.
- [ ] A customer can request, be matched, track the responder and finish a job.
- [ ] A provider can upload a document, go online, get an offer with the phone locked, and finish a job.
- [ ] **Delete my account** works for a throwaway customer and a throwaway provider.
- [ ] No button is hidden behind the notch, the keyboard or the bottom bar.

### 5. App Information, age rating, price

| Field | Answer |
|---|---|
| Subtitle (30 characters at most) | `Fuel, towing & lockout help` |
| Category | Navigation. Secondary: Travel |
| Content rights: third-party content? | No |
| License agreement | Apple's standard one |
| Price | Free |
| Availability | Nigeria only |
| EU trader status, if asked | Not a trader: the app is not distributed in the EU. Apple may ask for this even so. |

**Age rating questionnaire**

| Question | Answer |
|---|---|
| Parental controls, age assurance | No |
| **Shared Location** (asked since 16 Nov 2026) | **Yes.** Customers and providers see each other's real location during a job. |
| Unrestricted web access | No |
| User-generated content, social media | No. Ratings and reviews are not published in the app. |
| Messaging and chat | No. People call each other by phone. |
| Advertising | No |
| Dating and relationships | No |
| Profanity, horror, alcohol, tobacco or drugs | None |
| Medical or wellness | None / No |
| Sexual content or nudity | None |
| Violence, guns or other weapons | None |
| Gambling, simulated gambling, contests, loot boxes | None / No |
| Override to a higher rating | 18+, because the privacy policy says RoadAid is not for people under 18 |

### 6. Version page (1.0)

**Screenshots:** 3 to 10 portrait images from the iPhone app, at 1320 × 2868, 1290 × 2796 or 1260 × 2736. If
those are not available, 1284 × 2778 or 1242 × 2688. No iPad images, because the app is iPhone only. Never use
Android screenshots. If App Store Connect also asks for a medium iPhone size, use 1206 × 2622 or 1179 × 2556.
Suggested: home, choosing a service, the price, live tracking, the provider job center.

**Promotional text**

```
Out of fuel, locked out or need a tow in Abuja? Request verified roadside help and follow your responder live on the map.
```

**Description**

```
RoadAid connects drivers in Abuja with verified roadside help.

WHAT YOU CAN REQUEST
• Fuel delivery: petrol or diesel brought to your car
• Towing: a tow operator matched to your vehicle and destination
• Vehicle lockout: help when your keys are locked inside

HOW IT WORKS
1. Choose a service and confirm your pickup point on the map.
2. See the price before you confirm.
3. RoadAid offers your request to a nearby verified provider.
4. Follow your responder live, and call them if you need to.
5. Give the pickup PIN when they arrive, and pay them in cash.

FOR PROVIDERS
Fuel riders, tow operators and lockout technicians can apply in the same app. Upload your documents, and once approved go online to receive nearby jobs, one at a time. Your location is shared only while you are online.

RoadAid currently serves Abuja, Nigeria.

Support: call or WhatsApp 0813 888 8371.
```

**Keywords** (100 characters at most)

```
towing,tow truck,fuel delivery,petrol,diesel,lockout,car,breakdown,abuja,nigeria,emergency
```

| Field | Answer |
|---|---|
| Support URL | `https://roadaid.ng/#support` |
| Marketing URL | `https://roadaid.ng` |
| Version | 1.0.0 |
| Copyright | `2026` and the company's exact legal name |
| Build | The TestFlight build you tested |
| Sign-in required | Yes. User name: the customer review number. Password: its 6-digit code. |
| Contact | A person who answers the phone and email during the review |
| Notes | The "Review notes" in Part 5 |
| Attachment | Recommended: a screen recording of one full job, from the customer and the provider side |
| Version release | Manually release this version |

### 7. App Privacy

Privacy policy URL: `https://roadaid.ng/privacy`. "Do you collect data from this app?" **Yes.** Used for
tracking: **No** for every type. The first table is **App Functionality** and linked to the user **Yes**; User ID and
Device ID are also **Analytics**.

| Apple data type | Why |
|---|---|
| Contact Info → Name | Required at sign-up |
| Contact Info → Phone Number | Sign-in, and calls during a job |
| Contact Info → Physical Address | Pickup address, and the provider's address |
| Location → Precise Location | Pickup point, and live provider position |
| User Content → Photos or Videos | Provider documents and equipment photos |
| User Content → Customer Support | Support messages |
| User Content → Other User Content | Request notes, ratings and reviews |
| Purchases → Purchase History | Requests and their prices |
| Identifiers → User ID | The account |
| Identifiers → Device ID | Push notification token and app install ID |

The Google Maps code inside the iPhone app also collects these (read from its privacy files in the built app):

| Apple data type | Purpose | Linked to the user |
|---|---|---|
| Usage Data → Product Interaction | Analytics | No |
| Diagnostics → Crash Data | Analytics | No |
| Diagnostics → Performance Data | Analytics | No |
| Other Data → Other Data Types | Analytics | Yes |

Do **not** tick Email Address, Payment Info, Other Financial Info, Contacts, Browsing History or any
advertising purpose: the app has no email field, no bank or card form, and no advertising.
Change these answers if that changes.

### 8. Submit

**Add for Review → Submit for Review.** Keep the server, the review logins and the Abuja providers running,
and answer Apple's messages the same day. Reviews can be slower in late December.

### 9. Later iOS updates

```powershell
pnpm dlx eas-cli@latest build --platform ios --profile production --auto-submit
```

Then in App Store Connect: **+ Version**, select the new build, **Submit for Review**.

---

### 10. Text to change with the next update (not before)

The listings describe version 1.0.0, which still offers diesel. When the version with the 2 Jan 2027 client changes is submitted:

- Description, both stores: "Fuel delivery: petrol brought to your car"; "responder" instead of "provider"; "FOR RESPONDERS".
- Apple keywords: remove `diesel`.
- Screenshots, both stores: new fuel details picture (no Diesel button) and any picture showing "Provider".
- Review notes, both stores: "Responder mode" and "responder number" instead of "Provider".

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
  Customer:  +234 800 000 0001   code CUSTOMER_CODE
  Provider:  +234 800 000 0002   code PROVIDER_CODE
Enter the number, then the code. Both accounts already have a name, a PIN and completed jobs.
If you sign out and the app asks for a PIN, tap "Forgot PIN? Get a code by SMS", enter the same code and
choose any new 6-digit PIN. To switch accounts, tap "Use a different number".

Service is limited to Abuja. To test a customer request from outside Nigeria, tap "Change"
next to Pickup, move the map to central Abuja (e.g. Wuse 2) and confirm, then choose a service. Customers pay the
responder in cash for the roadside service; there are no in-app purchases.

Provider mode: sign in with the provider number and tap "Share location and go online", then allow location
"While using the app". While a provider is online their location is shared, including with the
phone locked, so we can offer them nearby jobs and show the customer live arrival tracking. It
stops when they go offline. A persistent "You're online" notification (Android) / the blue location
indicator (iOS) is shown the whole time. RoadAid never asks for "Always" location.

Account deletion: customer home → support button → "Delete my account";
provider Account tab → "Delete my account".
Support: WhatsApp / call +234 813 888 8371.
```

Replace the codes with your real `STORE_REVIEW_LOGINS` values. On the owner's computer, a filled-in copy is in
`apple-review/review-notes.txt` (not in git).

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
