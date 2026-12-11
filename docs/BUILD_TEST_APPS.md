# Building the preview and production test apps (APK)

This guide assumes you have never built the app before. It produces Android `.apk` files you install
directly on a phone to test before anything goes to the stores. For the store upload itself
(`.aab` for Play, the iPhone build for Apple) see `docs/STORE_SUBMISSION.md`.

## What you can build

| Build profile | What it is | Talks to | Use it for |
|---|---|---|---|
| `preview` | Android `.apk`, release mode, no developer tools | the server in the EAS **preview** environment (now `https://api.roadaid.ng/v1`) | Testing on real phones, sharing with testers |
| `production-apk` | The exact production app, as an `.apk` you can install directly | the server in the EAS **production** environment (`https://api.roadaid.ng/v1`) | A last check of exactly what goes to the store |
| `production` | Android App Bundle `.aab` (Play only accepts this) | production | Uploading to Google Play (`docs/STORE_SUBMISSION.md`) |
| `development` | Developer build that loads code from your computer | your local `.env` | Day-to-day coding only. Not for testing a release. |

Both test builds use the **live production server**, so everything you do in them is real:
- requests go to real providers
- SMS codes are real
- new accounts are real

Use your own phone numbers, cancel test requests you don't need, and start the name of any test
account with "TEST".

The builds run on Expo's computers (EAS Build), not yours. Your computer only sends the code and waits.

---

## Part A: One-time preparation

### A1. Open PowerShell in the app folder

1. Press the **Windows key**, type `PowerShell`, and open **Windows PowerShell**.
2. Go to the mobile app folder:

   ```powershell
   cd C:\Users\USER\Documents\GitHub\Roadaid\apps\provider-mobile
   ```

Every command below is typed in this window, from this folder. Paste a command and press **Enter**.

### A2. Check the tools are installed

```powershell
node --version
```

It must print `v20` or higher. If it says "not recognized", install the **LTS** version from
https://nodejs.org, close PowerShell, and open it again (step A1).

```powershell
pnpm --version
```

If it says "not recognized":

```powershell
npm install -g pnpm
```

### A3. Install the project's packages (first time, and after every `git pull`)

```powershell
cd C:\Users\USER\Documents\GitHub\Roadaid
```

```powershell
pnpm install --config.virtual-store-dir=C:/pnpm-ra
```

```powershell
cd C:\Users\USER\Documents\GitHub\Roadaid\apps\provider-mobile
```

### A4. Sign in to Expo

```powershell
pnpm dlx eas-cli@latest whoami
```

- If it prints `leroicodes`, you're signed in. Go to A5.
- If it says "Not logged in", sign in. It asks for the Expo email or username and password. Type them
  in the window; the password stays hidden while you type.

  ```powershell
  pnpm dlx eas-cli@latest login
  ```

### A5. Check the build settings on Expo

```powershell
pnpm dlx eas-cli@latest env:list --environment preview
```

```powershell
pnpm dlx eas-cli@latest env:list --environment production
```

Each list must contain:

| Name | Value |
|---|---|
| `EXPO_PUBLIC_API_URL` | `https://api.roadaid.ng/v1` |
| `EXPO_PUBLIC_GOOGLE_MAPS_ANDROID_KEY` | your Android Maps key |
| `EXPO_PUBLIC_GOOGLE_MAPS_IOS_KEY` | your iOS Maps key |

They are all set today. If one is ever missing, the build stops with a clear message naming it. To
add one (example for preview):

```powershell
pnpm dlx eas-cli@latest env:create --environment preview --name EXPO_PUBLIC_API_URL --value https://api.roadaid.ng/v1 --visibility plaintext
```

### A6. Rotate the Android signing key, once, before your first test build

The old key was exposed in git history. Make the new key now, so your test builds are signed exactly
like the store build and you don't have to reinstall later.

1. Open the credentials menu:

   ```powershell
   pnpm dlx eas-cli@latest credentials --platform android
   ```

2. Use the arrow keys and **Enter**:
   1. **Which build profile?** → `production`
   2. **Keystore: Manage everything needed to build your project** → **Set up a new keystore** (if it
      only offers to delete, delete the old one first, then choose set up)
   3. **Generate a new Android Keystore?** → **Yes**
3. In the same menu, choose **Download existing keystore**. Save the `.jks` file and the passwords it
   shows into a password manager, not into the project folder.
4. In the same menu, note the **SHA1 Fingerprint** shown for the keystore (looks like
   `AB:12:CD:…`).
5. Google Cloud console → **APIs & Services → Credentials** → open your **Android Maps keys** (the
   development and production ones) → **Android apps** → **Add** → package `co.roadaid.provider` and
   the new SHA-1 → **Save**. Remove the old SHA-1 from the list after the new build works.

