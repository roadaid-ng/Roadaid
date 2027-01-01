import React, { useCallback, useEffect, useRef, useState } from "react";
import { ActivityIndicator, AppState, BackHandler, Linking, Platform, StatusBar, View } from "react-native";
import Constants from "expo-constants";
import { File } from "expo-file-system";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { OnboardingStatus, PRIVACY_POLICY_URL, Role, ServiceType } from "@roadaid/shared";
import * as Location from "expo-location";
import { ACCESS_TOKEN_KEY, ApiError, connectRealtime, forgetTrustedDevice, getInstallId, loadTrustedDevice, refreshSession, REFRESH_TOKEN_KEY, request, roleFromToken, saveSession, rememberPushToken, saveTrustedDevice, setCurrentSession, signOutSession, type TrustedDevice } from "./api/client";
import { clearLocationBuffer, LOCATION_TASK } from "./provider/locationTask";
import { ConsentScreen, hasAcceptedConsent } from "./ConsentScreen";
import CustomerExperience from "./CustomerExperience";
import { DialogHost, showDialog } from "./Dialog";
import { LaunchIntro } from "./LaunchIntro";
import { AccountPage } from "./provider/AccountPage";
import { confirmSignOut } from "./customer/helpers";
import { NameStep, OtpStep, PhoneStep, PinCreateStep, PinStep } from "./provider/AuthSteps";
import { DocumentsStep, ProfileStep, ReviewStep, ServicesStep } from "./provider/OnboardingSteps";
import { PageShell, VerificationProgress } from "./provider/PageShell";
import { ProviderCommandCenter } from "./provider/ProviderCommandCenter";
import { StatusScreen } from "./provider/StatusScreen";
import type { AccountIntent, AppMode, AuthSession, Profile, Step } from "./provider/types";
import { useProviderAccount } from "./provider/useProviderAccount";
import { useProviderJobs } from "./provider/useProviderJobs";
import { useProviderLocation } from "./provider/useProviderLocation";
import { Button, Link, Notice, UiToneContext } from "./ui";
import { useAccountName } from "./useAccountName";

export { ApiError } from "./api/client";

// A job offer must ring even while RoadAid is open (SPEC: offer sound + vibration), e.g. on the account
// pages or in Customer mode. Android hides pushes for the app in front unless this says to show them; the
// "offers" channel adds the sound and vibration. Other notifications stay quiet while the app is open.
Notifications.setNotificationHandler({
  handleNotification: async (notification) => {
    const offer = (notification.request.content.data as { type?: string } | undefined)?.type === "OFFER_NEW";
    return { shouldShowBanner: offer, shouldShowList: offer, shouldPlaySound: offer, shouldSetBadge: false };
  },
});
const EAS_PROJECT_ID = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
const EMPTY_FORM = { fullName: "", address: "", vehicleMake: "", vehicleModel: "", vehiclePlate: "" };

export default function App() {
  const [sessionReady, setSessionReady] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const finishIntro = useCallback(() => setIntroDone(true), []);
  // undefined while reading; asked once on this phone before anything else.
  const [consented, setConsented] = useState<boolean>();
  useEffect(() => { void hasAcceptedConsent().then(setConsented); }, []);
  return (
    <>
      <RoadAidApp onSessionRestored={() => setSessionReady(true)} />
      {consented === false ? <ConsentScreen onAccept={() => setConsented(true)} /> : null}
      <DialogHost />
      {introDone ? null : <LaunchIntro ready={sessionReady} onDone={finishIntro} />}
    </>
  );
}

