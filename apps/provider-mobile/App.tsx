import React, { useCallback, useEffect, useState } from "react";
import { ActivityIndicator, BackHandler, Linking, Platform, StatusBar, View } from "react-native";
import Constants from "expo-constants";
import { File } from "expo-file-system";
import * as Notifications from "expo-notifications";
import * as SecureStore from "expo-secure-store";
import { OnboardingStatus, Role, ServiceType } from "@roadaid/shared";
import { ACCESS_TOKEN_KEY, clearSession, connectRealtime, refreshSession, REFRESH_TOKEN_KEY, request, roleFromToken, saveSession, setCurrentSession } from "./api/client";
import CustomerExperience from "./CustomerExperience";
import { DialogHost } from "./Dialog";
import { LaunchIntro } from "./LaunchIntro";
import { JobHistoryPanel, NotificationsPanel } from "./provider/AccountPanels";
import { OtpStep, PhoneStep } from "./provider/AuthSteps";
import { EarningsPanel } from "./provider/EarningsPanel";
import { DocumentsStep, ProfileStep, ReviewStep, ServicesStep } from "./provider/OnboardingSteps";
import { PageShell, VerificationProgress } from "./provider/PageShell";
import { ProviderCommandCenter } from "./provider/ProviderCommandCenter";
import { StatusScreen } from "./provider/StatusScreen";
import type { AccountIntent, AppMode, AuthSession, Profile, Step } from "./provider/types";
import { useProviderAccount } from "./provider/useProviderAccount";
import { useProviderJobs } from "./provider/useProviderJobs";
import { useProviderLocation } from "./provider/useProviderLocation";
import { Link, Notice, UiToneContext } from "./ui";

export { ApiError } from "./api/client";

const EAS_PROJECT_ID = Constants.expoConfig?.extra?.eas?.projectId ?? Constants.easConfig?.projectId;
const MAX_DOCUMENT_BYTES = 8 * 1024 * 1024;
const EMPTY_FORM = { businessName: "", address: "", vehicleMake: "", vehicleModel: "", vehiclePlate: "" };