All EAS profiles share this key, so preview and production APKs are signed the same way.

> If an older RoadAid build is installed on a phone and was signed with the old key, installing the
> new APK fails with "App not installed" or "package conflicts". Uninstall RoadAid from that phone
> first (Settings → Apps → RoadAid → Uninstall). Its sign-in and saved settings are lost; the account
> on the server is not.

---

## Part B: Build the preview APK

1. Make sure you have the latest code. Close any open editor windows first.

   ```powershell
   cd C:\Users\USER\Documents\GitHub\Roadaid
   ```

   ```powershell
   git pull
   ```

   If you did pull new code, run A3 again.

2. Go to the app folder and start the build:

   ```powershell
   cd C:\Users\USER\Documents\GitHub\Roadaid\apps\provider-mobile
   ```

   ```powershell
   pnpm dlx eas-cli@latest build --platform android --profile preview
   ```

3. Answer the questions if any appear:
   - **"Generate a new Android Keystore?"** should not appear after A6. If it does, answer **No**,
     press **Ctrl+C** to stop, and redo A6. Building with a fresh unknown key breaks the map.
   - Anything about "commit your changes": answer **Yes, continue**. EAS builds the files as they are
     on your computer.
4. The window prints a link like `https://expo.dev/accounts/leroicodes/projects/roadaid-provider/builds/…`.
   The build waits in a queue, then takes about **15–25 minutes**. You can close PowerShell; the build
   continues. Open the link to watch it.
5. When it finishes, the page shows **Install** and a **QR code**.

## Part C: Build the production APK

Same as Part B, with the other profile:

```powershell
pnpm dlx eas-cli@latest build --platform android --profile production-apk
```

This is the same app, server and settings as the Play Store build, packaged as an APK so you can
install it directly. Build it last, after the preview tests pass, and repeat the key tests on it
(sign-in, map, go online, a request end to end).

## Part D: Install an APK on an Android phone

1. On the phone, scan the build page's **QR code** with the camera, or open the build link in Chrome
   on the phone (send it to yourself on WhatsApp).
2. Tap **Install** (or **Download**). Chrome may warn "File might be harmful" → **Download anyway**.
3. Open the downloaded file (notification, or Files → Downloads → the `.apk`).
4. If Android says the browser is **not allowed to install unknown apps**: tap **Settings**, turn on
   **Allow from this source**, go back.
5. Tap **Install**. If **Google Play Protect** warns "Unsafe app blocked" or "unrecognized developer",
   tap **More details → Install anyway**. It does this for any app not from the Play Store.
6. "App not installed" → an older RoadAid signed with a different key is on the phone. Uninstall it
   and try again (see the note in A6).

Preview and production APKs have the same app ID, so installing one replaces the other. Your sign-in is
usually kept.

## Part E: iPhone test builds

iPhones cannot install APKs. Test the iPhone app through **TestFlight**: follow
`docs/STORE_SUBMISSION.md` Part 4, steps 1–3 (build, create the app, upload). Then:
1. App Store Connect → TestFlight → **Internal Testing** → add yourself.
2. Install the **TestFlight** app on the iPhone from the App Store.
3. Open the invitation email on the iPhone → **View in TestFlight** → **Install**.

## If a build fails

Open the build link → the red step → read the last lines.

| Message | Fix |
|---|---|
| `Missing native Google Maps build variables` | A Maps key is missing in that environment: A5. |
| `EXPO_PUBLIC_API_URL must be an https API address` | The API URL is missing or not `https://` in that environment: A5. |
| `Gradle build failed` / `Run gradlew` | Send the full log to the developer. Often a package was added without running A3 and committing `pnpm-lock.yaml`. |
| `You have reached the free plan's build limit` / long queue | Wait, or upgrade the Expo plan for priority builds. |
| Map is grey/blank in the app | The key's SHA-1 list is missing this build's keystore SHA-1 (A6, step 5). Wait 5 minutes after saving in Google Cloud. |

---

## Part F: What to test in the preview build

Use **two phones**, one as the customer and one as the provider, and the admin site on a computer
(`https://roadaid.ng/admin`). Test on at least one **older or cheaper Android** (small screen,
Android 10–12) and one **newer one** (Android 14+). Tick each line. Note the phone model when
something fails, and take a screenshot.

### 1. First launch and sign-in
- [ ] App opens on the dark RoadAid splash, then the consent screen. "Read the privacy policy" opens the website.
- [ ] Customer: enter a number → SMS code arrives → enter it → create a 6-digit PIN.
- [ ] Close the app fully (swipe it away) and reopen: still signed in, PIN screen or home as expected.
- [ ] Sign out → close the app → reopen: **stays signed out**. This was a bug before.
- [ ] Sign back in with the PIN; then "Forgot PIN" works through SMS.
- [ ] Store review numbers (once `STORE_REVIEW_LOGINS` is set on the server): sign in with the fixed codes, no SMS needed.

