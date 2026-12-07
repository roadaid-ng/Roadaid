import React, { useEffect, useRef, useState } from "react";
import {
  ActivityIndicator,
  Animated,
  Easing,
  AppState,
  BackHandler,
  Image,
  KeyboardAvoidingView,
  Linking,
  Platform,
  Pressable,
  Share,
  ScrollView,
  StatusBar,
  StyleSheet,
  Text,
  TextInput,
  useWindowDimensions,
  View,
} from "react-native";
import { showDialog } from "./Dialog";
import { PickupPin } from "./PickupPin";
import { initialWindowMetrics, SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import * as Location from "expo-location";
import { ABUJA_SERVICE_AREA_ERROR, FuelType, isWithinAbujaServiceArea, LockType, ServiceType } from "@roadaid/shared";
import { io } from "socket.io-client";
import MapView, { Marker, Polyline } from "react-native-maps";
import { Bell, ChevronLeft, Crosshair, History, LogOut, MapPin, Phone, Share2, Star, Truck } from "lucide-react-native";
import LocationPicker from "./LocationPicker";
import ServiceIcon from "./ServiceIcon";
import { fitRoute } from "./mapFit";
import ResponderMarker, { distanceMeters } from "./ResponderMarker";
// Within this distance the responder marker covers the pickup, so the pickup pin is hidden: Android draws
// markers in no fixed order and the pin would otherwise sit on top of the vehicle.
const PICKUP_REACHED_M = 30;
import { resolveAddress } from "./address";

declare const process: { env: { EXPO_PUBLIC_API_URL?: string } };
// Android draws behind a transparent navigation bar whose height differs by device (3-button vs
// gesture). Pad sheets by the real inset so their last actions are never hidden behind it.
const BOTTOM_INSET = Math.max(initialWindowMetrics?.insets.bottom ?? 0, Platform.OS === "ios" ? 34 : 16);
const rawApi = (
  process.env.EXPO_PUBLIC_API_URL ?? "http://10.0.2.2:3000"
).replace(/\/+$/, "");
const API = rawApi.endsWith("/v1") ? rawApi : `${rawApi}/v1`;
type Screen = "home" | "details" | "location" | "quote" | "history" | "notifications" | "support";
type InboxNotification = { id: string; title: string; body: string; readAt?: string | null; createdAt: string; data?: { requestId?: string; type?: string } | null };
type Quote = {
  priceKobo: number;
  breakdown: { baseKobo: number; variableKobo: number; perLitreKobo?: number };
};
type Rate = { serviceType: string; baseKobo: number; perLitreKobo: number; perKmKobo: number; towingFreeKm: number };
type RoadRequest = {
  id: string;
  code: string;
  serviceType: string;
  status: string;
  providerId?: string | null;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  priceKobo: number;
  paymentStatus: string;
  paymentMode: string;
  completedAt?: string | null;
  etaSeconds?: number | null;
  ratingCustomerToProvider?: number | null;
  disputeFlag?: boolean;
  provider?: { fullName?: string; phone: string; avatarUrl?: string | null; providerProfile?: { ratingAvg?: number | string; ratingCount: number; completedJobs: number; vehicleMake?: string | null; vehicleModel?: string | null; vehiclePlate?: string | null; onboardingStatus: string } } | null;
  pickupPin?: string | null;
  shareToken?: string | null;
  beneficiaryName?: string | null;
  beneficiaryPhone?: string | null;
  scheduledFor?: string | null;
  payments?: Array<{
    reference: string;
    gateway: string;
    status: string;
    paidAt?: string | null;
  }>;
  events?: Array<{ type: string; createdAt: string; payload?: Record<string, unknown> }>;
};
type ProviderPosition = {
  requestId: string;
  providerId?: string;
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  receivedAt: string;
};

const ASSIGNED_STATUSES = ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"];
/**
 * Only treat a position as the responder's live location while a responder is assigned and the
 * point came from that responder. After a provider returns a job, their last point must not be
 * presented as the new responder's live location.
 */
/** Statuses of a request the customer is still waiting on. The server allows only one at a time. */
const ACTIVE_STATUSES = ["REQUESTED", "SEARCHING", "ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS", "ESCALATED"];
const newRequestKey = () => `request-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

function currentResponderPosition(request: RoadRequest, position?: ProviderPosition) {
  if (!position || !ASSIGNED_STATUSES.includes(request.status) || !request.providerId) return undefined;
  if (position.providerId && position.providerId !== request.providerId) return undefined;
  return position;
}

const SERVICE_LABELS: Record<string, string> = { FUEL: "Fuel delivery", TOWING: "Towing", LOCKOUT: "Lockout assistance" };
const STATUS_LABELS: Record<string, string> = {
  REQUESTED: "Scheduled", SEARCHING: "Finding a responder", ESCALATED: "With Operations", ASSIGNED: "Responder assigned",
  EN_ROUTE: "Responder on the way", ARRIVED: "Responder arrived", IN_PROGRESS: "Service in progress", COMPLETED: "Completed", CANCELLED: "Cancelled",
};
const PAYMENT_LABELS: Record<string, string> = { NONE: "Not paid yet", PENDING: "Payment pending", PAID: "Paid", FAILED: "Payment failed", REFUNDED: "Refunded" };
/** IN_1_HOUR → "In 1 hour", SOMEONE_ELSE → "Someone else". */
const choiceLabel = (value: string) => { const words = value.replaceAll("_", " ").toLowerCase(); return words.charAt(0).toUpperCase() + words.slice(1); };
const serviceLabel = (value: string) => SERVICE_LABELS[value] ?? value;
const statusLabel = (value: string) => STATUS_LABELS[value] ?? value.replaceAll("_", " ");

function confirmSignOut(onSignOut: () => void) {
  showDialog("Sign out of RoadAid?", "You’ll need a new secure code to sign in again.", [
    { text: "Cancel", style: "cancel" },
    { text: "Sign out", style: "destructive", onPress: onSignOut },
  ]);
}

export default function CustomerExperience({
  accessToken,
  apiRequest,
  connectRealtime,
  onProviderMode,
  onSignOut,
  onSessionExpired,
  notice,
}: {
  accessToken: string;
  connectRealtime?: (token: string) => ReturnType<typeof io>;
  apiRequest: <T>(
    path: string,
    options?: RequestInit,
    token?: string,
  ) => Promise<T>;
  onProviderMode?: () => void;
  onSignOut: () => void;
  onSessionExpired: () => void;
  notice?: string;
}) {
  const request = apiRequest;
  const [screen, setScreen] = useState<Screen>("home");
  const token = accessToken;
  const [service, setService] = useState<ServiceType>();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState(notice ?? "");
  const [quote, setQuote] = useState<Quote>();
  const [history, setHistory] = useState<RoadRequest[]>([]);
  const [historyLoaded, setHistoryLoaded] = useState(false);
  const [rates, setRates] = useState<Rate[]>([]);
  const [notifications, setNotifications] = useState<InboxNotification[]>([]);
  const [pickup, setPickup] = useState({
    lat: 9.0765,
    lng: 7.3986,
    address: "",
    note: "",
  });
  const [pickupState, setPickupState] = useState<"locating" | "resolved" | "error">("locating");
  const [fuel, setFuel] = useState({ fuelType: FuelType.PETROL, litres: "5" });
  const [tow, setTow] = useState({
    address: "",
    vehicleCondition: "",
    lat: "9.0765",
    lng: "7.3986",
  });
  const [lockType, setLockType] = useState<LockType>(LockType.KEYS_INSIDE);
  const [notes, setNotes] = useState("");
  const [paymentMethod] = useState<"CASH">("CASH");
  const [bookingForOther, setBookingForOther] = useState(false);
  const [beneficiary, setBeneficiary] = useState({ name: "", phone: "+234" });
  const [support, setSupport] = useState({ subject: "", message: "" });
  const [locationTarget, setLocationTarget] = useState<"PICKUP" | "DESTINATION">("PICKUP");
  const [locationReturn, setLocationReturn] = useState<"home" | "details">("details");
  const [pendingPayment, setPendingPayment] = useState<{ requestId: string; reference: string }>();
  const [paymentChecking, setPaymentChecking] = useState(false);
  const [positions, setPositions] = useState<Record<string, ProviderPosition>>(
    {},
  );
  const [, setClock] = useState(0);
  const contentScrollRef = useRef<{ scrollTo: (options: { y?: number; animated?: boolean }) => void } | null>(null);
  const initialLocationRequested = useRef(false);
  const previousActiveId = useRef<string | undefined>(undefined);
  const requestSocket = useRef<ReturnType<typeof io> | null>(null);
  const createKey = useRef(newRequestKey());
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
    if (!token) return;
    const refresh = () =>
      request<RoadRequest[]>("/requests", {}, token)
        .then(setHistory)
        .catch(() => undefined)
        .finally(() => setHistoryLoaded(true));
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [token]);
  useEffect(() => {
    if (!token) return;
    const socket = connectRealtime
      ? connectRealtime(token)
      : io(API.replace(/\/v1$/, ""), { auth: { token }, transports: ["websocket", "polling"] });
    requestSocket.current = socket;
    const refresh = () =>
      request<RoadRequest[]>("/requests", {}, token)
        .then((items) => {
          setHistory(items);
          items.forEach((item) =>
            socket.emit("join:request", { requestId: item.id }),
          );
        })
        .catch(() => undefined);
    socket.on("connect", refresh);
    socket.on("request.updated", refresh);
    socket.on("notification.new", refresh);
    socket.on("provider.location", (position: ProviderPosition) =>
      setPositions((current) => ({
        ...current,
        [position.requestId]: position,
      })),
    );
    socket.on(
      "request.eta",
      ({ requestId, etaSeconds }: { requestId: string; etaSeconds: number }) =>
        setHistory((items) =>
          items.map((item) =>
            item.id === requestId ? { ...item, etaSeconds } : item,
          ),
        ),
    );
    return () => {
      requestSocket.current = null;
      socket.disconnect();
    };
  }, [token]);
  useEffect(() => {
    const socket = requestSocket.current;
    if (!socket?.connected) return;
    history.forEach((item) => socket.emit("join:request", { requestId: item.id }));
  }, [history]);
  useEffect(() => {
    const timer = setInterval(() => setClock((value) => value + 1), 15000);
    return () => clearInterval(timer);
  }, []);
  useEffect(() => {
    contentScrollRef.current?.scrollTo({ y: 0, animated: false });
  }, [screen]);
  useEffect(() => {
    if (!pendingPayment) return;
    let active = true;
    const verify = async () => {
      if (AppState.currentState !== "active") return;
      setPaymentChecking(true);
      try {
        const payment = await request<{ status: string }>(`/payments/${encodeURIComponent(pendingPayment.reference)}/status`, {}, token);
        if (payment.status === "PAID" && active) {
          setHistory(await request<RoadRequest[]>("/requests", {}, token));
          setPendingPayment(undefined);
        } else if (["FAILED", "REFUNDED"].includes(payment.status) && active) {
          setPendingPayment(undefined);
          setError(payment.status === "FAILED" ? "Payment was not completed. You can try again safely." : "This payment was refunded.");
        }
      } catch { /* polling and realtime will retry without starting another charge */ }
      finally { if (active) setPaymentChecking(false); }
    };
    void verify();
    const timer = setInterval(() => void verify(), 2500);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void verify(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [pendingPayment, token]);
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
          body: JSON.stringify({ serviceType: service, paymentMethod, pickup, details: details(), beneficiary: bookingForOther ? beneficiary : undefined }),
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
  async function shareRequest(item: RoadRequest) {
    const statusUrl = item.shareToken ? `${API}/public/requests/${item.shareToken}` : undefined;
    await Share.share({
      title: `RoadAid ${item.code}`,
      message: [`Track my RoadAid request ${item.code}.`, `Status: ${item.status.replaceAll("_", " ")}.`, item.pickupAddress, statusUrl].filter(Boolean).join("\n"),
      url: statusUrl,
    });
  }
  async function createSupportCase() {
    await act(async () => {
      await request("/support/cases", { method: "POST", body: JSON.stringify(support) }, token);
      setSupport({ subject: "", message: "" });
      setScreen("home");
      showDialog("Support request received", "RoadAid Operations can now review your message.");
    });
  }
  async function cancel(id: string) {
    showDialog("Cancel this request?", "RoadAid will stop matching or release the assigned responder.", [
      { text: "Keep request", style: "cancel" },
      { text: "Cancel request", style: "destructive", onPress: () => void act(async () => {
      await request(
        `/requests/${id}/cancel`,
        {
          method: "POST",
          body: JSON.stringify({
            reason: "Customer no longer needs assistance",
          }),
        },
        token,
      );
      setHistory(await request<RoadRequest[]>("/requests", {}, token));
      }) },
    ]);
  }
  async function pay(id: string) {
    await act(async () => {
      const initialized = await request<{ authorizationUrl: string; reference: string }>(
        "/payments/initialize",
        { method: "POST", body: JSON.stringify({ requestId: id }) },
        token,
      );
      setPendingPayment({ requestId: id, reference: initialized.reference });
      await Linking.openURL(initialized.authorizationUrl);
    });
  }
  async function rate(id: string, rating: number, review: string) {
    await act(async () => {
      await request(`/requests/${id}/rating`, { method: "POST", body: JSON.stringify({ rating, review }) }, token);
      setHistory(await request<RoadRequest[]>("/requests", {}, token));
    });
  }
  async function dispute(id: string, reason: string) {
    if (!reason.trim()) return setError("Describe the problem before submitting it.");
    await act(async () => {
      await request(`/requests/${id}/dispute`, { method: "POST", body: JSON.stringify({ reason }) }, token);
      setHistory(await request<RoadRequest[]>("/requests", {}, token));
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
    const destination = { lat: Number(tow.lat), lng: Number(tow.lng), address: tow.address };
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
    return <View style={s.loadingScreen}><ActivityIndicator size="large" color="#D38A1C" /><Text style={s.muted}>Checking your requests…</Text></View>;
  }
  if (screen === "home" && activeRequest) {
    const position = currentResponderPosition(activeRequest, positions[activeRequest.id]);
    const ageSeconds = position
      ? Math.max(0, Math.floor((Date.now() - Date.parse(position.receivedAt)) / 1000))
      : null;
    const paymentDue = activeRequest.paymentStatus !== "PAID" &&
      activeRequest.paymentMode === "ONLINE_AFTER_ACCEPT" &&
      ["ASSIGNED", "EN_ROUTE", "ARRIVED"].includes(activeRequest.status);
    return (
      <CustomerActiveMap
        request={activeRequest}
        position={position}
        ageSeconds={ageSeconds}
        busy={busy}
        error={error}
        paymentDue={paymentDue}
        paymentChecking={paymentChecking || pendingPayment?.requestId === activeRequest.id}
        token={token}
        apiRequest={request}
        onPay={() => void pay(activeRequest.id)}
        onCancel={() => void cancel(activeRequest.id)}
        onHistory={() => setScreen("history")}
        onSupport={() => setScreen("support")}
        onShare={activeRequest.shareToken ? () => void shareRequest(activeRequest) : undefined}
      />
    );
  }
  if (screen === "home") {
    return (
      <CustomerHomeMap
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
      <Header onPress={token ? () => setScreen("home") : undefined} />
      <KeyboardAvoidingView style={s.keyboardArea} behavior={Platform.OS === "ios" ? "padding" : "height"}>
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
          <Section
            title={
              service === ServiceType.FUEL
                ? "Fuel delivery details"
                : service === ServiceType.TOWING
                  ? "Towing details"
                  : "Lockout details"
            }
            intro="Tell Operations exactly what the responder should prepare for."
            icon={<ServiceIcon service={service} size={30} />}
          >
            {service === ServiceType.FUEL && (
              <>
                <Choices
                  values={Object.values(FuelType)}
                  value={fuel.fuelType}
                  onChange={(v) =>
                    setFuel({ ...fuel, fuelType: v as FuelType })
                  }
                />
                <Field
                  label="Litres"
                  value={fuel.litres}
                  onChangeText={(litres) => setFuel({ ...fuel, litres })}
                  keyboardType="number-pad"
                />
                {fuelRate ? (
                  <View style={s.rateCard}>
                    <Text style={s.rateValue}>{money(fuelRate.perLitreKobo)} per litre</Text>
                    <Text style={s.muted}>
                      {Number(fuel.litres) > 0 ? `${fuel.litres} L = ${money(fuelRate.perLitreKobo * Number(fuel.litres))} fuel + ${money(fuelRate.baseKobo)} delivery. ` : `Plus ${money(fuelRate.baseKobo)} delivery. `}
                      The exact total is confirmed on the next screen.
                    </Text>
                  </View>
                ) : null}
              </>
            )}
            {service === ServiceType.TOWING && (
              <>
                <Field
                  label="Destination address"
                  value={tow.address}
                  onChangeText={(address) => setTow({ ...tow, address })}
                  placeholder="Search or choose on map"
                />
                <SecondaryButton label="Choose destination on map" onPress={() => { setLocationTarget("DESTINATION"); setScreen("location"); }} />
                <Field
                  label="Vehicle condition"
                  value={tow.vehicleCondition}
                  onChangeText={(vehicleCondition) =>
                    setTow({ ...tow, vehicleCondition })
                  }
                />
              </>
            )}
            {service === ServiceType.LOCKOUT && (
              <>
                <Notice title="Basic vehicle entry" body="Your exact price covers non-destructive vehicle entry. Replacement keys, electronic programming, damaged locks and parts are not included." />
                <Choices
                  values={Object.values(LockType)}
                  value={lockType}
                  onChange={(v) => setLockType(v as LockType)}
                />
                <Field
                  label="Notes (optional)"
                  value={notes}
                  onChangeText={setNotes}
                />
              </>
            )}
            <View style={s.rule} />
            <Text style={s.label}>Pickup point</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Choose pickup on map" onPress={() => { setError(""); setLocationTarget("PICKUP"); setLocationReturn("details"); setScreen("location"); }} style={s.locationChoice}>
              <View style={s.locationChoiceIcon}><MapPin color="#83520F" size={21} /></View>
              <View style={s.locationChoiceCopy}><Text style={s.locationChoiceLabel}>{pickup.address || "Choose an exact roadside pickup"}</Text><Text style={s.locationChoiceHint}>Review the map pin before requesting</Text></View>
              <ChevronLeft color="#59636F" size={20} style={{ transform: [{ rotate: "180deg" }] }} />
            </Pressable>
            <Field
              label="Pickup note (optional)"
              value={pickup.note}
              onChangeText={(note) => setPickup({ ...pickup, note })}
            />
            <Text style={s.label}>Who needs help?</Text>
            <Choices values={["MYSELF", "SOMEONE_ELSE"]} value={bookingForOther ? "SOMEONE_ELSE" : "MYSELF"} onChange={(value) => setBookingForOther(value === "SOMEONE_ELSE")} />
            {bookingForOther ? <>
              <Field label="Person’s name" value={beneficiary.name} onChangeText={(name) => setBeneficiary({ ...beneficiary, name })} maxLength={120} />
              <Field label="Person’s Nigerian phone" value={beneficiary.phone} onChangeText={(phone) => setBeneficiary({ ...beneficiary, phone })} keyboardType="phone-pad" maxLength={14} />
              <Text style={s.muted}>The responder will see this contact for the roadside handoff. Your account remains responsible for payment and the request.</Text>
            </> : null}
            <Button
              label="Calculate exact price"
              busy={busy}
              onPress={() => void getQuote()}
            />
            <Link
              label="Choose another service"
              onPress={() => setScreen("home")}
            />
          </Section>
        )}
        {screen === "notifications" && (
          <Section title="Notifications" intro="Important request, payment, safety, and account updates stay here even after the push alert closes.">
            <Link label="Mark all as read" onPress={() => void act(async () => { await request("/notifications/read-all", { method: "POST" }, token); setNotifications((items) => items.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() }))); })} />
            {notifications.length ? notifications.map((item) => (
              <Pressable key={item.id} accessibilityRole="button" onPress={() => void readNotification(item)} style={[s.notice, !item.readAt && { borderColor: "#D38A1C" }]}>
                <Text style={s.noticeTitle}>{item.title}{item.readAt ? "" : " · New"}</Text>
                <Text style={s.noticeBody}>{item.body}</Text>
                <Text style={s.muted}>{new Date(item.createdAt).toLocaleString("en-NG")}</Text>
              </Pressable>
            )) : <Notice title="You’re all caught up" body="New request and payment updates will appear here." />}
          </Section>
        )}
        {screen === "support" && (
          <Section title="Contact RoadAid support" intro="Send Operations the details needed to investigate. For immediate danger, contact local emergency services first.">
            <Field label="Subject" value={support.subject} onChangeText={(subject) => setSupport({ ...support, subject })} maxLength={160} />
            <Field label="What happened?" value={support.message} onChangeText={(message) => setSupport({ ...support, message })} multiline maxLength={3000} />
            <Button label="Send to Operations" busy={busy} disabled={!support.subject.trim() || support.message.trim().length < 10} onPress={() => void createSupportCase()} />
          </Section>
        )}
        {screen === "quote" && quote && service && (
          <Section
            title="Review before requesting"
            intro="This price is calculated by RoadAid and will be locked when you confirm."
            icon={<ServiceIcon service={service} size={30} />}
          >
            <Summary label="Service" value={service === ServiceType.FUEL ? `${serviceLabel(service)} · ${fuel.litres} L ${fuel.fuelType.toLowerCase()}` : serviceLabel(service)} />
            <Summary label="Pickup" value={pickup.address} />
            {bookingForOther ? <Summary label="Helping" value={`${beneficiary.name} · ${beneficiary.phone}`} /> : null}
            <Summary label="Payment" value="Pay the responder directly" />
            <Summary label={service === ServiceType.FUEL ? "Delivery fee" : service === ServiceType.TOWING ? "Tow call-out (first 5 km)" : "Basic vehicle entry"} value={money(quote.breakdown.baseKobo)} />
            <Summary
              label={service === ServiceType.FUEL ? `Fuel (${fuel.litres} L × ${money(quote.breakdown.perLitreKobo ?? Math.round(quote.breakdown.variableKobo / Math.max(1, Number(fuel.litres))))})` : service === ServiceType.TOWING ? "Additional distance" : "Additional charge"}
              value={money(quote.breakdown.variableKobo)}
            />
            <Notice title="Pay on arrival" body="Pay this exact total to your verified responder once they arrive. RoadAid does not charge you online." />
            <Link label="Change details" onPress={() => setScreen("details")} />
          </Section>
        )}
        {screen === "history" && (
          <Section
            title="Your requests"
            intro="Your current and past roadside requests."
          >
            <Button label="Request roadside help" onPress={() => setScreen("home")} />
            {history.length === 0 ? (
              <Notice
                title="No requests yet"
                body="Your first roadside request will appear here."
              />
            ) : (
              history.map((item) => {
                const position = currentResponderPosition(item, positions[item.id]);
                const age = position
                  ? Math.max(
                      0,
                      Math.floor(
                        (Date.now() - Date.parse(position.receivedAt)) / 1000,
                      ),
                    )
                  : null;
                const paid = item.payments?.find(
                  (payment) => payment.status === "PAID",
                );
                return (
                  <View key={item.id} style={s.history}>
                    <View style={s.between}>
                      <View style={s.historyIdentity}><View style={s.historyIcon}><ServiceIcon service={item.serviceType as ServiceType} size={22} /></View><View><Text style={s.historyCode}>{item.code}</Text><Text style={s.historyService}>{serviceLabel(item.serviceType)} · {money(item.priceKobo)}</Text></View></View>
                      <Text style={[s.status, item.status === "COMPLETED" ? s.statusDone : item.status === "CANCELLED" ? s.statusClosed : null]}>{statusLabel(item.status)}</Text>
                    </View>
                    <Text style={s.muted}>{item.pickupAddress}</Text>
                    <Text style={s.muted}>Payment: {item.status === "CANCELLED" && item.paymentStatus === "NONE" ? "No charge" : PAYMENT_LABELS[item.paymentStatus] ?? item.paymentStatus}</Text>
                    {item.scheduledFor ? <Text style={s.muted}>Scheduled: {new Date(item.scheduledFor).toLocaleString("en-NG")}</Text> : null}
                    {item.beneficiaryName ? <Text style={s.muted}>Roadside contact: {item.beneficiaryName} · {item.beneficiaryPhone}</Text> : null}
                    {item.shareToken && !["COMPLETED", "CANCELLED"].includes(item.status) ? <SecondaryButton label="Share live request status" onPress={() => void shareRequest(item)} /> : null}
                    {item.provider && ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"].includes(item.status) && (
                      <ActiveTracking
                        request={item}
                        position={position}
                        ageSeconds={age}
                      />
                    )}
                    {item.status === "COMPLETED" && (
                      <View style={s.receipt}>
                        <Text style={s.receiptTitle}>RoadAid receipt</Text>
                        <Summary label="Service" value={serviceLabel(item.serviceType)} />
                        <Summary
                          label="Total paid"
                          value={money(item.priceKobo)}
                        />
                        <Summary
                          label="Payment"
                          value={
                            paid
                              ? item.paymentMode === "CASH" || paid.gateway === "MANUAL" ? "Cash to responder" : `${paid.gateway} · ${paid.reference}`
                              : PAYMENT_LABELS[item.paymentStatus] ?? item.paymentStatus
                          }
                        />
                        <Summary
                          label="Completed"
                          value={
                            item.completedAt
                              ? new Date(item.completedAt).toLocaleString(
                                  "en-NG",
                                  { timeZone: "Africa/Lagos" },
                                )
                              : "Completion recorded"
                          }
                        />
                      </View>
                    )}
                    {item.paymentStatus !== "PAID" &&
                      ((item.paymentMode === "ONLINE_AFTER_ACCEPT" &&
                        ["ASSIGNED", "EN_ROUTE", "ARRIVED"].includes(
                          item.status,
                        )) ||
                        (item.paymentMode === "ONLINE_ON_COMPLETION" &&
                          item.status === "COMPLETED")) && (
                        <Button
                          label={`Pay ${money(item.priceKobo)}`}
                          onPress={() => void pay(item.id)}
                          busy={busy}
                        />
                      )}
                    {[
                      "REQUESTED",
                      "SEARCHING",
                      "ESCALATED",
                      "ASSIGNED",
                      "EN_ROUTE",
                    ].includes(item.status) && (
                      <Link
                        label="Cancel this request"
                        onPress={() => void cancel(item.id)}
                      />
                    )}
                    {item.status === "COMPLETED" && !item.ratingCustomerToProvider ? (
                      <RatingForm busy={busy} canReport={!item.disputeFlag} onRate={(value, review) => rate(item.id, value, review)} onReport={(reason) => dispute(item.id, reason)} />
                    ) : null}
                  </View>
                );
              })
            )}
          </Section>
        )}
      </ScrollView>
      {screen === "quote" && quote && service ? (
        <View style={s.quoteFooter}>
          <View style={s.quoteFooterTotal}>
            <Text style={s.totalLabel}>Total</Text>
            <Text style={s.totalValue}>{money(quote.priceKobo)}</Text>
          </View>
          <Button
            label="Request assistance"
            busy={busy}
            onPress={() => void create()}
            disabled={bookingForOther && (beneficiary.name.trim().length < 2 || !/^\+234\d{10}$/.test(beneficiary.phone))}
          />
        </View>
      ) : null}
      </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function CustomerHomeMap({ pickup, pickupState, error, onPickup, onLocate, onService, onHistory, onNotifications, onSupport, onSignOut, onProviderMode }: {
  pickup: { lat: number; lng: number; address: string };
  pickupState: "locating" | "resolved" | "error";
  error: string;
  onPickup: () => void;
  onLocate: () => void;
  onService: (service: ServiceType) => void;
  onHistory: () => void;
  onNotifications: () => void;
  onSupport: () => void;
  onSignOut: () => void;
  onProviderMode?: () => void;
}) {
  const mapRef = useRef<MapView>(null);
  const { height: windowHeight } = useWindowDimensions();
  const homeSheetMax = Math.min(390, Math.round(windowHeight * 0.47)) + BOTTOM_INSET;
  const [homeSheetHeight, setHomeSheetHeight] = useState(homeSheetMax);
  useEffect(() => {
    mapRef.current?.animateToRegion({ latitude: pickup.lat, longitude: pickup.lng, latitudeDelta: 0.025, longitudeDelta: 0.025 }, 450);
  }, [pickup.lat, pickup.lng]);
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <View style={s.mapShell}>
        <StatusBar barStyle="dark-content" />
        <MapView userInterfaceStyle="light"
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          initialRegion={{ latitude: pickup.lat, longitude: pickup.lng, latitudeDelta: 0.045, longitudeDelta: 0.045 }}
          loadingEnabled
          loadingBackgroundColor="#E9ECE8"
          loadingIndicatorColor="#D38A1C"
          showsUserLocation
          showsMyLocationButton={false}
          toolbarEnabled={false}
        >
          {pickupState === "resolved" ? <Marker coordinate={{ latitude: pickup.lat, longitude: pickup.lng }} title="Your pickup" anchor={{ x: 0.5, y: 0.5 }}><PickupPin /></Marker> : null}
        </MapView>
        <SafeAreaView style={s.mapChrome} edges={["top", "right", "left"]} pointerEvents="box-none">
          <View style={s.floatingBar}>
            <View style={s.compactBrand}>
              <Image source={require("./assets/roadaid-mark.png")} style={s.compactLogo} resizeMode="contain" />
              <View><Text style={s.compactBrandName}>RoadAid</Text><Text style={s.compactTagline}>BUILT FOR CERTAINTY</Text></View>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Open notifications" onPress={onNotifications} style={s.roundAction}><Bell color="#191D23" size={22} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => confirmSignOut(onSignOut)} style={s.roundAction}><LogOut color="#191D23" size={22} /></Pressable>
            </View>
          </View>
        </SafeAreaView>
        <Pressable accessibilityRole="button" accessibilityLabel="Use my current location" onPress={onLocate} disabled={pickupState === "locating"} style={[s.locateFab, { bottom: homeSheetHeight + 16 }]}>
          {pickupState === "locating" ? <ActivityIndicator color="#191D23" /> : <Crosshair color="#191D23" size={23} />}
        </Pressable>
        <View style={[s.bottomSafe, s.mapBottomInset]} pointerEvents="box-none">
          <View style={[s.rideSheet, s.homeSheet, { maxHeight: homeSheetMax }]} onLayout={(event) => setHomeSheetHeight(Math.round(event.nativeEvent.layout.height))}>
            <View style={s.sheetHandle} />
            <ScrollView style={s.homeSheetScroll} contentContainerStyle={s.sheetScrollContent} showsVerticalScrollIndicator={false}>
            <Text style={s.sheetTitle}>What service do you need?</Text>
            <Text style={s.sheetIntro}>Choose a roadside service for your current pickup.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Review pickup location" onPress={onPickup} style={s.homePickup}>
              <View style={s.homePickupIcon}><MapPin color="#191D23" size={20} /></View>
              <View style={s.homePickupCopy}><Text style={s.homePickupLabel}>{pickupState === "locating" ? "FINDING YOUR PICKUP" : pickupState === "resolved" ? "PICKUP" : "PICKUP NEEDED"}</Text><Text style={s.homePickupValue} numberOfLines={1}>{pickupState === "locating" ? "Getting your precise location…" : pickup.address || "Choose the pickup on the map"}</Text></View>
              <Text style={s.changePickup}>Change</Text>
            </Pressable>
            {error ? <Notice title="We couldn’t find your pickup" body={error} warning /> : null}
            <View style={s.serviceGrid}>
              <QuickService disabled={pickupState !== "resolved"} service={ServiceType.FUEL} label="Fuel" icon={<ServiceIcon service={ServiceType.FUEL} size={27} />} onPress={onService} />
              <QuickService disabled={pickupState !== "resolved"} service={ServiceType.TOWING} label="Towing" icon={<ServiceIcon service={ServiceType.TOWING} size={27} />} onPress={onService} />
              <QuickService disabled={pickupState !== "resolved"} service={ServiceType.LOCKOUT} label="Lockout" icon={<ServiceIcon service={ServiceType.LOCKOUT} size={27} />} onPress={onService} />
            </View>
            <View style={s.sheetActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Open request activity" onPress={onHistory} style={s.secondaryAction}><History color="#191D23" size={20} /><Text style={s.secondaryActionText}>Activity</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Contact support" onPress={onSupport} style={s.secondaryAction}><Phone color="#191D23" size={20} /><Text style={s.secondaryActionText}>Help</Text></Pressable>
              {onProviderMode ? <Pressable accessibilityRole="button" accessibilityLabel="Switch to Provider mode" onPress={onProviderMode} style={s.secondaryAction}><Truck color="#191D23" size={20} /><Text style={s.secondaryActionText}>Provider mode</Text></Pressable> : null}
            </View>
            </ScrollView>
          </View>
        </View>
      </View>
    </SafeAreaProvider>
  );
}

function QuickService({ service, label, icon, disabled, onPress }: { service: ServiceType; label: string; icon: React.ReactNode; disabled?: boolean; onPress: (service: ServiceType) => void }) {
  return <Pressable accessibilityRole="button" accessibilityLabel={`${label} assistance`} accessibilityHint={disabled ? "Available after your pickup is found" : `Start a ${label.toLowerCase()} request`} disabled={disabled} onPress={() => onPress(service)} style={[s.quickService, disabled && s.quickServiceDisabled]}><View style={s.quickServiceIcon}>{icon}</View><Text style={s.quickServiceLabel}>{label}</Text></Pressable>;
}

function CustomerActiveMap({ request, position, ageSeconds, busy, error, paymentDue, paymentChecking, token, apiRequest, onPay, onCancel, onHistory, onSupport, onShare }: {
  request: RoadRequest; position?: ProviderPosition; ageSeconds: number | null; busy: boolean; error: string; paymentDue: boolean; paymentChecking: boolean;
  token: string; apiRequest: <T>(path: string, options?: RequestInit, token?: string) => Promise<T>;
  onPay: () => void; onCancel: () => void; onHistory: () => void; onSupport: () => void; onShare?: () => void;
}) {
  const mapRef = useRef<MapView>(null);
  const { height: windowHeight } = useWindowDimensions();
  const sheetHeight = useRef(Math.round(windowHeight * 0.5));
  const hasFittedRoute = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const [route, setRoute] = useState<Array<{ latitude: number; longitude: number }>>([]);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const presentation = servicePresentation(request.serviceType);
  const pickup = { latitude: request.pickupLat || 9.0765, longitude: request.pickupLng || 7.3986 };
  const provider = position ? { latitude: position.lat, longitude: position.lng } : undefined;
  const center = provider ?? pickup;
  const routeOriginKey = provider ? `${provider.latitude.toFixed(3)}:${provider.longitude.toFixed(3)}` : "waiting";
  const stale = ageSeconds !== null && ageSeconds > 30;
  const disconnected = ageSeconds !== null && ageSeconds > 120;
  const waitingForSchedule = request.status === "REQUESTED" && request.scheduledFor && Date.parse(request.scheduledFor) > Date.now();
  const responderAssigned = ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"].includes(request.status);
  const headline = waitingForSchedule ? "Your assistance is scheduled" : request.status === "ARRIVED" ? "Your responder has arrived" : request.status === "IN_PROGRESS" ? "Service in progress" : ["ASSIGNED", "EN_ROUTE"].includes(request.status) ? "Your responder is on the way" : request.status === "ESCALATED" ? "No responder is free right now" : "Finding the best responder";
  const responderWasTried = (request.events ?? []).some((event) => event.type === "OFFER_SENT");
  const latestDispatchEvent = [...(request.events ?? [])].reverse().find((event) => ["OFFER_SENT", "OFFER_DECLINED", "OFFER_EXPIRED", "ESCALATED", "CANCELLED"].includes(event.type));
  const dispatchMessage = waitingForSchedule ? `Matching begins ${new Date(request.scheduledFor!).toLocaleString("en-NG")}` : request.status === "SEARCHING"
    ? latestDispatchEvent?.type === "OFFER_SENT" ? "A nearby responder is reviewing your request"
      : latestDispatchEvent?.type === "OFFER_DECLINED" || latestDispatchEvent?.type === "OFFER_EXPIRED" ? "That responder was unavailable; trying the next nearby responder"
      : latestDispatchEvent?.type === "CANCELLED" ? "Your previous responder could not continue; finding another nearby responder"
      : "Checking nearby approved responders"
    : request.status === "ESCALATED"
      ? responderWasTried
        ? "Nearby responders could not take this job. RoadAid Operations has been alerted and will assign a responder or call you."
        : "No approved responder is online near you yet. RoadAid Operations has been alerted and will assign a responder or call you."
      : undefined;
  useEffect(() => {
    hasFittedRoute.current = false;
  }, [request.id]);
  // Fit only after the map is ready: Google Maps ignores camera moves made before that.
  useEffect(() => {
    if (!mapReady || hasFittedRoute.current || !provider || !pickup || route.length < 2) return;
    hasFittedRoute.current = true;
    fitRoute(mapRef.current, provider ? [...route, provider] : route, sheetHeight.current, windowHeight);
  }, [mapReady, route]);
  useEffect(() => {
    if (!provider) { setRoute([]); return; }
    let active = true;
    void apiRequest<{ points: Array<{ lat: number; lng: number }> }>("/maps/route", { method: "POST", body: JSON.stringify({ origin: { lat: provider.latitude, lng: provider.longitude }, destination: { lat: pickup.latitude, lng: pickup.longitude } }) }, token)
      .then((value) => {
        if (!active) return;
        const points = value.points.map((item) => ({ latitude: item.lat, longitude: item.lng }));
        setRoute(points);
      }).catch(() => setRoute([provider, pickup]));
    return () => { active = false; };
  }, [routeOriginKey, request.id, token]);
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <View style={s.mapShell}>
        <StatusBar barStyle="dark-content" />
        <MapView userInterfaceStyle="light" ref={mapRef} style={StyleSheet.absoluteFill} initialRegion={{ ...center, latitudeDelta: 0.04, longitudeDelta: 0.04 }} loadingEnabled loadingBackgroundColor="#E9ECE8" loadingIndicatorColor="#D38A1C" showsCompass={false} toolbarEnabled={false} onMapReady={() => setMapReady(true)}>
          {provider && distanceMeters(provider, pickup) < PICKUP_REACHED_M ? null : <Marker coordinate={pickup} title="Pickup" anchor={{ x: 0.5, y: 0.5 }}><PickupPin /></Marker>}
          {provider ? <ResponderMarker coordinate={provider} heading={position?.heading} speed={position?.speed} serviceType={request.serviceType} title={presentation.role} /> : null}
          {route.length > 1 ? <Polyline coordinates={route} strokeColor="#D38A1C" strokeWidth={5} /> : null}
        </MapView>
        <SafeAreaView style={s.mapChrome} edges={["top", "right", "left"]} pointerEvents="box-none">
          <View style={s.floatingBar}>
            <View style={s.activeBrandBar}>
              <Image source={require("./assets/roadaid-mark.png")} style={s.compactLogo} resizeMode="contain" />
              <View style={s.activeBrandCopy}><Text style={s.compactBrandName}>RoadAid</Text><Text style={s.activeTripMeta}>{serviceLabel(request.serviceType)} · {request.code}</Text></View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Open request activity" onPress={onHistory} style={s.roundAction}><History color="#191D23" size={22} /></Pressable>
          </View>
        </SafeAreaView>
        <View style={[s.bottomSafe, s.mapBottomInset]} pointerEvents="box-none">
          <View style={[s.rideSheet, { maxHeight: Math.round(windowHeight * (responderAssigned ? 0.62 : 0.55)) + BOTTOM_INSET }]} onLayout={(event) => {
            const height = Math.round(event.nativeEvent.layout.height);
            const grew = Math.abs(height - sheetHeight.current) > 40;
            sheetHeight.current = height;
            // Re-fit when the sheet changes size with the trip status, so it never covers the route.
            if (grew && hasFittedRoute.current && route.length > 1) fitRoute(mapRef.current, provider ? [...route, provider] : route, height, windowHeight);
          }}>
            <View style={s.sheetHandle} />
            <ScrollView style={s.sheetScroller} contentContainerStyle={s.sheetScrollContent} showsVerticalScrollIndicator={false}>
            <View style={s.activeHeading}><View style={s.activeCopy}><Text style={s.sheetTitle}>{headline}</Text><Text style={s.sheetIntro}>{request.pickupAddress}</Text></View>{request.etaSeconds && provider && !stale && ["ASSIGNED", "EN_ROUTE"].includes(request.status) ? <View style={s.etaBadge}><Text style={s.etaValue}>{Math.max(1, Math.ceil(request.etaSeconds / 60))}</Text><Text style={s.etaUnit}>MIN</Text></View> : null}</View>
            {responderAssigned ? <TripProgress status={request.status} /> : null}
            {["REQUESTED", "SEARCHING"].includes(request.status) && !waitingForSchedule ? <SearchingBar /> : null}
            {responderAssigned ? <View style={[s.liveStrip, (stale || disconnected) && s.liveStripWarning]}><View style={[s.liveDot, (stale || disconnected) && s.liveDotWarning]} /><Text style={s.liveText}>{disconnected ? "Location connection lost" : stale ? "Location update delayed" : provider ? "Responder location is live" : "Waiting for responder location"}</Text></View> : null}
            {provider && ["ASSIGNED", "EN_ROUTE"].includes(request.status) ? <Pressable accessibilityRole="button" accessibilityLabel="Center map on responder and pickup" onPress={() => fitRoute(mapRef.current, route.length > 1 ? [...route, ...(provider ? [provider] : [])] : [provider, pickup], sheetHeight.current, windowHeight)} style={s.mapLink}><MapPin color="#83520F" size={18} /><Text style={s.mapLinkText}>View live route on map</Text></Pressable> : null}
            {dispatchMessage ? <Text accessibilityLiveRegion="polite" style={s.sheetIntro}>{dispatchMessage}</Text> : null}
            {responderAssigned && request.provider ? <View style={s.responderCard}>
              {request.provider.avatarUrl ? <Image source={{ uri: request.provider.avatarUrl }} style={s.responderPhoto} /> : <View style={s.responderFallback}>{presentation.icon}</View>}
              <View style={s.responderCardCopy}><Text style={s.responderName} numberOfLines={1}>{request.provider.fullName ?? "Verified RoadAid responder"}</Text><Text style={s.responderRole}>{presentation.role}</Text>{request.provider.providerProfile?.completedJobs ? <View style={s.ratingRow}><Star color="#D38A1C" fill="#F4AE3E" size={15} /><Text style={s.ratingText}>{Number(request.provider.providerProfile.ratingAvg ?? 0).toFixed(1)} · {request.provider.providerProfile.completedJobs} verified jobs</Text></View> : null}</View>
              <Pressable accessibilityRole="button" accessibilityLabel="Call responder" onPress={() => void Linking.openURL(`tel:${request.provider?.phone}`)} style={s.callButton}><Phone color="#191D23" size={21} /></Pressable>
            </View> : null}
            {request.pickupPin && ["ASSIGNED", "EN_ROUTE"].includes(request.status) ? <View style={s.pinRow}><Text style={s.pinLabel}>Pickup PIN</Text><Text style={s.pinValue}>{request.pickupPin}</Text></View> : null}
            {responderAssigned ? <Pressable accessibilityRole="button" accessibilityLabel={detailsExpanded ? "Hide trip details" : "Show trip details"} accessibilityState={{ expanded: detailsExpanded }} onPress={() => setDetailsExpanded((value) => !value)} style={s.detailsToggle}><Text style={s.detailsToggleText}>{detailsExpanded ? "Hide trip details" : "Trip details"}</Text><Text style={s.detailsToggleText}>{detailsExpanded ? "−" : "+"}</Text></Pressable> : null}
            {detailsExpanded && responderAssigned && request.provider?.providerProfile?.vehiclePlate ? <View style={s.vehicleRow}><View style={s.vehicleIcon}>{presentation.icon}</View><View style={s.vehicleCopy}><Text style={s.vehicleLabel}>SERVICE VEHICLE</Text><Text style={s.vehicleValue}>{`${request.provider.providerProfile.vehicleMake ?? ""} ${request.provider.providerProfile.vehicleModel ?? ""}`.trim() || presentation.role}</Text><Text style={s.vehiclePlate}>{request.provider.providerProfile.vehiclePlate}</Text></View></View> : null}
            {detailsExpanded && request.pickupPin && ["ASSIGNED", "EN_ROUTE", "ARRIVED"].includes(request.status) ? <Text style={s.pinHelp}>Check the responder’s identity and service vehicle before sharing your PIN.</Text> : null}
            {request.status === "ARRIVED" || request.status === "ESCALATED" ? <SecondaryButton label="Contact Operations" onPress={onSupport} /> : null}
            {error ? <Notice title="Update failed" body={error} warning /> : null}
            {request.paymentMode === "CASH" && request.paymentStatus === "PAID" ? <View style={s.searchingPrice}><Text style={s.searchingPriceLabel}>Cash payment confirmed</Text><Text style={s.searchingPriceValue}>{money(request.priceKobo)}</Text></View> : null}
            {request.paymentMode === "CASH" && request.paymentStatus !== "PAID" ? ["ARRIVED", "IN_PROGRESS"].includes(request.status) ? <View style={s.searchingPrice}><Text style={s.searchingPriceLabel}>Pay in cash after the job</Text><Text style={s.searchingPriceValue}>{money(request.priceKobo)}</Text></View> : responderAssigned ? detailsExpanded ? <Notice title={`Pay ${money(request.priceKobo)} after service`} body="Pay the verified responder directly after the work is completed and ask them to confirm receipt in RoadAid." /> : null : <View style={s.searchingPrice}><Text style={s.searchingPriceLabel}>Locked service total</Text><Text style={s.searchingPriceValue}>{money(request.priceKobo)}</Text></View> : null}
            {paymentChecking ? <Notice title="Confirming payment" body="We are checking Paystack. Do not pay again or close RoadAid." /> : null}
            {paymentDue && !paymentChecking ? <Button label={`Pay ${money(request.priceKobo)}`} onPress={onPay} busy={busy} /> : null}
            {detailsExpanded && responderAssigned && onShare ? <Pressable accessibilityRole="button" accessibilityLabel="Share live request status" onPress={onShare} style={s.shareButton}><Share2 color="#F4AE3E" size={21} /><Text style={s.shareButtonText}>Share live request status</Text></Pressable> : null}
            {["REQUESTED", "SEARCHING", "ESCALATED", "ASSIGNED", "EN_ROUTE"].includes(request.status) ? <Link label="Cancel request" onPress={onCancel} /> : null}
            </ScrollView>
          </View>
        </View>
      </View>
    </SafeAreaProvider>
  );
}
const TRIP_STEPS = [["ASSIGNED", "Assigned"], ["EN_ROUTE", "On the way"], ["ARRIVED", "Arrived"], ["IN_PROGRESS", "In service"]] as const;
/** Four-segment status strip, like the trip progress bar in ride-hailing apps (SPEC §12.1). */
function TripProgress({ status }: { status: string }) {
  const current = TRIP_STEPS.findIndex(([value]) => value === status);
  return (
    <View accessible accessibilityLabel={`Trip progress: ${TRIP_STEPS[Math.max(0, current)][1]}`} style={s.tripProgress}>
      <View style={s.tripProgressBars}>{TRIP_STEPS.map(([value], index) => <View key={value} style={[s.tripProgressBar, index <= current && s.tripProgressBarDone]} />)}</View>
      <View style={s.tripProgressBars}>{TRIP_STEPS.map(([value, label], index) => <Text key={value} style={[s.tripProgressLabel, index === current && s.tripProgressLabelCurrent]} numberOfLines={1}>{label}</Text>)}</View>
    </View>
  );
}
/** Indeterminate bar shown while RoadAid looks for a responder. */
function SearchingBar() {
  const progress = useRef(new Animated.Value(0)).current;
  const [width, setWidth] = useState(0);
  useEffect(() => {
    const loop = Animated.loop(Animated.timing(progress, { toValue: 1, duration: 1400, easing: Easing.inOut(Easing.quad), useNativeDriver: true }));
    loop.start();
    return () => loop.stop();
  }, [progress]);
  const translateX = progress.interpolate({ inputRange: [0, 1], outputRange: [-width * 0.4, width] });
  return (
    <View accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={s.searchingTrack} onLayout={(event) => setWidth(event.nativeEvent.layout.width)}>
      <Animated.View style={[s.searchingFill, { width: width * 0.4, transform: [{ translateX }] }]} />
    </View>
  );
}
const REQUEST_STEPS = [
  "REQUESTED",
  "SEARCHING",
  "ASSIGNED",
  "EN_ROUTE",
  "ARRIVED",
  "IN_PROGRESS",
  "COMPLETED",
];

function servicePresentation(serviceType: string) {
  if (serviceType === ServiceType.FUEL)
    return {
      role: "Your fuel responder",
      icon: <ServiceIcon service={ServiceType.FUEL} />,
    };
  if (serviceType === ServiceType.TOWING)
    return {
      role: "Your tow operator",
      icon: <ServiceIcon service={ServiceType.TOWING} />,
    };
  return {
    role: "Your roadside technician",
    icon: <ServiceIcon service={ServiceType.LOCKOUT} />,
  };
}

function ActiveTracking({
  request,
  position,
  ageSeconds,
}: {
  request: RoadRequest;
  position?: ProviderPosition;
  ageSeconds: number | null;
}) {
  const presentation = servicePresentation(request.serviceType);
  const step = Math.max(0, REQUEST_STEPS.indexOf(request.status));
  const pickup = { latitude: request.pickupLat, longitude: request.pickupLng };
  const provider = position
    ? { latitude: position.lat, longitude: position.lng }
    : undefined;
  const validPickup =
    Number.isFinite(pickup.latitude) &&
    Number.isFinite(pickup.longitude) &&
    pickup.latitude !== 0;
  const center =
    provider ??
    (validPickup ? pickup : { latitude: 9.0765, longitude: 7.3986 });
  const stale = ageSeconds !== null && ageSeconds > 30;
  const disconnected = ageSeconds !== null && ageSeconds > 120;
  const headline =
    request.status === "ARRIVED"
      ? `${presentation.role.replace("Your ", "The ")} has arrived`
      : request.status === "IN_PROGRESS"
        ? "Your roadside service is in progress"
        : request.status === "ASSIGNED" || request.status === "EN_ROUTE"
          ? `${presentation.role.replace("Your ", "The ")} is on the way`
          : "RoadAid is coordinating your request";

  return (
    <View style={s.tracking}>
      <View style={s.trackingHero}>
        <View style={s.trackingCopy}>
          <Text style={s.trackingTitle}>{headline}</Text>
          <Text style={s.trackingEta}>
            {request.etaSeconds
              ? `About ${Math.max(1, Math.ceil(request.etaSeconds / 60))} min away`
              : "We’ll update your arrival time shortly"}
          </Text>
        </View>
        <View
          style={s.serviceIcon}
          accessibilityLabel={`${request.serviceType} responder`}
        >
          {presentation.icon}
        </View>
      </View>
      <View
        style={s.progressSegments}
        accessibilityLabel={`Request progress: ${request.status.replaceAll("_", " ")}`}
      >
        {REQUEST_STEPS.map((status, index) => (
          <View
            key={status}
            style={[
              s.progressSegment,
              index <= step && s.progressSegmentActive,
            ]}
          />
        ))}
      </View>
      <Text style={s.progressLabel}>{request.status.replaceAll("_", " ")}</Text>
      <View style={s.responderRow}>
        <View style={s.responderIdentity}>
          <View style={s.responderAvatar}>{presentation.icon}</View>
          <View style={s.responderText}>
            <Text style={s.responderName} numberOfLines={1}>
              {request.provider?.fullName ?? request.provider?.phone}
            </Text>
            <Text style={s.responderRole}>{presentation.role}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Call ${presentation.role.replace("Your ", "")}`}
          onPress={() => void Linking.openURL(`tel:${request.provider?.phone}`)}
          style={s.callButton}
        >
          <Phone color="#83520F" size={22} strokeWidth={2.2} />
        </Pressable>
      </View>
      <View style={s.mapFrame}>
        <MapView userInterfaceStyle="light"
          style={s.map}
          loadingEnabled
          loadingBackgroundColor="#E9ECE8"
          loadingIndicatorColor="#D38A1C"
          region={{ ...center, latitudeDelta: 0.035, longitudeDelta: 0.035 }}
          showsCompass={false}
          showsMyLocationButton={false}
          toolbarEnabled={false}
        >
          {validPickup && !(provider && distanceMeters(provider, pickup) < PICKUP_REACHED_M) && (
            <Marker coordinate={pickup} title="Your pickup" anchor={{ x: 0.5, y: 0.5 }}>
              <PickupPin />
            </Marker>
          )}
          {provider && (
            <ResponderMarker coordinate={provider} heading={position?.heading} speed={position?.speed} serviceType={request.serviceType} title={presentation.role} />
          )}
          {validPickup && provider && (
            <Polyline
              coordinates={[provider, pickup]}
              strokeColor="#D38A1C"
              strokeWidth={4}
            />
          )}
        </MapView>
        <View style={[s.locationState, disconnected && s.locationStateWarning]}>
          <Text style={s.locationStateText}>
            {disconnected
              ? `Connection lost · last seen ${new Date(position!.receivedAt).toLocaleTimeString("en-NG")}`
              : stale
                ? `Location delayed · ${Math.ceil((ageSeconds ?? 0) / 60)} min ago`
                : provider
                  ? "Location live"
                  : "Waiting for first location update"}
          </Text>
        </View>
      </View>
    </View>
  );
}