/** Session, sign-in and provider onboarding state; routes to customer mode, the provider map or the provider pages. */
function RoadAidApp({ onSessionRestored }: { onSessionRestored: () => void }) {
  const [step, setStep] = useState<Step>("phone");
  const [phone, setPhone] = useState("+234");
  const [code, setCode] = useState("");
  const [token, setToken] = useState<string>();
  const [sessionLoading, setSessionLoading] = useState(true);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [profile, setProfile] = useState<Profile>();
  const [services, setServices] = useState<ServiceType[]>([]);
  const [role, setRole] = useState<Role>();
  const [intent, setIntent] = useState<AccountIntent>("CUSTOMER");
  const [mode, setMode] = useState<AppMode>("CUSTOMER");
  const [newProviderEnrollment, setNewProviderEnrollment] = useState(false);
  const [showProviderAccount, setShowProviderAccount] = useState(false);
  const [form, setForm] = useState(EMPTY_FORM);
  // PIN sign-in: the phone remembered on this device, the OTP session waiting for a new PIN, and "Forgot PIN".
  const [trusted, setTrusted] = useState<TrustedDevice>();
  const [pendingAuth, setPendingAuth] = useState<AuthSession>();
  const [resettingPin, setResettingPin] = useState(false);
  // One sign-in request at a time: auto-submit on the sixth digit can fire twice when digits arrive
  // quickly (SMS autofill, paste), and a second OTP submit would fail with "code already used".
  const signingIn = useRef(false);
  const accountName = useAccountName(token);
  const approved = profile?.onboardingStatus === OnboardingStatus.APPROVED;
  const jobs = useProviderJobs({ token, approved, act, setError, onCashCollected: () => account.refreshWallet() });
  const account = useProviderAccount({ token, approved, isProvider: role === Role.PROVIDER, showAccount: showProviderAccount, jobStatus: jobs.job?.status, act });
  const location = useProviderLocation({ token, mode, profile, job: jobs.job, act, load, onAvailability: (availability) => setProfile((current) => (current && current.availability !== availability ? { ...current, availability } : current)) });
  // A timed offer only shows on the job center: leave the account pages when one arrives, so it is not missed.
  const offerWaiting = jobs.offers.length > 0;
  useEffect(() => {
    if (offerWaiting && mode === "PROVIDER") setShowProviderAccount(false);
  }, [offerWaiting, mode]);

  useEffect(() => {
    if (accountName.name) setForm((current) => (current.fullName ? current : { ...current, fullName: accountName.name ?? "" }));
  }, [accountName.name]);

  useEffect(() => {
    Promise.all([
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
      loadTrustedDevice().catch(() => undefined),
    ]).then(([accessToken, refreshToken, device]) => {
      if (device) {
        setTrusted(device);
        setPhone(device.phone);
      }
      if (!(accessToken && refreshToken) && device) setStep("pin");
      if (accessToken && refreshToken) {
        setCurrentSession({ accessToken, refreshToken });
        setToken(accessToken);
        const storedRole = roleFromToken(accessToken);
        setRole(storedRole);
        if (storedRole === Role.PROVIDER) {
          setMode("PROVIDER");
          setStep("status");
          void load(accessToken);
        } else {
          setMode("CUSTOMER");
        }
      }
    }).catch(() => {
      setError("We couldn't restore your saved session. Please sign in again.");
    }).finally(() => {
      setSessionLoading(false);
      onSessionRestored();
    });
  }, []);
  useEffect(() => {
    if (!token || !role || !EAS_PROJECT_ID) return;
    const register = async () => {
      if (Platform.OS === "android") {
        await Notifications.setNotificationChannelAsync("offers", { name: "RoadAid offers", importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 300, 150, 300] });
        // Newsletters use their own quiet channel, so muting news never mutes job offers.
        await Notifications.setNotificationChannelAsync("news", { name: "RoadAid news and offers", importance: Notifications.AndroidImportance.DEFAULT });
      }
      const permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) return;
      const push = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
      await request("/devices", { method: "POST", body: JSON.stringify({ platform: Platform.OS === "ios" ? "IOS" : "ANDROID", token: push.data, app: role === Role.PROVIDER ? "PROVIDER" : "CUSTOMER" }) }, token);
      await rememberPushToken(push.data);
    };
    void register().catch(() => undefined);
  }, [role, token]);
  // While an application is under review, pick up the admin's decision or a request for a new document
  // as soon as it happens (live message) and whenever the app comes back to the front.
  const underReview = Boolean(token && mode === "PROVIDER" && step === "status" && profile && profile.onboardingStatus !== OnboardingStatus.APPROVED);
  useEffect(() => {
    if (!underReview || !token) return;
    const refresh = () => void request<Profile>("/provider/profile", {}, token).then(setProfile).catch(() => undefined);
    const socket = connectRealtime(token);
    socket.on("notification.new", refresh);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") refresh(); });
    return () => { socket.disconnect(); subscription.remove(); };
  }, [underReview, token]);
  useEffect(() => {
    if (Platform.OS !== "android" || token || (step !== "otp" && step !== "pinCreate")) return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setCode("");
      setPendingAuth(undefined);
      setResettingPin(false);
      setStep(trusted ? "pin" : "phone");
      return true;
    });
    return () => subscription.remove();
  }, [step, token, trusted]);
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected error";
      setError(message);
      // An expired session clears the same details as a sign-out: someone else may sign in on this phone next.
      if (message.includes("session has expired")) await signOut(message);
    } finally {
      setBusy(false);
    }
  }
  async function load(accessToken: string) {
    await act(async () => {
      const data = await request<Profile>("/provider/profile", {}, accessToken);
      setProfile(data);
      setServices(data.services.map((item) => item.serviceType));
      setForm((current) => ({
        fullName: current.fullName,
        address: data.address ?? "",
        vehicleMake: data.vehicleMake ?? "",
        vehicleModel: data.vehicleModel ?? "",
        vehiclePlate: data.vehiclePlate ?? "",
      }));
      setStep(
        [
          OnboardingStatus.SUBMITTED,
          OnboardingStatus.APPROVED,
          OnboardingStatus.SUSPENDED,
        ].includes(data.onboardingStatus)
          ? "status"
          : "profile",
      );
    });
  }
  async function sendOtp(forPinReset = resettingPin) {
    // A number this phone already signs in with by PIN needs no SMS (SMS costs money; the PIN does not).
    if (!forPinReset && trusted && phone === trusted.phone) {
      setError("");
      setStep("pin");
      return;
    }
    await act(async () => {
      await request("/auth/otp/request", {
        method: "POST",
        body: JSON.stringify({ phone, deviceId: await getInstallId() }),
      });
      setStep("otp");
    });
  }
  async function verify(entered = code) {
    if (busy || signingIn.current) return;
    signingIn.current = true;
    try { await act(async () => {
      const auth = await request<AuthSession>("/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({ phone, code: entered }),
      });
      setCode("");
      if (auth.user.hasPin && !resettingPin) {
        await rememberDevice(auth);
        await finishSignIn(auth, intent);
        return;
      }
      // First sign-in, or "Forgot PIN": choose a PIN before going in, so later sign-ins skip the SMS.
      setPendingAuth(auth);
      setStep("pinCreate");
    }); } finally { signingIn.current = false; }
  }
  async function rememberDevice(auth: AuthSession) {
    if (!auth.deviceKey) return;
    const device = { phone, deviceKey: auth.deviceKey };
    await saveTrustedDevice(device);
    setTrusted(device);
  }
  async function savePin(pin: string) {
    const auth = pendingAuth;
    if (!auth) return setStep("phone");
    await act(async () => {
      await request("/auth/pin", { method: "POST", body: JSON.stringify({ pin }) }, auth.accessToken, false);
      await rememberDevice(auth);
      setPendingAuth(undefined);
      setResettingPin(false);
      await finishSignIn({ ...auth, user: { ...auth.user, hasPin: true } }, intent);
    });
  }
  async function signInWithPin(pin: string) {
    if (!trusted || signingIn.current) return false;
    signingIn.current = true;
    let signedIn = false;
    try { await act(async () => {
      let auth: AuthSession;
      try {
        auth = await request<AuthSession>("/auth/pin/login", {
          method: "POST",
          body: JSON.stringify({ phone: trusted.phone, pin, deviceKey: trusted.deviceKey }),
        }, undefined, false);
      } catch (e) {
        // The API no longer recognises this phone (PIN removed, device revoked): fall back to an SMS code.
        if (e instanceof ApiError && e.code === "PIN_LOGIN_UNAVAILABLE") {
          await forgetTrustedDevice();
          setTrusted(undefined);
          setStep("phone");
        }
        throw e;
      }
      const chosen: AccountIntent = auth.user.role === Role.PROVIDER ? "PROVIDER" : "CUSTOMER";
      setIntent(chosen);
      await finishSignIn(auth, chosen);
      signedIn = true;
    }); } finally { signingIn.current = false; }
    return signedIn;
  }
  function forgotPin() {
    setResettingPin(true);
    if (trusted) setPhone(trusted.phone);
    void sendOtp(true);
  }
  async function useDifferentNumber() {
    await forgetTrustedDevice();
    setTrusted(undefined);
    setResettingPin(false);
    setPhone("+234");
    setError("");
    setStep("phone");
  }
  /** Saves the session and opens the right place: provider pages, customer home, or new provider sign-up. */
  async function finishSignIn(auth: AuthSession, intent: AccountIntent) {
    await saveSession(auth);
    accountName.adopt(auth.user.fullName);
    setToken(auth.accessToken);
    setRole(auth.user.role);
    if (auth.user.role === Role.PROVIDER) {
      setMode(intent);
      if (intent === "PROVIDER") await load(auth.accessToken);
      else setStep("status");
      return;
    }
    if (intent === "PROVIDER") {
      if (!auth.isNewUser) {
        setMode("CUSTOMER");
        setStep("status");
        throw new Error("This number belongs to a customer account. Customer accounts cannot be converted into provider accounts.");
      }
      setNewProviderEnrollment(true);
      setMode("PROVIDER");
      setStep("profile");
      return;
    }
    setMode("CUSTOMER");
    setStep("status");
  }
  async function saveProfile() {
    if (!token) return;
    await act(async () => {
      // The name belongs to the person's account. A business name saved by an earlier version is left as it is.
      const { fullName, ...vehicle } = form;
      await accountName.save(fullName, token);
      await request(
        "/provider/profile",
        { method: "PUT", body: JSON.stringify(vehicle) },
        token,
      );
      if (newProviderEnrollment) {
        const refreshed = await refreshSession();
        setToken(refreshed.accessToken);
        setRole(Role.PROVIDER);
        setNewProviderEnrollment(false);
      }
      setStep("services");
    });
  }
  async function saveServices() {
    if (!token || !services.length)
      return setError("Choose at least one service.");
    await act(async () => {
      for (const serviceType of services)
        await request(
          "/provider/services",
          {
            method: "POST",
            body: JSON.stringify({
              serviceType,
              details:
                serviceType === ServiceType.FUEL
                  ? {
                      containerCapacityLitres: 25,
                      fuelTypes: ["PETROL", "DIESEL"],
                    }
                  : serviceType === ServiceType.TOWING
                    ? {
                        truckType: "FLATBED",
                        maxVehicleWeightKg: 3500,
                        plate: form.vehiclePlate,
                      }
                    : { toolsDescription: "Professional lockout kit" },
            }),
          },
          token,
        );
      setStep("documents");
    });
  }
  async function upload(docType: string) {
    if (!token) return;
    const picked = await File.pickFileAsync({
      mimeTypes: ["image/jpeg", "image/png", "image/webp", "application/pdf"],
    });
    if (picked.canceled) return;
    await act(async () => {
      const file = picked.result;
      if (file.size > MAX_DOCUMENT_BYTES)
        throw new Error(
          "File size must not exceed 8 MB. Choose a smaller document.",
        );
      const body = new FormData();
      body.append("docType", docType);
      body.append("file", file, file.name);
      await request("/provider/documents", { method: "POST", body }, token);
      setProfile(await request<Profile>("/provider/profile", {}, token));
    });
  }
  async function submit() {
    if (!token) return;
    await act(async () => {
      await request("/provider/submit", { method: "POST" }, token);
      await load(token);
    });
  }
  /**
   * An online provider would keep getting jobs in Customer mode and could not request help there, so ask before
   * taking them offline: doing it silently would cost them jobs (client decision, 1 Jan 2027).
   */
  function switchToCustomer() {
    const leave = () => { setShowProviderAccount(false); setError(""); setMode("CUSTOMER"); };
    const availability = profile?.availability ?? "OFFLINE";
    if (jobs.job || availability === "BUSY") {
      showDialog("Finish your current job first", "You can switch to Customer mode when this job is finished or handed back.");
      return;
    }
    if (!offerWaiting && !["ONLINE", "RESERVED"].includes(availability)) { leave(); return; }
    showDialog(
      "Go offline and switch to Customer mode?",
      `${offerWaiting ? "This declines the job offer waiting for you. " : ""}You won’t receive jobs until you go online again.`,
      [
        { text: "Stay online", style: "cancel" },
        { text: "Go offline and switch", onPress: () => void location.goOffline().then((offline) => { if (offline) leave(); }) },
      ],
    );
  }
  /** Signs out and forgets this account on the phone. `reason` stays on the sign-in screen, such as an expired session. */
  async function signOut(reason = "") {
    await signOutSession();
    // Read from storage when a saved session turns out expired while the app is still opening.
    const device = trusted ?? (await loadTrustedDevice().catch(() => undefined));
    // Stop sharing location (and the "You're online" notification) for the account that just signed out.
    void Location.hasStartedLocationUpdatesAsync(LOCATION_TASK)
      .then((started) => (started ? Location.stopLocationUpdatesAsync(LOCATION_TASK) : undefined))
      .catch(() => undefined)
      // Unsent points belong to the account that just signed out: never upload them under the next one.
      .then(() => clearLocationBuffer());
    setToken(undefined);
    setRole(undefined);
    setProfile(undefined);
    setMode("CUSTOMER");
    // A phone that signs in by PIN goes back to the PIN screen; "Use a different number" forgets it.
    setStep(device ? "pin" : "phone");
    setError(reason);
    // Clear everything tied to the signed-out account, so the next person on this phone never sees
    // its onboarding details, services, wallet, bank details, jobs or notifications.
    setPhone(device?.phone ?? "+234");
    setPendingAuth(undefined);
    setResettingPin(false);
    setCode("");
    setForm(EMPTY_FORM);
    accountName.reset();
    setServices([]);
    jobs.reset();
    account.reset();
    setIntent("CUSTOMER");
    setNewProviderEnrollment(false);
    setShowProviderAccount(false);
  }

  /** Store requirement: delete the account from inside the app. Asks first, then signs out and forgets this phone. */
  function deleteAccount() {
    if (!token) return;
    showDialog(
      "Delete your RoadAid account?",
      "This removes your name, phone number, PIN, saved vehicles and notifications" + (role === Role.PROVIDER ? ", and your documents and location history" : "") + ". Records of finished requests and payments are kept without your details, as the law requires. This cannot be undone.",
      [
        { text: "Keep my account", style: "cancel" },
        {
          text: "Delete account",
          style: "destructive",
          // Errors go in a dialog: customer mode does not show this screen's error line.
          onPress: () => void (async () => {
            try {
              await request("/auth/account/delete", { method: "POST" }, token);
            } catch (e) {
              showDialog("Your account was not deleted", e instanceof Error ? e.message : "Please try again.");
              return;
            }
            await forgetTrustedDevice();
            setTrusted(undefined);
            await signOut();
            setPhone("+234");
            setStep("phone");
            showDialog("Account deleted", "Your RoadAid account and personal details have been removed.");
          })(),
        },
      ],
    );
  }

  // Everyone needs a name in this version. Provider sign-up asks for it in its own form, and an offer or a job in
  // progress comes first: the question waits until it is over.
  const onAJob = approved && (!jobs.loaded || Boolean(jobs.job) || jobs.offers.length > 0);
  const needsName = Boolean(token) && accountName.name === null && !onAJob && (mode === "CUSTOMER" || (step === "status" && Boolean(profile)));

  // A signed-in provider whose profile has not arrived yet: keep the loading screen, never the sign-in page.
  const openingProvider = Boolean(token) && role === Role.PROVIDER && mode === "PROVIDER" && step === "status" && !profile;

  if (sessionLoading || accountName.checking || (openingProvider && (busy || !error))) {
    return <View style={{ flex: 1, backgroundColor: "#191D23", justifyContent: "center", alignItems: "center" }}><StatusBar barStyle="light-content" /><ActivityIndicator color="#F8B13D" accessibilityLabel="Restoring your session" /></View>;
  }

  if (token && openingProvider) {
    return (
      <UiToneContext.Provider value="provider">
        <PageShell>
          <Notice title="We could not open your account" body={error} warning />
          <Button label="Try again" onPress={() => void load(token)} />
          <Link label="Switch to Customer mode" onPress={() => { setError(""); setMode("CUSTOMER"); }} />
          <Link label="Sign out" onPress={() => void signOut()} />
        </PageShell>
      </UiToneContext.Provider>
    );
  }

  if (token && needsName) {
    return (
      <UiToneContext.Provider value="provider">
        <PageShell>
          {error ? <Notice title="We could not continue" body={error} warning /> : null}
          <NameStep provider={role === Role.PROVIDER} busy={busy} onSave={(name) => void act(() => accountName.save(name, token))} onSignOut={() => void signOut()} />
        </PageShell>
      </UiToneContext.Provider>
    );
  }

  if (token && mode === "CUSTOMER") {
    return <CustomerExperience accessToken={token} apiRequest={request} connectRealtime={connectRealtime} notice={error} onSignOut={() => void signOut()} onSessionExpired={() => void signOut()} onDeleteAccount={deleteAccount} onProviderMode={role === Role.PROVIDER ? () => { setError(""); setMode("PROVIDER"); void load(token); } : undefined} />;
  }

  const { wallet } = account;
  if (token && mode === "PROVIDER" && step === "status" && profile?.onboardingStatus === OnboardingStatus.APPROVED && !showProviderAccount) {
    return (
      <UiToneContext.Provider value="provider">
        <ProviderCommandCenter
          jobNotice={jobs.jobNotice}
          onDismissJobNotice={() => jobs.setJobNotice("")}
          point={location.providerPoint}
          token={token}
          serviceType={jobs.job?.serviceType ?? jobs.offers[0]?.request.serviceType ?? profile.services?.[0]?.serviceType}
          availability={profile.availability ?? "OFFLINE"}
          trackingState={location.trackingState}
          commissionPolicy={wallet ? { dueKobo: wallet.cashCommissionDueKobo, limitKobo: wallet.cashCommissionLimitKobo, remainingKobo: wallet.cashCommissionRemainingKobo, blocked: wallet.commissionBlocked } : undefined}
          offers={jobs.offers}
          job={jobs.job}
          busy={busy}
          error={error}
          onGoOnline={() => void location.goOnline()}
          onGoOffline={() => void location.goOffline()}
          onRespond={(id, accept) => void jobs.respondToOffer(id, accept)}
          onProgress={(status) => void jobs.progressJob(status)}
          pickupPin={jobs.pickupPin}
          onPickupPinChange={jobs.setPickupPin}
          onCollectCash={() => void jobs.collectCash()}
          onCancelJob={() => void jobs.cancelJob()}
          onLocationSettings={() => void Linking.openSettings()}
          onCustomerMode={switchToCustomer}
          onAccount={() => setShowProviderAccount(true)}
        />
      </UiToneContext.Provider>
    );
  }

  if (token && mode === "PROVIDER" && step === "status" && profile?.onboardingStatus === OnboardingStatus.APPROVED && showProviderAccount) {
    return (
      <UiToneContext.Provider value="provider">
        <AccountPage
          profile={profile}
          fullName={accountName.name}
          wallet={wallet}
          payouts={account.payouts}
          jobs={account.providerJobs}
          notifications={account.providerNotifications}
          busy={busy}
          error={error}
          onBack={() => { setError(""); setShowProviderAccount(false); }}
          onRefresh={async () => { await Promise.all([account.refreshAll(), request<Profile>("/provider/profile", {}, token).then(setProfile).catch(() => undefined)]); }}
          onRateCustomer={(requestId, rating) => void account.rateCustomer(requestId, rating)}
          onReadAll={() => void account.markAllNotificationsRead()}
          onRead={(item) => void account.readNotification(item)}
          onUpload={(docType) => void upload(docType)}
          onCustomerMode={switchToCustomer}
          onSignOut={() => confirmSignOut(() => void signOut())}
          onDeleteAccount={deleteAccount}
        />
      </UiToneContext.Provider>
    );
  }

  return (
    <UiToneContext.Provider value="provider">
      <PageShell>
        {token && role === Role.PROVIDER ? (
          <><Link label="Switch to Customer mode" onPress={() => setMode("CUSTOMER")} /><Link label="Sign out" onPress={() => void signOut()} /><Link label="Privacy policy" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} /><Link label="Delete my account" onPress={deleteAccount} /></>
        ) : null}
        <VerificationProgress step={step} />
        {error ? (
          <Notice title="We could not continue" body={error} warning />
        ) : null}
        {step === "phone" && <PhoneStep intent={intent} onIntent={setIntent} phone={phone} onPhone={setPhone} busy={busy} onSendOtp={() => void sendOtp()} />}
        {step === "otp" && <OtpStep phone={phone} code={code} onCode={setCode} busy={busy} onVerify={(entered) => void verify(entered)} onResend={() => void sendOtp(true)} onChangeNumber={() => { setCode(""); setResettingPin(false); setStep("phone"); }} />}
        {step === "pin" && trusted && <PinStep phone={trusted.phone} busy={busy} onSignIn={signInWithPin} onForgot={forgotPin} onChangeNumber={() => void useDifferentNumber()} />}
        {step === "pinCreate" && <PinCreateStep resetting={resettingPin} busy={busy} onSave={(pin) => void savePin(pin)} />}
        {step === "profile" && <ProfileStep profile={profile} form={form} onForm={setForm} busy={busy} onSave={() => void saveProfile()} />}
        {step === "services" && <ServicesStep services={services} onServices={setServices} busy={busy} onSave={() => void saveServices()} onStep={setStep} />}
        {step === "documents" && <DocumentsStep profile={profile} onUpload={(docType) => void upload(docType)} onStep={setStep} />}
        {step === "review" && <ReviewStep profile={profile} form={form} services={services} busy={busy} onSubmit={() => void submit()} onStep={setStep} />}
        {step === "status" && (
          <StatusScreen
            profile={profile}
            busy={busy}
            onRefresh={() => { if (token) void load(token); }}
            onUpload={(docType) => void upload(docType)}
          />
        )}
      </PageShell>
    </UiToneContext.Provider>
  );
}