### 2. Customer
- [ ] Allow location when asked → the map shows streets and your position. **A blank map means a Maps key problem.**
- [ ] Moving the pickup pin and searching an address both work; outside Abuja is refused politely.
- [ ] Prices: fuel ₦2,800 delivery + per litre; towing ₦22,000 incl. 5 km then ₦700/km; lockout ₦12,000.
- [ ] Request each service: fuel, towing (with destination), lockout.
- [ ] While searching: the text is truthful; cancel works.
- [ ] After a provider accepts: provider name, phone, vehicle, live position and ETA show; "Call" opens the dialer.
- [ ] Share trip link opens in a browser.
- [ ] Arrival, start, completion screens appear in order; cash payment confirmation shows the exact amount.
- [ ] Rate the provider; request appears in history with the right status and amount.
- [ ] Notifications arrive with the app closed (provider assigned, arrived, completed).
- [ ] Help screen: **WhatsApp** opens a chat with 0813 888 8371; **Call** opens the dialer with it.
- [ ] Home: each service row has **Learn more**; it opens the guide (also before the pickup is found), the request button starts that service, × / back / tapping outside closes it.
- [ ] Fuel: the litre stepper stops at 5 and 15; the text says "From 5 to 15 litres per delivery."
- [ ] "RoadAid news and offers" switch turns on and off and stays after reopening.
- [ ] **Delete my account** (use a spare test number): asks first, then signs out; signing in again with that number starts a fresh account.

### 3. Provider: application and approval
- [ ] On "How will you use RoadAid?" choose **Provider**, sign in, fill the application, pick services, upload each document.
- [ ] Admin: the application appears; ticking the checklist boxes is **instant** and other boxes stay clickable; approve.
- [ ] Phone: the app moves from "under review" to the job center without signing out.

### 4. Provider: going online and tracking (the change made today; test carefully)
- [ ] Tap **Go online** → only **one** location prompt → choose **"While using the app"** → you go online.
- [ ] Android: the "RoadAid: You're online" notification appears and stays.
- [ ] Choosing "Don't allow" → you stay offline with a clear message; **Turn on location sharing** opens settings.
- [ ] With the app in the background (home button), an offer still arrives as a notification with sound.
- [ ] **Lock the provider phone during an active job for 2+ minutes while moving.** The customer phone keeps getting fresh positions about every 5 seconds and never shows old positions as live.
- [ ] Turn off mobile data on the provider phone for 30–60 s during a job: customer sees "Location update delayed", then catches up.
- [ ] Swipe the app away while online: within about 2 minutes no new offers come (expected). Reopen: tracking resumes.
- [ ] Go offline: the notification disappears.
- [ ] Only one job at a time: while on a job, no second offer arrives.
- [ ] Accept, decline and let an offer expire: each behaves correctly.

### 5. Provider: account screen
- [ ] Back arrow and the four tabs (Earnings, Jobs, Inbox, Account) work; pull down refreshes.
- [ ] **Earnings** after a cash job: commission owed, the jobs list, your `RA-…` reference, and either RoadAid's bank details or the "contact support" note (until the bank details are set on the server). Long-press copies values.
- [ ] Commission over ₦15,000: going online is refused with the "transfer what you owe" message.
- [ ] Admin → Finance → **Cash commission owed**: the provider is listed; **Record transfer** with an amount above what's owed is refused; a part amount works; the same bank reference twice is refused; the provider gets "Commission payment received" and can go online again.
- [ ] Bank account save and payout request work.
- [ ] Jobs tab history, Inbox (mark read), Account tab (WhatsApp, call, news switch, customer mode, privacy, sign out, delete).

### 6. Admin
- [ ] Newsletter tab: reach numbers match opted-in test accounts. **Only send one to a test audience you control**: sends are real and limited to one per 7 days.
- [ ] Delete account buttons work on a test user (super admin only).

### 7. General
- [ ] No text is cut off or overlapping on the small phone, and with the phone's font size set to large.
- [ ] Battery saver on: going online and a job still work.
- [ ] No screen shows "test", "TODO", English placeholders, or developer error text.
- [ ] Airplane mode on the customer phone: clear "no connection" messages, no crash; recovers when back online.

When everything passes in `preview`, build `production-apk` (Part C), repeat sections 1, 2 (one request),
and 4 (first four lines), then continue with `docs/STORE_SUBMISSION.md`.
