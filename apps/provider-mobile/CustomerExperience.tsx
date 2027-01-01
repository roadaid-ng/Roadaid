import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  BackHandler,
  KeyboardAvoidingView,
  Platform,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  View,
} from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { ABUJA_SERVICE_AREA_ERROR, FuelType, isWithinAbujaServiceArea, LockType, ServiceType } from "@roadaid/shared";
import { io } from "socket.io-client";
import { showDialog } from "./Dialog";
import { tidyName } from "./useAccountName";
import LocationPicker from "./LocationPicker";
import { resolveAddress } from "./address";
import { CustomerActiveMap } from "./customer/ActiveTrip";
import { ACTIVE_STATUSES, currentResponderPosition, newRequestKey, positionAgeSeconds } from "./customer/helpers";
import { HomeScreen } from "./customer/HomeScreen";
import { Notifications } from "./customer/Notifications";
import { QuoteFooter, QuoteReview } from "./customer/QuoteReview";
import { RequestHistory } from "./customer/RequestHistory";
import { Header } from "./customer/Section";
import { isBeneficiaryComplete, ServiceDetails } from "./customer/ServiceDetails";
import { Support } from "./customer/Support";
import type { ApiRequest, InboxNotification, PickupState, Quote, Rate, RoadRequest, Screen } from "./customer/types";
import { useCustomerRequests } from "./customer/useCustomerRequests";
import { mutedText, Notice } from "./ui";
import { colors } from "./ui/theme";