const money = (kobo: number) =>
  `₦${Math.trunc(kobo / 100).toLocaleString("en-NG")}`;
function Header({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={s.header}>
      {onPress ? <View style={s.headerBack}><ChevronLeft color="#FFFFFF" size={23} /></View> : <Image source={require("./assets/roadaid-mark.png")} style={s.logo} resizeMode="contain" accessibilityIgnoresInvertColors />}
      <View>
        <Text style={s.brand}>RoadAid</Text>
        <Text style={s.tagline}>BUILT FOR CERTAINTY</Text>
      </View>
    </Pressable>
  );
}
function Section({
  title,
  intro,
  icon,
  children,
}: React.PropsWithChildren<{ title: string; intro: string; icon?: React.ReactNode }>) {
  return (
    <View style={s.section}>
      <View style={s.sectionHeading}>{icon ? <View style={s.sectionIcon}>{icon}</View> : null}<View style={s.sectionCopy}><Text style={s.title}>{title}</Text><Text style={s.intro}>{intro}</Text></View></View>
      <View style={s.form}>{children}</View>
    </View>
  );
}
/** Star rating and review for one completed request. Each card keeps its own state, and no star is preselected. */
function RatingForm({ busy, canReport, onRate, onReport }: { busy: boolean; canReport: boolean; onRate: (rating: number, review: string) => Promise<void>; onReport: (reason: string) => Promise<void> }) {
  const [rating, setRating] = useState(0);
  const [review, setReview] = useState("");
  return (
    <View style={s.ratingForm}>
      <Text style={s.ratingTitle}>How was your responder?</Text>
      <View accessibilityRole="radiogroup" style={s.starPicker}>
        {[1, 2, 3, 4, 5].map((value) => (
          <Pressable key={value} accessibilityRole="radio" accessibilityState={{ checked: rating === value }} accessibilityLabel={`${value} star${value === 1 ? "" : "s"}`} onPress={() => setRating(value)} style={s.starButton}>
            <Star size={30} color="#D38A1C" fill={value <= rating ? "#F4AE3E" : "transparent"} />
          </Pressable>
        ))}
      </View>
      <Field label="Review or problem details (optional)" value={review} onChangeText={setReview} multiline />
      <Button label={rating ? "Submit rating" : "Tap a star to rate"} onPress={() => void onRate(rating, review)} busy={busy} disabled={!rating} />
      {canReport ? <Link label="Report a problem" onPress={() => void onReport(review)} /> : null}
    </View>
  );
}

