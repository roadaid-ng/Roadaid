import React, { useEffect, useRef, useState } from "react";
import { Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import { History, MapPin, Phone, Share2, Star } from "lucide-react-native";
import { PickupPin } from "../PickupPin";
import ResponderMarker, { distanceMeters } from "../ResponderMarker";
import { canDrawPins, fitRoute, ROUTE_RETRY_MS, type RouteResponse } from "../mapFit";
import { Button, Link, Notice, SecondaryButton } from "../ui";
import { BOTTOM_INSET, colors } from "../ui/theme";
import { money, PICKUP_REACHED_M, serviceLabel, servicePresentation } from "./helpers";
import { mapStyles as m, responderStyles as r } from "./styles";
import { SearchingBar, TripProgress } from "./TripProgress";
import type { ApiRequest, ProviderPosition, RoadRequest } from "./types";
import { callOrExplain } from "../openLink";

function dispatchCopy(request: RoadRequest, waitingForSchedule: boolean) {
  const responderWasTried = (request.events ?? []).some((event) => event.type === "OFFER_SENT");
  const latestDispatchEvent = [...(request.events ?? [])].reverse().find((event) => ["OFFER_SENT", "OFFER_DECLINED", "OFFER_EXPIRED", "ESCALATED", "CANCELLED"].includes(event.type));
  return waitingForSchedule ? `Matching begins ${new Date(request.scheduledFor!).toLocaleString("en-NG")}` : request.status === "SEARCHING"
    ? latestDispatchEvent?.type === "OFFER_SENT" ? "A nearby responder is reviewing your request"
      : latestDispatchEvent?.type === "OFFER_DECLINED" || latestDispatchEvent?.type === "OFFER_EXPIRED" ? "That responder was unavailable; trying the next nearby responder"
      : latestDispatchEvent?.type === "CANCELLED" ? "Your previous responder could not continue; finding another nearby responder"
      : "Checking nearby approved responders"
    : request.status === "ESCALATED"
      ? responderWasTried
        ? "Nearby responders did not take it this time. Search again, or cancel if you no longer need help."
        : "No responder is online near you right now. Search again in a moment, or cancel if you no longer need help."
      : undefined;
}

/** Full-screen map for the customer's one open request: searching, responder en route, on site. */
export function CustomerActiveMap({ request, position, ageSeconds, busy, error, paymentDue, paymentChecking, token, apiRequest, onPay, onCancel, onSearchAgain, onHistory, onSupport, onShare }: {
  request: RoadRequest; position?: ProviderPosition; ageSeconds: number | null; busy: boolean; error: string; paymentDue: boolean; paymentChecking: boolean;
  token: string; apiRequest: ApiRequest;
  onPay: () => void; onCancel: () => void; onSearchAgain: () => void; onHistory: () => void; onSupport: () => void; onShare?: () => void;
}) {
  const mapRef = useRef<MapView>(null);
  const { height: windowHeight } = useWindowDimensions();
  const sheetHeight = useRef(Math.round(windowHeight * 0.5));
  const hasFittedRoute = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const [route, setRoute] = useState<Array<{ latitude: number; longitude: number }>>([]);
  // False while the server could only give a straight line (no road route yet): drawn dashed and retried.
  const [routeOnRoads, setRouteOnRoads] = useState(false);
  const [routeAttempt, setRouteAttempt] = useState(0);
  const [detailsExpanded, setDetailsExpanded] = useState(false);
  const presentation = servicePresentation(request.serviceType);
  const pickup = { latitude: request.pickupLat || 9.0765, longitude: request.pickupLng || 7.3986 };
  const provider = position ? { latitude: position.lat, longitude: position.lng } : undefined;
  const center = provider ?? pickup;
  const routeOriginKey = provider ? `${provider.latitude.toFixed(3)}:${provider.longitude.toFixed(3)}` : "waiting";
  const stale = ageSeconds !== null && ageSeconds > 30;
  const disconnected = ageSeconds !== null && ageSeconds > 120;
  const waitingForSchedule = Boolean(request.status === "REQUESTED" && request.scheduledFor && Date.parse(request.scheduledFor) > Date.now());
  const responderAssigned = ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"].includes(request.status);
  const headline = waitingForSchedule ? "Your assistance is scheduled" : request.status === "ARRIVED" ? "Your responder has arrived" : request.status === "IN_PROGRESS" ? "Service in progress" : ["ASSIGNED", "EN_ROUTE"].includes(request.status) ? "Your responder is on the way" : request.status === "ESCALATED" ? "No responder accepted your request" : "Finding the best responder";
  const dispatchMessage = dispatchCopy(request, waitingForSchedule);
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
    let retry: ReturnType<typeof setTimeout> | undefined;
    const straight = () => {
      setRouteOnRoads(false);
      retry = setTimeout(() => setRouteAttempt((value) => value + 1), ROUTE_RETRY_MS);
    };
    void apiRequest<RouteResponse>("/maps/route", { method: "POST", body: JSON.stringify({ origin: { lat: provider.latitude, lng: provider.longitude }, destination: { lat: pickup.latitude, lng: pickup.longitude } }) }, token)
      .then((value) => {
        if (!active) return;
        setRoute(value.points.map((item) => ({ latitude: item.lat, longitude: item.lng })));
        if (value.source === "STRAIGHT_LINE") straight(); else setRouteOnRoads(true);
      }).catch(() => {
        if (!active) return;
        setRoute([provider, pickup]);
        straight();
      });
    return () => { active = false; if (retry) clearTimeout(retry); };
  }, [routeOriginKey, request.id, token, routeAttempt]);
  const vehicle = request.provider?.providerProfile;
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <View style={m.mapShell}>
        <StatusBar barStyle="dark-content" />
        <MapView provider={PROVIDER_GOOGLE} userInterfaceStyle="light" ref={mapRef} style={StyleSheet.absoluteFill} initialRegion={{ ...center, latitudeDelta: 0.04, longitudeDelta: 0.04 }} loadingEnabled loadingBackgroundColor={colors.mapBackground} loadingIndicatorColor={colors.amberDeep} showsCompass={false} toolbarEnabled={false} onMapReady={() => setMapReady(true)}>
          {!canDrawPins(mapReady) || (provider && distanceMeters(provider, pickup) < PICKUP_REACHED_M) ? null : <Marker coordinate={pickup} title="Pickup" anchor={{ x: 0.5, y: 0.5 }}><PickupPin /></Marker>}
          {provider && canDrawPins(mapReady) ? <ResponderMarker coordinate={provider} heading={position?.heading} speed={position?.speed} serviceType={request.serviceType} title={presentation.role} /> : null}
          {route.length > 1 ? <Polyline coordinates={route} strokeColor={colors.ink} strokeWidth={routeOnRoads ? 5 : 3} lineDashPattern={routeOnRoads ? undefined : [10, 8]} /> : null}
        </MapView>
        <SafeAreaView style={m.mapChrome} edges={["top", "right", "left"]} pointerEvents="box-none">
          <View style={m.floatingBar}>
            <View style={s.activeBrandBar}>
              <Image source={require("../assets/roadaid-mark.png")} style={m.compactLogo} resizeMode="contain" />
              <View style={s.activeBrandCopy}><Text style={m.compactBrandName}>RoadAid</Text><Text style={s.activeTripMeta}>{serviceLabel(request.serviceType)} · {request.code}</Text></View>
            </View>
            <Pressable accessibilityRole="button" accessibilityLabel="Open request activity" onPress={onHistory} style={m.roundAction}><History color={colors.ink} size={22} /></Pressable>
          </View>
        </SafeAreaView>
        <View style={[m.bottomSafe, m.mapBottomInset]} pointerEvents="box-none">
          <View style={[m.rideSheet, { maxHeight: Math.round(windowHeight * (responderAssigned ? 0.62 : 0.55)) + BOTTOM_INSET }]} onLayout={(event) => {
            const height = Math.round(event.nativeEvent.layout.height);
            const grew = Math.abs(height - sheetHeight.current) > 40;
            sheetHeight.current = height;
            // Re-fit when the sheet changes size with the trip status, so it never covers the route.
            if (grew && hasFittedRoute.current && route.length > 1) fitRoute(mapRef.current, provider ? [...route, provider] : route, height, windowHeight);
          }}>
            <View style={m.sheetHandle} />
            <ScrollView style={s.sheetScroller} contentContainerStyle={m.sheetScrollContent} showsVerticalScrollIndicator={false}>
            <View style={s.activeHeading}><View style={s.activeCopy}><Text style={m.sheetTitle}>{headline}</Text><Text style={m.sheetIntro}>{request.pickupAddress}</Text></View>{request.etaSeconds && provider && !stale && ["ASSIGNED", "EN_ROUTE"].includes(request.status) ? <View style={s.etaBadge}><Text style={s.etaValue}>{Math.max(1, Math.ceil(request.etaSeconds / 60))}</Text><Text style={s.etaUnit}>MIN</Text></View> : null}</View>
            {responderAssigned ? <TripProgress status={request.status} /> : null}
            {["REQUESTED", "SEARCHING"].includes(request.status) && !waitingForSchedule ? <SearchingBar /> : null}
            {responderAssigned ? <View style={[s.liveStrip, (stale || disconnected) && s.liveStripWarning]}><View style={[s.liveDot, (stale || disconnected) && s.liveDotWarning]} /><Text style={s.liveText}>{disconnected ? "Location connection lost" : stale ? "Location update delayed" : provider ? "Responder location is live" : "Waiting for responder location"}</Text></View> : null}
            {provider && ["ASSIGNED", "EN_ROUTE"].includes(request.status) ? <Pressable accessibilityRole="button" accessibilityLabel="Center map on responder and pickup" onPress={() => fitRoute(mapRef.current, route.length > 1 ? [...route, ...(provider ? [provider] : [])] : [provider, pickup], sheetHeight.current, windowHeight)} style={s.mapLink}><MapPin color={colors.ink} size={18} /><Text style={s.mapLinkText}>View live route on map</Text></Pressable> : null}
            {dispatchMessage ? <Text accessibilityLiveRegion="polite" style={m.sheetIntro}>{dispatchMessage}</Text> : null}
            {responderAssigned && request.provider ? <View style={s.responderCard}>
              {request.provider.avatarUrl ? <Image source={{ uri: request.provider.avatarUrl }} style={s.responderPhoto} /> : <View style={s.responderFallback}>{presentation.icon}</View>}
              <View style={s.responderCardCopy}><Text style={r.responderName} numberOfLines={1}>{request.provider.fullName ?? "Verified RoadAid responder"}</Text><Text style={r.responderRole}>{presentation.role}</Text>{request.provider.providerProfile?.completedJobs ? <View style={s.ratingRow}><Star color={colors.amberDeep} fill={colors.amber} size={15} /><Text style={s.ratingText}>{Number(request.provider.providerProfile.ratingAvg ?? 0).toFixed(1)} · {request.provider.providerProfile.completedJobs} {request.provider.providerProfile.completedJobs === 1 ? "verified job" : "verified jobs"}</Text></View> : null}</View>
              <Pressable accessibilityRole="button" accessibilityLabel="Call responder" onPress={() => void callOrExplain(request.provider?.phone ?? "")} style={r.callButton}><Phone color={colors.white} size={21} /></Pressable>
            </View> : null}
            {request.pickupPin && ["ASSIGNED", "EN_ROUTE"].includes(request.status) ? <View style={s.pinRow} accessible accessibilityLabel={`Pickup PIN ${request.pickupPin.split("").join(" ")}. Give this to the responder.`}><Text style={s.pinLabel}>Pickup PIN · give this to the responder</Text><Text style={s.pinValue}>{request.pickupPin.split("").join(" ")}</Text></View> : null}
            {responderAssigned ? <Pressable accessibilityRole="button" accessibilityLabel={detailsExpanded ? "Hide trip details" : "Show trip details"} accessibilityState={{ expanded: detailsExpanded }} onPress={() => setDetailsExpanded((value) => !value)} style={s.detailsToggle}><Text style={s.detailsToggleText}>{detailsExpanded ? "Hide trip details" : "Trip details"}</Text><Text style={s.detailsToggleText}>{detailsExpanded ? "−" : "+"}</Text></Pressable> : null}
            {detailsExpanded && responderAssigned && vehicle?.vehiclePlate ? <View style={s.vehicleRow}><View style={s.vehicleIcon}>{presentation.icon}</View><View style={s.vehicleCopy}><Text style={s.vehicleLabel}>SERVICE VEHICLE</Text><Text style={s.vehicleValue}>{`${vehicle.vehicleMake ?? ""} ${vehicle.vehicleModel ?? ""}`.trim() || presentation.role}</Text><Text style={s.vehiclePlate}>{vehicle.vehiclePlate}</Text></View></View> : null}
            {detailsExpanded && request.pickupPin && ["ASSIGNED", "EN_ROUTE", "ARRIVED"].includes(request.status) ? <Text style={s.pinHelp}>Check the responder’s identity and service vehicle before sharing your PIN.</Text> : null}
            {request.status === "ESCALATED" ? <View style={s.noResponderActions}><Button label="Search again" onPress={onSearchAgain} busy={busy} /><SecondaryButton label="Cancel request" onPress={onCancel} disabled={busy} /></View> : null}
            {request.status === "ARRIVED" ? <SecondaryButton label="Contact Operations" onPress={onSupport} /> : null}
            {error ? <Notice title="Update failed" body={error} warning /> : null}
            <CashPayment request={request} responderAssigned={responderAssigned} detailsExpanded={detailsExpanded} />
            {paymentChecking ? <Notice title="Confirming payment" body="We are checking Paystack. Do not pay again or close RoadAid." /> : null}
            {paymentDue && !paymentChecking ? <Button label={`Pay ${money(request.priceKobo)}`} onPress={onPay} busy={busy} /> : null}
            {detailsExpanded && responderAssigned && onShare ? <Pressable accessibilityRole="button" accessibilityLabel="Share live request status" onPress={onShare} style={s.shareButton}><Share2 color={colors.amber} size={21} /><Text style={s.shareButtonText}>Share live request status</Text></Pressable> : null}
            {["REQUESTED", "SEARCHING", "ASSIGNED", "EN_ROUTE"].includes(request.status) ? <Link label="Cancel request" onPress={onCancel} /> : null}
            </ScrollView>
          </View>
        </View>
      </View>
    </SafeAreaProvider>
  );
}