/** Customer mode: owns the booking flow state and routes between the customer screens. */
export default function CustomerExperience({
  accessToken,
  apiRequest,
  connectRealtime,
  onProviderMode,
  onSignOut,
  onSessionExpired,
  onDeleteAccount,
  notice,
}: {
  accessToken: string;
  connectRealtime?: (token: string) => ReturnType<typeof io>;
  apiRequest: ApiRequest;
  onProviderMode?: () => void;
  onSignOut: () => void;
  onSessionExpired: () => void;
  onDeleteAccount: () => void;
  notice?: string;
}) {
  const request = apiRequest;
  const [screen, setScreen] = useState<Screen>("home");
  const token = accessToken;
  const [service, setService] = useState<ServiceType>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice ?? "");
  const [quote, setQuote] = useState<Quote>();
  const [rates, setRates] = useState<Rate[]>([]);
  const [notifications, setNotifications] = useState<InboxNotification[]>([]);
  const [pickup, setPickup] = useState({
    lat: 9.0765,
    lng: 7.3986,
    address: "",
    note: "",
  });
  const [pickupState, setPickupState] = useState<PickupState>("locating");
  const [fuel, setFuel] = useState({ fuelType: FuelType.PETROL, litres: "5" });
  const [tow, setTow] = useState({
    address: "",
    vehicleCondition: "",
    lat: "",
    lng: "",
  });
  const [lockType, setLockType] = useState<LockType>(LockType.KEYS_INSIDE);
  const [notes, setNotes] = useState("");
  const [paymentMethod] = useState<"CASH">("CASH");
  const [bookingForOther, setBookingForOther] = useState(false);
  const [beneficiary, setBeneficiary] = useState({ name: "", phone: "+234" });
  const [support, setSupport] = useState({ subject: "", message: "" });
  const [locationTarget, setLocationTarget] = useState<"PICKUP" | "DESTINATION">("PICKUP");
  const [locationReturn, setLocationReturn] = useState<"home" | "details">("details");
  const contentScrollRef = useRef<{ scrollTo: (options: { y?: number; animated?: boolean }) => void } | null>(null);
  const initialLocationRequested = useRef(false);
  const previousActiveId = useRef<string | undefined>(undefined);
  const createKey = useRef(newRequestKey());
  const requests = useCustomerRequests({ token, request, connectRealtime, act, setError });
  const { history, setHistory, historyLoaded, positions } = requests;
  useEffect(() => {
    if (initialLocationRequested.current) return;
    initialLocationRequested.current = true;
    void locate();
  }, []);
  useEffect(() => {
    if (Platform.OS !== "android" || screen === "home") return;
    const subscription = BackHandler.addEventListener("hardwareBackPress", () => {
      setScreen(screen === "location" || screen === "quote" ? "details" : "home");
      return true;
    });
    return () => subscription.remove();
  }, [screen]);
  useEffect(() => {
    if (!token) return;
    request<Rate[]>("/pricing/rates", {}, token).then(setRates).catch(() => undefined);
  }, [token, request]);
  useEffect(() => {
    contentScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [screen]);
  // Problems are shown at the top of the page; without this, a button lower down seems to do nothing.
  useEffect(() => {
    if (error) contentScrollRef.current?.scrollTo({ y: 0, animated: true });
  }, [error]);
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (e) {
      const message = e instanceof Error ? e.message : "Unexpected error";
      setError(message);
      if (message.includes("session has expired")) onSessionExpired();
    } finally {
      setBusy(false);
    }
  }
  function details() {
    if (service === ServiceType.FUEL)
      return { fuelType: fuel.fuelType, litres: Number(fuel.litres) };
    if (service === ServiceType.TOWING)
      return {
        destination: {
          lat: Number(tow.lat),
          lng: Number(tow.lng),
          address: tow.address,
        },
        vehicleCondition: tow.vehicleCondition,
      };
    return { lockType, notes };
  }
  async function locate() {
    setPickupState("locating");
    setError("");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted)
        throw new Error(
          "Allow precise location so RoadAid can place the responder at your roadside pickup.",
        );
      const recent = await Location.getLastKnownPositionAsync({
        maxAge: 60_000,
        requiredAccuracy: 100,
      });
      const point = recent ?? await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const next = { lat: point.coords.latitude, lng: point.coords.longitude };
      if (!isWithinAbujaServiceArea(next)) throw new Error(ABUJA_SERVICE_AREA_ERROR);
      const resolved = await resolveAddress(next, () => request<{ lat: number; lng: number; address: string }>("/maps/reverse", { method: "POST", body: JSON.stringify(next) }, token));
      setPickup((p) => ({ ...p, ...resolved }));
      setPickupState("resolved");
    } catch (reason) {
      setPickupState("error");
      setError(reason instanceof Error ? reason.message : "Your current location is unavailable. Choose the pickup on the map.");
    }
  }
  async function getQuote() {
    if (!service || !pickup.address.trim())
      return setError("Enter a clear pickup address.");
    await act(async () => {
      setQuote(
        await request(
          "/pricing/quote",
          {
            method: "POST",
            body: JSON.stringify({
              serviceType: service,
              pickup: { lat: pickup.lat, lng: pickup.lng },
              details: details(),
            }),
          },
          token,
        ),
      );
      setScreen("quote");
    });
  }
  async function loadHistory() {
    await act(async () => {
      setHistory(await request("/requests", {}, token));
      setScreen("history");
    });
  }
  async function loadNotifications() {
    await act(async () => {
      setNotifications(await request<InboxNotification[]>("/notifications", {}, token));
      setScreen("notifications");
    });
  }
  async function readNotification(item: InboxNotification) {
    await request(`/notifications/${item.id}/read`, { method: "POST" }, token);
    setNotifications((items) => items.map((current) => current.id === item.id ? { ...current, readAt: new Date().toISOString() } : current));
    if (item.data?.requestId) setScreen("home");
  }
  async function create() {
    if (!service) return;
    setBusy(true);
    setError("");
    try {
      const created = await request<RoadRequest>(
        "/requests",
        {
          method: "POST",
          headers: { "Idempotency-Key": createKey.current },
          body: JSON.stringify({ serviceType: service, paymentMethod, pickup, details: details(), beneficiary: bookingForOther ? { ...beneficiary, name: tidyName(beneficiary.name) } : undefined }),
        },
        token,
      );
      // The request now exists. Leave the review screen before anything else can fail: if the list
      // refresh below errors on a weak connection, staying here invites a second tap.
      createKey.current = newRequestKey();
      setHistory((items) => [created, ...items.filter((item) => item.id !== created.id)]);
      setScreen("home");
      void request<RoadRequest[]>("/requests", {}, token).then(setHistory).catch(() => undefined);
    } catch (e) {
      // A timeout can hide a request that did reach RoadAid, and the server refuses a second unfinished
      // request. Either way, look for an open request and take the customer back to it.
      const latest = await request<RoadRequest[]>("/requests", {}, token).catch(() => undefined);
      if (latest) setHistory(latest);
      const open = latest?.find((item) => ACTIVE_STATUSES.includes(item.status));
      if (open) {
        createKey.current = newRequestKey();
        setScreen("home");
        if ((e as { code?: string }).code === "ACTIVE_REQUEST_EXISTS") showDialog("You already have a request in progress", `${open.code} is still open, so we've taken you back to it. Cancel it first if you need a different service.`);
        return;
      }
      const message = e instanceof Error ? e.message : "Unexpected error";
      setError(message);
      if (message.includes("session has expired")) onSessionExpired();
    } finally {
      setBusy(false);
    }
  }
  async function createSupportCase() {
    await act(async () => {
      await request("/support/cases", { method: "POST", body: JSON.stringify(support) }, token);
      setSupport({ subject: "", message: "" });
      setScreen("home");
      showDialog("Support request received", "RoadAid Operations can now review your message.");
    });
  }
  const fuelRate = rates.find((rate) => rate.serviceType === ServiceType.FUEL);
  const activeRequest = history.find((item) => ACTIVE_STATUSES.includes(item.status));
  useEffect(() => {
    if (activeRequest) {
      previousActiveId.current = activeRequest.id;
      return;
    }
    if (previousActiveId.current && screen === "home") {
      const terminal = history.find((item) => item.id === previousActiveId.current && ["COMPLETED", "CANCELLED"].includes(item.status));
      if (terminal) setScreen("history");
      previousActiveId.current = undefined;
    }
  }, [activeRequest, history, screen]);
  if (screen === "location") {
    // No destination yet: start the map at the pickup, where most tows begin.
    const destination = tow.lat ? { lat: Number(tow.lat), lng: Number(tow.lng), address: tow.address } : { lat: pickup.lat, lng: pickup.lng, address: "" };
    return <LocationPicker title={locationTarget === "PICKUP" ? "Confirm pickup" : "Confirm towing destination"} initial={locationTarget === "PICKUP" ? pickup : destination} token={token} apiRequest={request} onCancel={() => setScreen(locationReturn)} onConfirm={(point) => {
      if (locationTarget === "PICKUP") {
        setPickup((current) => ({ ...current, ...point }));
        setPickupState("resolved");
      }
      else setTow((current) => ({ ...current, address: point.address, lat: String(point.lat), lng: String(point.lng) }));
      setError("");
      setScreen(locationReturn);
    }} />;
  }
  if (screen === "home" && !historyLoaded) {
    // Wait for the request list so an unfinished request opens straight away instead of the service picker.
    return <View style={s.loadingScreen}><ActivityIndicator size="large" color={colors.amberDeep} /><Text style={mutedText.muted}>Checking your requests…</Text></View>;
  }
  if (screen === "home" && activeRequest) {
    const position = currentResponderPosition(activeRequest, positions[activeRequest.id]);
    const paymentDue = activeRequest.paymentStatus !== "PAID" &&
      activeRequest.paymentMode === "ONLINE_AFTER_ACCEPT" &&
      ["ASSIGNED", "EN_ROUTE", "ARRIVED"].includes(activeRequest.status);
    return (
      <CustomerActiveMap
        request={activeRequest}
        position={position}
        ageSeconds={positionAgeSeconds(position)}
        busy={busy}
        error={error}
        paymentDue={paymentDue}
        paymentChecking={requests.paymentChecking || requests.pendingPayment?.requestId === activeRequest.id}
        token={token}
        apiRequest={request}
        onPay={() => void requests.pay(activeRequest.id)}
        onCancel={() => void requests.cancel(activeRequest.id)}
        onSearchAgain={() => void requests.searchAgain(activeRequest.id)}
        onHistory={() => setScreen("history")}
        onSupport={() => setScreen("support")}
        onShare={activeRequest.shareToken ? () => void requests.shareRequest(activeRequest) : undefined}
      />
    );
  }
  if (screen === "home") {
    return (
      <HomeScreen
        rates={rates}
        pickup={pickup}
        pickupState={pickupState}
        error={error}
        onPickup={() => { setError(""); setLocationTarget("PICKUP"); setLocationReturn("home"); setScreen("location"); }}
        onLocate={() => void locate()}
        onService={(next) => {
          if (pickupState !== "resolved") return;
          setError(""); setService(next); setScreen("details");
        }}
        onHistory={() => void loadHistory()}
        onNotifications={() => void loadNotifications()}
        onSupport={() => { setError(""); setScreen("support"); }}
        onSignOut={onSignOut}
        onProviderMode={onProviderMode}
      />
    );
  }
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <SafeAreaView style={s.safe} edges={["top", "right", "bottom", "left"]}>
      <StatusBar barStyle="light-content" />
      <Header onPress={token ? () => setScreen(screen === "quote" ? "details" : "home") : undefined} />
      {/* iPhone: the ScrollView makes room for the keyboard itself; doing both leaves a large empty gap. */}
      <KeyboardAvoidingView style={s.keyboardArea} behavior={Platform.OS === "ios" ? undefined : "height"}>
      <ScrollView
        ref={(instance) => { contentScrollRef.current = instance; }}
        contentContainerStyle={s.page}
        keyboardShouldPersistTaps="handled"
        keyboardDismissMode="on-drag"
        automaticallyAdjustKeyboardInsets
      >
        {error ? (
          <Notice title="We could not continue" body={error} warning />
        ) : null}
        {screen === "details" && service && (
          <ServiceDetails
            service={service}
            fuelRate={fuelRate}
            fuel={fuel} onFuel={setFuel}
            tow={tow} onTow={setTow}
            lockType={lockType} onLockType={setLockType}
            notes={notes} onNotes={setNotes}
            pickup={pickup} onPickup={setPickup}
            bookingForOther={bookingForOther} onBookingForOther={setBookingForOther}
            beneficiary={beneficiary} onBeneficiary={setBeneficiary}
            busy={busy}
            onChooseDestination={() => { setError(""); setLocationTarget("DESTINATION"); setLocationReturn("details"); setScreen("location"); }}
            onChoosePickup={() => { setError(""); setLocationTarget("PICKUP"); setLocationReturn("details"); setScreen("location"); }}
            onQuote={() => void getQuote()}
            onChangeService={() => setScreen("home")}
          />
        )}
        {screen === "notifications" && (
          <Notifications
            notifications={notifications}
            onReadAll={() => void act(async () => { await request("/notifications/read-all", { method: "POST" }, token); setNotifications((items) => items.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() }))); })}
            onRead={(item) => void readNotification(item)}
          />
        )}
        {screen === "support" && (
          <Support support={support} onChange={setSupport} busy={busy} onSend={() => void createSupportCase()} onDeleteAccount={onDeleteAccount} />
        )}
        {screen === "quote" && quote && service && (
          <QuoteReview service={service} quote={quote} fuel={fuel} pickupAddress={pickup.address} destinationAddress={tow.address} bookingForOther={bookingForOther} beneficiary={beneficiary} onChangeDetails={() => setScreen("details")} />
        )}
        {screen === "history" && (
          <RequestHistory
            history={history}
            positions={positions}
            busy={busy}
            onNewRequest={() => setScreen("home")}
            onShare={(item) => void requests.shareRequest(item)}
            onPay={(id) => void requests.pay(id)}
            onCancel={(id) => void requests.cancel(id)}
            onRate={requests.rate}
            onReport={requests.dispute}
          />
        )}
      </ScrollView>
      {screen === "quote" && quote && service ? (
        <QuoteFooter
          totalKobo={quote.priceKobo}
          busy={busy}
          onConfirm={() => void create()}
          disabled={bookingForOther && !isBeneficiaryComplete(beneficiary)}
        />
      ) : null}
      </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.ink },
  keyboardArea: { flex: 1 },
  page: { flexGrow: 1, backgroundColor: colors.page, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 48 },
  loadingScreen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: colors.surface },
});