export default function App() {
  const [sessionReady, setSessionReady] = useState(false);
  const [introDone, setIntroDone] = useState(false);
  const finishIntro = useCallback(() => setIntroDone(true), []);
  return (
    <>
      <RoadAidApp onSessionRestored={() => setSessionReady(true)} />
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
  const approved = profile?.onboardingStatus === OnboardingStatus.APPROVED;
  const jobs = useProviderJobs({ token, approved, act, setError, onCashCollected: () => account.refreshWallet() });
  const account = useProviderAccount({ token, approved, isProvider: role === Role.PROVIDER, showAccount: showProviderAccount, jobStatus: jobs.job?.status, act, setError });
  const location = useProviderLocation({ token, mode, profile, job: jobs.job, act, load });

  useEffect(() => {
    Promise.all([
      SecureStore.getItemAsync(ACCESS_TOKEN_KEY),
      SecureStore.getItemAsync(REFRESH_TOKEN_KEY),
    ]).then(([accessToken, refreshToken]) => {
      if (accessToken && refreshToken) {
        setCurrentSession({ accessToken, refreshToken });
        setToken(accessToken);
        const storedRole = roleFromToken(accessToken);
        setRole(storedRole);
        if (storedRole === Role.PROVIDER) {
          setMode("PROVIDER");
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
      if (Platform.OS === "android") await Notifications.setNotificationChannelAsync("offers", { name: "RoadAid offers", importance: Notifications.AndroidImportance.MAX, vibrationPattern: [0, 300, 150, 300] });
      const permission = await Notifications.requestPermissionsAsync();
      if (!permission.granted) return;
      const push = await Notifications.getExpoPushTokenAsync({ projectId: EAS_PROJECT_ID });
      await request("/devices", { method: "POST", body: JSON.stringify({ platform: Platform.OS === "ios" ? "IOS" : "ANDROID", token: push.data, app: role === Role.PROVIDER ? "PROVIDER" : "CUSTOMER" }) }, token);
    };
    void register().catch(() => undefined);
  }, [role, token]);
  useEffect(() => {
    if (Platform.OS !== "android" || token || step !== "otp") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => { setCode(""); setStep("phone"); return true; });
    return () => subscription.remove();
  }, [step, token]);
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected error";
      setError(message);
      if (message.includes("session has expired")) {
        setToken(undefined);
        setStep("phone");
      }
    } finally {
      setBusy(false);
    }
  }
  async function load(accessToken: string) {
    await act(async () => {
      const data = await request<Profile>("/provider/profile", {}, accessToken);
      setProfile(data);
      setServices(data.services.map((item) => item.serviceType));
      setForm({
        businessName: data.businessName ?? "",
        address: data.address ?? "",
        vehicleMake: data.vehicleMake ?? "",
        vehicleModel: data.vehicleModel ?? "",
        vehiclePlate: data.vehiclePlate ?? "",
      });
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
  async function sendOtp() {
    await act(async () => {
      await request("/auth/otp/request", {
        method: "POST",
        body: JSON.stringify({ phone }),
      });
      setStep("otp");
    });
  }
  async function verify(entered = code) {
    if (busy) return;
    await act(async () => {
      const auth = await request<AuthSession>("/auth/otp/verify", {
        method: "POST",
        body: JSON.stringify({ phone, code: entered }),
      });
      await saveSession(auth);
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
    });
  }
  async function saveProfile() {
    if (!token) return;
    await act(async () => {
      await request(
        "/provider/profile",
        { method: "PUT", body: JSON.stringify(form) },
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
  async function signOut() {
    await clearSession();
    setToken(undefined);
    setRole(undefined);
    setProfile(undefined);
    setMode("CUSTOMER");
    setStep("phone");
    setError("");
    // Clear everything tied to the signed-out account, so the next person on this phone never sees
    // its onboarding details, services, wallet, bank details, jobs or notifications.
    setPhone("+234");
    setCode("");
    setForm(EMPTY_FORM);
    setServices([]);
    jobs.reset();
    account.reset();
    setIntent("CUSTOMER");
    setNewProviderEnrollment(false);
    setShowProviderAccount(false);
  }

  if (sessionLoading) {
    return <View style={{ flex: 1, backgroundColor: "#191D23", justifyContent: "center", alignItems: "center" }}><StatusBar barStyle="light-content" /><ActivityIndicator color="#F8B13D" accessibilityLabel="Restoring your session" /></View>;
  }

  if (token && mode === "CUSTOMER") {
    return <CustomerExperience accessToken={token} apiRequest={request} connectRealtime={connectRealtime} notice={error} onSignOut={() => void signOut()} onSessionExpired={() => void signOut()} onProviderMode={role === Role.PROVIDER ? () => { setError(""); setMode("PROVIDER"); void load(token); } : undefined} />;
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
          onCustomerMode={() => setMode("CUSTOMER")}
          onAccount={() => setShowProviderAccount(true)}
        />
      </UiToneContext.Provider>
    );
  }

  return (
    <UiToneContext.Provider value="provider">
      <PageShell>
        {token && role === Role.PROVIDER ? (
          <><Link label="Switch to Customer mode" onPress={() => setMode("CUSTOMER")} />{showProviderAccount ? <Link label="Back to job center" onPress={() => setShowProviderAccount(false)} /> : null}<Link label="Sign out" onPress={() => void signOut()} /></>
        ) : null}
        <VerificationProgress step={step} />
        {error ? (
          <Notice title="We could not continue" body={error} warning />
        ) : null}
        {step === "phone" && <PhoneStep intent={intent} onIntent={setIntent} phone={phone} onPhone={setPhone} busy={busy} onSendOtp={() => void sendOtp()} />}
        {step === "otp" && <OtpStep phone={phone} code={code} onCode={setCode} busy={busy} onVerify={(entered) => void verify(entered)} onResend={() => void sendOtp()} onChangeNumber={() => { setCode(""); setStep("phone"); }} />}
        {step === "profile" && <ProfileStep profile={profile} form={form} onForm={setForm} busy={busy} onSave={() => void saveProfile()} />}
        {step === "services" && <ServicesStep services={services} onServices={setServices} busy={busy} onSave={() => void saveServices()} onStep={setStep} />}
        {step === "documents" && <DocumentsStep profile={profile} onUpload={(docType) => void upload(docType)} onStep={setStep} />}
        {step === "review" && <ReviewStep profile={profile} form={form} services={services} busy={busy} onSubmit={() => void submit()} onStep={setStep} />}
        {step === "status" && (
          <StatusScreen
            profile={profile}
            account={showProviderAccount ? <>
              <NotificationsPanel notifications={account.providerNotifications} onReadAll={() => void account.markAllNotificationsRead()} onRead={(item) => void account.readNotification(item)} />
              <JobHistoryPanel jobs={account.providerJobs} onRateCustomer={(requestId, rating) => void account.rateCustomer(requestId, rating)} />
            </> : null}
            earnings={
              <EarningsPanel
                wallet={wallet}
                payouts={account.payouts}
                bank={account.bank} onBank={account.setBank}
                payoutNaira={account.payoutNaira} onPayoutNaira={account.setPayoutNaira}
                pendingCommissionReference={account.pendingCommissionReference}
                busy={busy}
                onSettleCommission={(requestId) => void account.settleCommission(requestId)}
                onSaveBank={() => void account.saveBank()}
                onRequestPayout={() => void account.requestPayout()}
              />
            }
            trackingState={location.trackingState}
            job={jobs.job}
            offers={jobs.offers}
            busy={busy}
            onLocationSettings={() => void Linking.openSettings()}
            onProgress={(status) => void jobs.progressJob(status)}
            onCancelJob={() => void jobs.cancelJob()}
            onGoOnline={() => void location.goOnline()}
            onRespond={(id, accept) => void jobs.respondToOffer(id, accept)}
            onRefresh={() => { if (token) void load(token); }}
          />
        )}
      </PageShell>
    </UiToneContext.Provider>
  );
}