/** The locked cash total, shown according to where the trip is. */
function CashPayment({ request, responderAssigned, detailsExpanded }: { request: RoadRequest; responderAssigned: boolean; detailsExpanded: boolean }) {
  if (request.paymentMode !== "CASH") return null;
  if (request.paymentStatus === "PAID") return <View style={s.searchingPrice}><Text style={s.searchingPriceLabel}>Cash payment confirmed</Text><Text style={s.searchingPriceValue}>{money(request.priceKobo)}</Text></View>;
  if (["ARRIVED", "IN_PROGRESS"].includes(request.status)) return <View style={s.searchingPrice}><Text style={s.searchingPriceLabel}>Pay in cash after the job</Text><Text style={s.searchingPriceValue}>{money(request.priceKobo)}</Text></View>;
  if (responderAssigned) return detailsExpanded ? <Notice title={`Pay ${money(request.priceKobo)} after service`} body="Pay the verified responder directly after the work is completed and ask them to confirm receipt in RoadAid." /> : null;
  return <View style={s.searchingPrice}><Text style={s.searchingPriceLabel}>Locked service total</Text><Text style={s.searchingPriceValue}>{money(request.priceKobo)}</Text></View>;
}

const s = StyleSheet.create({
  noResponderActions: { gap: 10 },
  activeBrandBar: { minHeight: 54, flex: 1, maxWidth: 280, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 10, paddingVertical: 7, backgroundColor: colors.ink, borderRadius: 16, shadowColor: "#000", shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.18, shadowRadius: 12, elevation: 6 },
  activeBrandCopy: { flex: 1, minWidth: 0 },
  activeTripMeta: { color: colors.amber, fontSize: 10, lineHeight: 14, fontWeight: "900", letterSpacing: 0.45 },
  sheetScroller: { flexGrow: 0 },
  activeHeading: { flexDirection: "row", alignItems: "center", gap: 14 },
  activeCopy: { flex: 1, minWidth: 0 },
  etaBadge: { minWidth: 76, height: 64, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.ink },
  etaValue: { color: colors.white, fontSize: 30, lineHeight: 33, fontWeight: "800", fontVariant: ["tabular-nums"] },
  etaUnit: { color: colors.amber, fontSize: 11, fontWeight: "800", letterSpacing: 1 },
  liveStrip: { minHeight: 42, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 12, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: "#DADDD8", marginTop: 15 },
  liveStripWarning: { backgroundColor: colors.cream },
  liveDot: { width: 9, height: 9, borderRadius: 5, backgroundColor: colors.green },
  liveDotWarning: { backgroundColor: "#C97821" },
  liveText: { color: colors.ink, fontSize: 14, fontWeight: "600" },
  mapLink: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 8, alignSelf: "flex-start", marginTop: 4 },
  mapLinkText: { color: colors.ink, fontSize: 14, fontWeight: "700", textDecorationLine: "underline" },
  detailsToggle: { minHeight: 48, flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginTop: 6, borderTopWidth: 1, borderTopColor: colors.line },
  detailsToggleText: { color: colors.ink, fontSize: 15, fontWeight: "700" },
  pinRow: { marginTop: 12, paddingHorizontal: 16, paddingVertical: 14, borderRadius: 14, backgroundColor: colors.ink, gap: 2 },
  pinLabel: { color: "#C9CDD2", fontSize: 13, fontWeight: "500" },
  pinValue: { color: colors.amber, fontSize: 34, lineHeight: 40, fontWeight: "800", letterSpacing: 6, fontVariant: ["tabular-nums"] },
  pinHelp: { color: colors.slate, fontSize: 13, lineHeight: 19, marginBottom: 8 },
  responderCard: { minHeight: 80, flexDirection: "row", alignItems: "center", gap: 12, marginTop: 14, padding: 12, borderRadius: 14, backgroundColor: colors.white, borderWidth: 1, borderColor: "#DADDD8" },
  responderPhoto: { width: 52, height: 52, borderRadius: 26, backgroundColor: colors.chip },
  responderFallback: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: colors.chip },
  responderCardCopy: { flex: 1, minWidth: 0 },
  ratingRow: { flexDirection: "row", alignItems: "center", gap: 5, marginTop: 6 },
  ratingText: { color: colors.slate, fontSize: 13, fontWeight: "600" },
  vehicleRow: { minHeight: 78, flexDirection: "row", alignItems: "center", gap: 13, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  vehicleIcon: { width: 52, height: 52, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.chip },
  vehicleCopy: { flex: 1, minWidth: 0 },
  vehicleLabel: { color: colors.slate, fontSize: 12, fontWeight: "600" },
  vehicleValue: { color: colors.ink, fontSize: 15, fontWeight: "900", marginTop: 3 },
  vehiclePlate: { color: colors.slate, fontSize: 14, fontWeight: "700", marginTop: 2 },
  shareButton: { minHeight: 52, marginTop: 14, borderRadius: 14, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 9, backgroundColor: colors.ink, paddingHorizontal: 16 },
  shareButtonText: { color: colors.white, fontSize: 14, fontWeight: "900" },
  searchingPrice: { minHeight: 48, marginTop: 10, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12, borderRadius: 12, backgroundColor: colors.chip },
  searchingPriceLabel: { color: colors.slate, fontSize: 14, fontWeight: "600" },
  searchingPriceValue: { color: colors.ink, fontSize: 18, fontWeight: "800", fontVariant: ["tabular-nums"] },
});