function Field({
  label,
  ...props
}: React.ComponentProps<typeof TextInput> & { label: string }) {
  return (
    <View style={s.field}>
      <Text style={s.label}>{label}</Text>
      <TextInput {...props} accessibilityLabel={props.accessibilityLabel ?? label} style={s.input} placeholderTextColor="#778196" />
    </View>
  );
}
function Button({
  label,
  onPress,
  busy,
  disabled,
}: {
  label: string;
  onPress: () => void;
  busy?: boolean;
  disabled?: boolean;
}) {
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(busy || disabled), busy: Boolean(busy) }}
      onPress={onPress}
      disabled={busy || disabled}
      style={[s.button, (busy || disabled) && s.disabled]}
    >
      {busy ? (
        <ActivityIndicator color="#191D23" />
      ) : (
        <Text style={s.buttonText}>{label}</Text>
      )}
    </Pressable>
  );
}
function SecondaryButton({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" onPress={onPress} style={s.secondaryButton}>
      <Text style={s.secondaryButtonText}>{label}</Text>
    </Pressable>
  );
}
function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.link}>
      <Text style={s.linkText}>{label}</Text>
    </Pressable>
  );
}
function Choices({
  values,
  value,
  onChange,
}: {
  values: string[];
  value: string;
  onChange: (v: string) => void;
}) {
  return (
    <View style={s.choices}>
      {values.map((item) => (
        <Pressable
          key={item}
          accessibilityRole="radio"
          accessibilityLabel={choiceLabel(item)}
          accessibilityState={{ selected: item === value }}
          onPress={() => onChange(item)}
          style={[s.choice, item === value && s.choiceActive]}
        >
          <Text style={[s.choiceText, item === value && s.choiceTextActive]}>
            {choiceLabel(item)}
          </Text>
        </Pressable>
      ))}
    </View>
  );
}
function Summary({ label, value }: { label: string; value: string }) {
  return (
    <View style={s.summary}>
      <Text style={s.muted}>{label}</Text>
      <Text style={s.summaryValue}>{value}</Text>
    </View>
  );
}
function Notice({
  title,
  body,
  warning,
}: {
  title: string;
  body: string;
  warning?: boolean;
}) {
  return (
    <View style={[s.notice, warning && s.warning]}>
      <Text style={s.noticeTitle}>{title}</Text>
      <Text style={s.noticeBody}>{body}</Text>
    </View>
  );
}
const s = StyleSheet.create({
  mapShell: { flex: 1, backgroundColor: "#E9ECE8" },
  mapChrome: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 16 },
  floatingBar: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  compactBrand: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: "#191D23", borderRadius: 14, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 10, elevation: 5 },
  compactLogo: { width: 30, height: 30 },
  compactBrandName: { color: "#FFFFFF", fontSize: 15, lineHeight: 17, fontWeight: "900" },
  compactTagline: { color: "#F4AE3E", fontSize: 7, lineHeight: 10, fontWeight: "900", letterSpacing: 1.1 },
  activeBrandBar: { minHeight: 54, flex: 1, maxWidth: 280, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: "#191D23", borderRadius: 16, shadowColor: "#000", shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.18, shadowRadius: 12, elevation: 6 },
  activeBrandCopy: { flex: 1, minWidth: 0 },
  activeTripMeta: { color: "#F4AE3E", fontSize: 10, lineHeight: 14, fontWeight: "900", letterSpacing: 0.45 },
  roundAction: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 10, elevation: 5 },
  locateFab: { position: "absolute", right: 18, bottom: 330, width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.17, shadowRadius: 10, elevation: 5 },
  responderMarker: { width: 38, height: 38, borderRadius: 19, backgroundColor: "#191D23", borderWidth: 3, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center", shadowColor: "#000", shadowOffset: { width: 0, height: 3 }, shadowOpacity: 0.25, shadowRadius: 6, elevation: 8 },
  bottomSafe: { position: "absolute", left: 0, right: 0, bottom: 0, justifyContent: "flex-end" },
  mapBottomInset: {},
  rideSheet: { backgroundColor: "#F9FAF8", borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 + BOTTOM_INSET, shadowColor: "#000", shadowOffset: { width: 0, height: -5 }, shadowOpacity: 0.14, shadowRadius: 18, elevation: 16 },
  homeSheet: { paddingBottom: 14 + BOTTOM_INSET },
  homeSheetScroll: { flexGrow: 0 },
  keyboardArea: { flex: 1 },
  sheetScroller: { flexGrow: 0 },
  sheetScrollContent: { paddingBottom: 4 },
  sheetHandle: { width: 42, height: 5, borderRadius: 3, backgroundColor: "#C8CCC6", alignSelf: "center", marginBottom: 15 },
  sheetTitle: { color: "#191D23", fontSize: 22, lineHeight: 27, fontWeight: "900", letterSpacing: -0.5 },
  sheetIntro: { color: "#59636F", fontSize: 14, lineHeight: 20, marginTop: 5 },
  homePickup: { minHeight: 58, marginTop: 14, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, backgroundColor: "#ECEFEA" },
  homePickupIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: "#F4AE3E" },
  homePickupCopy: { flex: 1, minWidth: 0 },
  homePickupLabel: { color: "#83520F", fontSize: 9, lineHeight: 12, fontWeight: "900", letterSpacing: 0.9 },
  homePickupValue: { color: "#191D23", fontSize: 14, lineHeight: 19, fontWeight: "800", marginTop: 2 },
  changePickup: { color: "#70460D", fontSize: 12, fontWeight: "900" },
  serviceGrid: { flexDirection: "row", gap: 10, marginTop: 18 },
  quickService: { flex: 1, minHeight: 78, borderRadius: 14, alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: "#FFF0CC" },
  quickServiceDisabled: { opacity: 0.48 },
  quickServiceIcon: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#F4AE3E" },
  quickServiceLabel: { color: "#191D23", fontSize: 13, fontWeight: "900" },
  sheetActions: { flexDirection: "row", gap: 10, marginTop: 14 },
  secondaryAction: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14, backgroundColor: "#ECEFEA" },
  secondaryActionText: { color: "#191D23", fontSize: 13, fontWeight: "800" },
  tripCode: { minHeight: 52, justifyContent: "center", paddingHorizontal: 15, backgroundColor: "#191D23", borderRadius: 16, shadowColor: "#000", shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.18, shadowRadius: 12, elevation: 6 },
  tripCodeLabel: { color: "#F4AE3E", fontSize: 10, fontWeight: "900", letterSpacing: 0.8 },
  tripCodeValue: { color: "#FFFFFF", fontSize: 15, fontWeight: "900", marginTop: 2 },
  activeHeading: { flexDirection: "row", alignItems: "center", gap: 14 },
  activeCopy: { flex: 1, minWidth: 0 },
  etaBadge: { minWidth: 72, height: 58, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#F4AE3E" },
  etaValue: { color: "#191D23", fontSize: 24, lineHeight: 25, fontWeight: "900", fontVariant: ["tabular-nums"] },
  etaUnit: { color: "#70460D", fontSize: 9, fontWeight: "900", letterSpacing: 1 },
  tripProgress: { marginTop: 14, gap: 6 },
  tripProgressBars: { flexDirection: "row", gap: 6 },
  tripProgressBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "#E1E4DE" },
  tripProgressBarDone: { backgroundColor: "#D38A1C" },
  tripProgressLabel: { flex: 1, color: "#8A919C", fontSize: 11, fontWeight: "600" },
  tripProgressLabelCurrent: { color: "#191D23", fontWeight: "800" },
  searchingTrack: { height: 4, borderRadius: 2, backgroundColor: "#F1E4CF", overflow: "hidden", marginTop: 14 },
  searchingFill: { height: 4, borderRadius: 2, backgroundColor: "#D38A1C" },
  liveStrip: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, borderRadius: 12, backgroundColor: "#E3F1E8", marginTop: 15 },
  liveStripWarning: { backgroundColor: "#FFF0CC" },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: "#218A52" },
  liveDotWarning: { backgroundColor: "#C97821" },
  liveText: { color: "#263247", fontSize: 13, fontWeight: "800" },
  mapLink: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", marginTop: 4 },
  mapLinkText: { color: "#83520F", fontSize: 13, fontWeight: "800" },
  detailsToggle: { minHeight: 48, flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6, borderTopWidth: 1, borderTopColor: "#E4DED3" },
  detailsToggleText: { color: "#38404A", fontSize: 14, fontWeight: "800" },
  pinRow: { minHeight: 48, marginTop: 8, paddingHorizontal: 14, borderRadius: 12, backgroundColor: "#E7EFEA", flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  pinLabel: { color: "#38404A", fontSize: 13, fontWeight: "800" },
  pinValue: { color: "#191D23", fontSize: 21, fontWeight: "900", letterSpacing: 2, fontVariant: ["tabular-nums"] },
  pinHelp: { color: "#59636F", fontSize: 13, lineHeight: 19, marginBottom: 8 },
  responderCompact: { minHeight: 62, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, marginTop: 9 },
  responderCard: { minHeight: 88, flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#E4DED3" },
  responderPhoto: { width: 58, height: 58, borderRadius: 18, backgroundColor: "#ECEFEA" },
  responderFallback: { width: 58, height: 58, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF0CC" },
  responderCardCopy: { flex: 1, minWidth: 0 },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  ratingText: { color: "#4F5964", fontSize: 12, fontWeight: "700" },
  vehicleRow: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: "#E4DED3" },
  vehicleIcon: { width: 54, height: 54, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF0CC" },
  vehicleCopy: { flex: 1, minWidth: 0 },
  vehicleLabel: { color: "#83520F", fontSize: 9, fontWeight: "900", letterSpacing: 0.9 },
  vehicleValue: { color: "#191D23", fontSize: 15, fontWeight: "900", marginTop: 3 },
  vehiclePlate: { color: "#4F5964", fontSize: 13, fontWeight: "800", marginTop: 2 },
  shareButton: { minHeight: 52, marginTop: 14, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, backgroundColor: "#191D23", paddingHorizontal: 16 },
  shareButtonText: { color: "#FFFFFF", fontSize: 14, fontWeight: "900" },
  searchingPrice: { minHeight: 48, marginTop: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderRadius: 12, backgroundColor: "#ECEFEA" },
  searchingPriceLabel: { color: "#59636F", fontSize: 12, fontWeight: "800" },
  searchingPriceValue: { color: "#191D23", fontSize: 17, fontWeight: "900", fontVariant: ["tabular-nums"] },
  safe: { flex: 1, backgroundColor: "#191D23" },
  header: {
    height: 72,
    paddingHorizontal: 20,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
    borderBottomWidth: 1,
    borderBottomColor: "#363B44",
  },
  logo: { width: 44, height: 44 },
  headerBack: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#2A3039" },
  brand: { color: "#FFFFFF", fontSize: 18, fontWeight: "900" },
  tagline: {
    color: "#F4AE3E",
    fontSize: 9,
    fontWeight: "900",
    letterSpacing: 1.4,
  },
  page: { flexGrow: 1, backgroundColor: "#F6F7F5", paddingHorizontal: 20, paddingTop: 16, paddingBottom: 48 },
  section: {
    flex: 1,
    width: "100%",
    maxWidth: 620,
    alignSelf: "center",
    justifyContent: "flex-start",
  },
  sectionHeading: { flexDirection: "row", alignItems: "center", gap: 14 },
  sectionIcon: { width: 58, height: 58, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: "#F4AE3E" },
  sectionCopy: { flex: 1, minWidth: 0 },
  title: {
    color: "#191D23",
    fontSize: 31,
    lineHeight: 37,
    fontWeight: "900",
    letterSpacing: -0.7,
  },
  intro: { color: "#5D6673", fontSize: 16, lineHeight: 23, marginTop: 10 },
  form: { marginTop: 26, gap: 15 },
  field: { gap: 7 },
  label: { color: "#252A32", fontSize: 13, fontWeight: "800" },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: "#D5D8D3",
    borderRadius: 14,
    paddingHorizontal: 15,
    color: "#191D23",
    backgroundColor: "#FFFFFF",
    fontSize: 16,
  },
  locationChoice: { minHeight: 68, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, backgroundColor: "#FFFFFF", borderWidth: 1, borderColor: "#D5D8D3" },
  locationChoiceIcon: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF0CC" },
  locationChoiceCopy: { flex: 1, minWidth: 0 },
  locationChoiceLabel: { color: "#191D23", fontSize: 14, lineHeight: 19, fontWeight: "800" },
  locationChoiceHint: { color: "#6B7280", fontSize: 11, lineHeight: 16, marginTop: 2 },
  button: {
    minHeight: 54,
    backgroundColor: "#F4AE3E",
    borderRadius: 14,
    alignItems: "center",
    justifyContent: "center",
  },
  disabled: { opacity: 0.45 },
  buttonText: { color: "#191D23", fontWeight: "900", fontSize: 15 },
  secondaryButton: { minHeight: 50, borderWidth: 1, borderColor: "#B7BDB5", borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#FFFFFF", paddingHorizontal: 14 },
  secondaryButtonText: { color: "#252A32", fontWeight: "900", fontSize: 14 },
  link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: "#83520F", fontWeight: "800" },
  service: {
    minHeight: 76,
    borderBottomWidth: 1,
    borderBottomColor: "#DDE0DB",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    paddingVertical: 12,
  },
  serviceContent: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 13,
  },
  serviceListIcon: {
    width: 48,
    height: 48,
    borderRadius: 14,
    backgroundColor: "#FFF0CC",
    alignItems: "center",
    justifyContent: "center",
  },
  serviceText: { flex: 1, minWidth: 0 },
  serviceTitle: { color: "#191D23", fontWeight: "900", fontSize: 17 },
  muted: { color: "#6B7280", fontSize: 12, lineHeight: 18 },
  arrow: { color: "#D38A1C", fontSize: 32 },
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: {
    minHeight: 44,
    paddingHorizontal: 14,
    borderWidth: 1,
    borderColor: "#C7CBC5",
    borderRadius: 12,
    justifyContent: "center",
    backgroundColor: "#FFFFFF",
  },
  choiceActive: { backgroundColor: "#252A32", borderColor: "#252A32" },
  choiceText: { color: "#38404A", fontWeight: "800", fontSize: 12 },
  choiceTextActive: { color: "#FFFFFF" },
  rule: { height: 1, backgroundColor: "#DDE0DB" },
  summary: {
    flexDirection: "row",
    justifyContent: "space-between",
    gap: 20,
    paddingVertical: 13,
    borderBottomWidth: 1,
    borderBottomColor: "#DDE0DB",
  },
  summaryValue: {
    color: "#191D23",
    fontWeight: "900",
    flex: 1,
    textAlign: "right",
  },
  quoteFooter: { paddingHorizontal: 20, paddingTop: 12, paddingBottom: 12, gap: 10, backgroundColor: "#FFFFFF", borderTopWidth: 1, borderTopColor: "#E4E7E2" },
  quoteFooterTotal: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  total: {
    paddingVertical: 22,
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "baseline",
  },
  totalLabel: { color: "#191D23", fontSize: 18, fontWeight: "900" },
  totalValue: {
    color: "#A66B16",
    fontSize: 31,
    fontWeight: "900",
    fontVariant: ["tabular-nums"],
  },
  notice: { backgroundColor: "#E7EFEA", borderRadius: 14, padding: 15 },
  warning: { backgroundColor: "#FFF0CC", marginBottom: 18 },
  noticeTitle: { color: "#191D23", fontWeight: "900" },
  noticeBody: { color: "#4F5964", marginTop: 5, lineHeight: 19 },
  history: {
    padding: 15,
    borderWidth: 1,
    borderColor: "#DDE0DB",
    borderRadius: 16,
    backgroundColor: "#FFFFFF",
  },
  between: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  historyIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 11 },
  historyIcon: { width: 44, height: 44, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: "#FFF0CC" },
  historyCode: { color: "#191D23", fontWeight: "900" },
  status: {
    alignSelf: "flex-start",
    overflow: "hidden",
    color: "#70460D",
    backgroundColor: "#FCE8BC",
    paddingHorizontal: 10,
    paddingVertical: 5,
    borderRadius: 999,
    fontSize: 12,
    fontWeight: "900",
  },
  statusDone: { color: "#17603A", backgroundColor: "#DDF3E6" },
  statusClosed: { color: "#4B535D", backgroundColor: "#E8EBE6" },
  historyService: {
    color: "#191D23",
    fontWeight: "800",
    marginTop: 3,
  },
  tracking: {
    marginTop: 16,
    backgroundColor: "#FFFFFF",
    borderRadius: 16,
    overflow: "hidden",
  },
  trackingHero: {
    padding: 18,
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 16,
  },
  trackingCopy: { flex: 1, minWidth: 0 },
  trackingTitle: {
    color: "#191D23",
    fontSize: 20,
    lineHeight: 26,
    fontWeight: "900",
    letterSpacing: -0.35,
  },
  trackingEta: { color: "#5D6673", fontSize: 14, lineHeight: 20, marginTop: 4 },
  serviceIcon: {
    width: 56,
    height: 56,
    borderRadius: 16,
    backgroundColor: "#F4AE3E",
    alignItems: "center",
    justifyContent: "center",
  },
  progressSegments: { flexDirection: "row", gap: 5, paddingHorizontal: 18 },
  progressSegment: {
    flex: 1,
    height: 5,
    borderRadius: 3,
    backgroundColor: "#E4E1D9",
  },
  progressSegmentActive: { backgroundColor: "#D38A1C" },
  progressLabel: {
    color: "#70460D",
    fontSize: 11,
    fontWeight: "900",
    letterSpacing: 0.7,
    marginHorizontal: 18,
    marginTop: 10,
  },
  responderRow: {
    minHeight: 82,
    paddingHorizontal: 18,
    marginTop: 14,
    borderTopWidth: 1,
    borderTopColor: "#ECE8DF",
    flexDirection: "row",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 14,
  },
  responderIdentity: {
    flex: 1,
    minWidth: 0,
    flexDirection: "row",
    alignItems: "center",
    gap: 12,
  },
  responderAvatar: {
    width: 46,
    height: 46,
    borderRadius: 14,
    backgroundColor: "#FFF0CC",
    alignItems: "center",
    justifyContent: "center",
  },
  responderText: { flex: 1, minWidth: 0 },
  responderName: { color: "#191D23", fontSize: 16, fontWeight: "900" },
  responderRole: { color: "#5D6673", fontSize: 13, marginTop: 3 },
  callButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#D8D2C5",
    alignItems: "center",
    justifyContent: "center",
  },
  mapFrame: { height: 300, backgroundColor: "#E7EFEA", overflow: "hidden" },
  map: { width: "100%", height: "100%" },
  locationState: {
    position: "absolute",
    left: 12,
    bottom: 12,
    backgroundColor: "#191D23",
    borderRadius: 12,
    paddingHorizontal: 12,
    paddingVertical: 8,
    maxWidth: "88%",
  },
  locationStateWarning: { backgroundColor: "#70460D" },
  locationStateText: { color: "#FFFFFF", fontSize: 12, fontWeight: "800" },
  receipt: {
    marginTop: 14,
    padding: 16,
    backgroundColor: "#FFFFFF",
    borderWidth: 1,
    borderColor: "#D5D8D3",
    borderRadius: 14,
  },
  receiptTitle: {
    color: "#191D23",
    fontSize: 18,
    fontWeight: "900",
    marginBottom: 4,
  },
  rateCard: { gap: 4, padding: 14, borderRadius: 14, backgroundColor: "#FFF6E0", borderWidth: 1, borderColor: "#F2D9A2" },
  rateValue: { color: "#191D23", fontSize: 18, fontWeight: "900" },
  loadingScreen: { flex: 1, alignItems: "center", justifyContent: "center", gap: 12, backgroundColor: "#F9FAF8" },
  ratingForm: { gap: 14, marginTop: 4 },
  ratingTitle: { color: "#191D23", fontSize: 17, fontWeight: "900" },
  starPicker: { flexDirection: "row", gap: 8, paddingVertical: 2 },
  starButton: { minWidth: 44, minHeight: 44, alignItems: "center", justifyContent: "center" },
});
