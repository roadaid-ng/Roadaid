import React, { useEffect, useRef, useState } from "react";
import { Keyboard, Platform, Pressable, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import { Crosshair, UserRound } from "lucide-react-native";
import { request } from "../api/client";
import { aspectLatitudeDelta, canDrawPins, fitRoute, ROUTE_RETRY_MS, type RouteResponse } from "../mapFit";
import { PickupPin } from "../PickupPin";
import ResponderMarker from "../ResponderMarker";
import { Notice } from "../ui";
import { BOTTOM_INSET, colors } from "../ui/theme";
import { CommissionPolicy, IdlePanel, JobPanel, JobStatusAction, OfferPanel } from "./CommandCenterPanels";
import { isOnline } from "./helpers";
import { navStyles } from "./styles";
import type { Job, MapPoint, Offer, TrackingState } from "./types";

/** Full-screen map for an approved provider: idle/online state, the timed offer, or the active job. */
export function ProviderCommandCenter({ serviceType, jobNotice, onDismissJobNotice, point, token, availability, trackingState, commissionPolicy, offers, job, busy, error, pickupPin, onPickupPinChange, onGoOnline, onGoOffline, onRespond, onProgress, onCollectCash, onCancelJob, onLocationSettings, onCustomerMode, onAccount }: {
  serviceType?: string | null;
  jobNotice: string;
  onDismissJobNotice: () => void;
  point?: MapPoint;
  token: string;
  availability: string;
  trackingState: TrackingState;
  commissionPolicy?: CommissionPolicy;
  offers: Offer[];
  job: Job | null;
  busy: boolean;
  error: string;
  pickupPin: string;
  onPickupPinChange: (value: string) => void;
  onGoOnline: () => void;
  onGoOffline: () => void;
  onRespond: (id: string, accept: boolean) => void;
  onProgress: (status: JobStatusAction) => void;
  onCollectCash: () => void;
  onCancelJob: () => void;
  onLocationSettings: () => void;
  onCustomerMode: () => void;
  onAccount: () => void;
}) {
  const [, setTick] = useState(0);
  const mapRef = useRef<MapView>(null);
  const hasFittedRoute = useRef(false);
  const [mapReady, setMapReady] = useState(false);
  const [route, setRoute] = useState<Array<{ latitude: number; longitude: number }>>([]);
  // False while the server could only give a straight line (no road route yet): drawn dashed and retried.
  const [routeOnRoads, setRouteOnRoads] = useState(false);
  const [routeAttempt, setRouteAttempt] = useState(0);
  const [jobDetailsExpanded, setJobDetailsExpanded] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const sheetHeight = useRef(Math.round(windowHeight * 0.5));
  useEffect(() => {
    if (!offers.length) return;
    const timer = setInterval(() => setTick((value) => value + 1), 1000);
    return () => clearInterval(timer);
  }, [offers.length]);
  const center = point ?? { latitude: 9.0765, longitude: 7.3986 };
  const offer = offers[0];
  const secondsLeft = offer ? Math.max(0, Math.ceil(((offer.localDeadlineMs ?? Date.now()) - Date.now()) / 1000)) : 0;
  const online = isOnline(availability);
  const pickup = job && Number.isFinite(job.pickupLat) && Number.isFinite(job.pickupLng)
    ? { latitude: job.pickupLat as number, longitude: job.pickupLng as number }
    : undefined;
  const offerPickup = !job && offer && Number.isFinite(offer.request.pickupLat) && Number.isFinite(offer.request.pickupLng)
    ? { latitude: offer.request.pickupLat as number, longitude: offer.request.pickupLng as number }
    : undefined;
  const fittedOfferId = useRef<string | undefined>(undefined);
  const offerPoints = offerPickup ? (point ? [point, offerPickup] : [offerPickup]) : [];
  // Show the provider and the pickup together as soon as an offer arrives, like a ride-hailing request card.
  useEffect(() => {
    if (!mapReady || !offer || !offerPickup || fittedOfferId.current === offer.id) return;
    fittedOfferId.current = offer.id;
    // Wait for the offer card to lay out: fitting with the previous (shorter) sheet hides the pickup under the card.
    const timer = setTimeout(() => fitRoute(mapRef.current, offerPoints, sheetHeight.current, windowHeight), 300);
    return () => clearTimeout(timer);
  }, [mapReady, offer?.id, Boolean(offerPickup)]);
  const routeOriginKey = point ? `${point.latitude.toFixed(3)}:${point.longitude.toFixed(3)}` : "waiting";
  // Road routes are fetched only for an accepted job. An offer shows just the two pins (no line): its card already
  // has the road distance and ETA, and many offers are declined, so a route per offer would waste Google calls.
  const target = pickup;
  useEffect(() => {
    hasFittedRoute.current = false;
  }, [job?.id]);
  // Fit only after the map is ready: Google Maps ignores camera moves made before that.
  useEffect(() => {
    if (!mapReady || hasFittedRoute.current || !point || !target || route.length < 2) return;
    hasFittedRoute.current = true;
    fitRoute(mapRef.current, point ? [...route, point] : route, sheetHeight.current, windowHeight);
  }, [mapReady, route]);
  useEffect(() => {
    if (!point || !target) { setRoute([]); return; }
    let active = true;
    let retry: ReturnType<typeof setTimeout> | undefined;
    const straight = () => {
      setRouteOnRoads(false);
      retry = setTimeout(() => setRouteAttempt((value) => value + 1), ROUTE_RETRY_MS);
    };
    void request<RouteResponse>("/maps/route", { method: "POST", body: JSON.stringify({ origin: { lat: point.latitude, lng: point.longitude }, destination: { lat: target.latitude, lng: target.longitude } }) }, token)
      .then((value) => {
        if (!active) return;
        setRoute(value.points.map((item) => ({ latitude: item.lat, longitude: item.lng })));
        if (value.source === "STRAIGHT_LINE") straight(); else setRouteOnRoads(true);
      })
      .catch(() => {
        if (!active) return;
        setRoute([point, target]);
        straight();
      });
    return () => { active = false; if (retry) clearTimeout(retry); };
  }, [job?.id, routeOriginKey, target?.latitude, target?.longitude, token, routeAttempt]);
  // Without a job there is no route to fit, so follow the provider's first GPS fix instead of the default view.
  const hasCenteredOnPoint = useRef(false);
  // When a job ends (completed, cancelled or returned), go back to following the provider.
  useEffect(() => {
    if (!pickup && !offerPickup) hasCenteredOnPoint.current = false;
    if (!offerPickup) fittedOfferId.current = undefined;
  }, [Boolean(pickup), Boolean(offerPickup)]);
  // Edge-to-edge Android does not resize the window for the keyboard, so lift the sheet ourselves (pickup PIN entry).
  const [keyboardHeight, setKeyboardHeight] = useState(0);
  useEffect(() => {
    const show = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillShow" : "keyboardDidShow", (event) => setKeyboardHeight(event.endCoordinates.height));
    const hide = Keyboard.addListener(Platform.OS === "ios" ? "keyboardWillHide" : "keyboardDidHide", () => setKeyboardHeight(0));
    return () => { show.remove(); hide.remove(); };
  }, []);
  useEffect(() => {
    if (!mapReady || !point || pickup || offerPickup || hasCenteredOnPoint.current) return;
    hasCenteredOnPoint.current = true;
    // Shift the camera south so the marker sits in the visible map above the sheet.
    const longitudeDelta = 0.03;
    const latitudeDelta = aspectLatitudeDelta(longitudeDelta, windowHeight);
    const offset = latitudeDelta * (sheetHeight.current / 2) / windowHeight;
    mapRef.current?.animateToRegion({ latitude: point.latitude - offset, longitude: point.longitude, latitudeDelta, longitudeDelta }, 450);
  }, [mapReady, point?.latitude, point?.longitude, Boolean(pickup), Boolean(offerPickup)]);
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <View style={s.providerMapShell}>
        <StatusBar barStyle="dark-content" />
        <MapView provider={PROVIDER_GOOGLE} userInterfaceStyle="light" ref={mapRef} style={StyleSheet.absoluteFill} initialRegion={{ ...center, latitudeDelta: 0.05, longitudeDelta: 0.05 }} loadingEnabled loadingBackgroundColor={colors.mapBackground} loadingIndicatorColor={colors.amberDeep} showsUserLocation showsMyLocationButton={false} toolbarEnabled={false} onMapReady={() => setMapReady(true)}>
          {point && canDrawPins(mapReady) ? <ResponderMarker coordinate={point} serviceType={serviceType} title="Your live position" /> : null}
          {(pickup ?? offerPickup) && canDrawPins(mapReady) ? <Marker coordinate={(pickup ?? offerPickup)!} title="Customer pickup" anchor={{ x: 0.5, y: 0.5 }}><PickupPin /></Marker> : null}
          {route.length > 1 ? <Polyline coordinates={route} strokeColor={colors.ink} strokeWidth={routeOnRoads ? 5 : 3} lineDashPattern={routeOnRoads ? undefined : [10, 8]} /> : null}
        </MapView>
        <SafeAreaView style={s.providerMapTop} edges={["top", "right", "left"]} pointerEvents="box-none">
          <View style={s.providerTopBar}>
            <View style={s.providerStatusBlock}><Text style={s.providerStatusLabel}>{job ? "ACTIVE JOB" : online ? "ONLINE" : "OFFLINE"}</Text><Text style={s.providerStatusTitle}>{job ? job.code || "RoadAid job" : online ? "Ready for offers" : "You are not receiving offers"}</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Responder account" onPress={onAccount} style={s.providerRoundAction}><UserRound color={colors.ink} size={22} /></Pressable>
          </View>
        </SafeAreaView>
        <View style={[s.providerBottomSafe, s.providerBottomInset, { bottom: keyboardHeight }]} pointerEvents="box-none">
          <View style={[s.providerSheet, { maxHeight: keyboardHeight ? windowHeight - keyboardHeight - 110 : Math.round(windowHeight * 0.68) + BOTTOM_INSET }]} onLayout={(event) => {
            const height = Math.round(event.nativeEvent.layout.height);
            const grew = Math.abs(height - sheetHeight.current) > 40;
            sheetHeight.current = height;
            // Re-fit when the sheet changes size with the trip status, so it never covers the route.
            if (grew && hasFittedRoute.current && route.length > 1) fitRoute(mapRef.current, point ? [...route, point] : route, height, windowHeight);
            else if (grew && offerPickup && fittedOfferId.current) fitRoute(mapRef.current, offerPoints, height, windowHeight);
          }}>
            <View style={s.providerSheetHandle} />
            <ScrollView style={s.providerSheetScroller} contentContainerStyle={s.providerSheetContent} keyboardShouldPersistTaps="handled" showsVerticalScrollIndicator={false}>
            {error ? <Notice title="Action failed" body={error} warning /> : null}
            {!job && !offer && jobNotice ? <Pressable accessibilityRole="button" accessibilityLabel={`${jobNotice} Dismiss`} accessibilityLiveRegion="assertive" onPress={onDismissJobNotice} style={s.providerJobNotice}><Notice title={jobNotice.includes("cancelled") ? "Job cancelled" : "Job finished"} body={jobNotice} warning={jobNotice.includes("cancelled")} /></Pressable> : null}
            {job ? (
              <JobPanel
                job={job}
                busy={busy}
                detailsExpanded={jobDetailsExpanded}
                onToggleDetails={() => setJobDetailsExpanded((value) => !value)}
                pickupPin={pickupPin}
                onPickupPinChange={onPickupPinChange}
                onShowRoute={pickup ? () => {
                  fitRoute(mapRef.current, route.length > 1 ? [...route, ...(point ? [point] : [])] : [point ?? pickup, pickup], sheetHeight.current, windowHeight);
                  // Still only a straight line: ask for the road route now and fit it when it arrives.
                  if (!routeOnRoads) { hasFittedRoute.current = false; setRouteAttempt((value) => value + 1); }
                } : undefined}
                onProgress={onProgress}
                onCollectCash={onCollectCash}
                onCancelJob={onCancelJob}
              />
            ) : offer ? (
              <OfferPanel offer={offer} secondsLeft={secondsLeft} busy={busy} onRespond={onRespond} />
            ) : (
              <IdlePanel availability={availability} point={point} trackingState={trackingState} commissionPolicy={commissionPolicy} busy={busy} onGoOnline={onGoOnline} onGoOffline={onGoOffline} onLocationSettings={onLocationSettings} />
            )}
            <View style={s.providerSheetNav}><Pressable accessibilityRole="button" accessibilityLabel="Switch to Customer mode" onPress={onCustomerMode} style={navStyles.providerNavAction}><Crosshair color={colors.ink} size={20} /><Text style={navStyles.providerNavText}>Customer mode</Text></Pressable><Pressable accessibilityRole="button" accessibilityLabel="Open account and earnings" onPress={onAccount} style={navStyles.providerNavAction}><UserRound color={colors.ink} size={20} /><Text style={navStyles.providerNavText}>Account & earnings</Text></Pressable></View>
            </ScrollView>
          </View>
        </View>
      </View>
    </SafeAreaProvider>
  );
}

const s = StyleSheet.create({
  providerMapShell: { flex: 1, backgroundColor: colors.mapBackground },
  providerBottomInset: {},
  providerMapTop: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 16 },
  providerTopBar: { minHeight: 66, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  providerStatusBlock: { flex: 1, minHeight: 52, justifyContent: "center", paddingHorizontal: 16, backgroundColor: colors.ink, borderRadius: 14, shadowColor: "#000", shadowOffset: { width: 0, height: 5 }, shadowOpacity: 0.18, shadowRadius: 12, elevation: 6 },
  providerStatusLabel: { color: colors.amber, fontSize: 11, fontWeight: "800", letterSpacing: 0.8 },
  providerStatusTitle: { color: colors.white, fontSize: 15, fontWeight: "700", marginTop: 1 },
  providerRoundAction: { width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 10, elevation: 5 },
  providerBottomSafe: { position: "absolute", left: 0, right: 0, bottom: 0, justifyContent: "flex-end" },
  providerSheet: { backgroundColor: colors.surface, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 + BOTTOM_INSET, shadowColor: "#000", shadowOffset: { width: 0, height: -5 }, shadowOpacity: 0.14, shadowRadius: 18, elevation: 16 },
  providerSheetScroller: { flexGrow: 0 },
  providerSheetContent: { paddingBottom: 4 },
  providerJobNotice: { marginBottom: 16 },
  providerSheetHandle: { width: 40, height: 4, borderRadius: 2, backgroundColor: colors.border, alignSelf: "center", marginBottom: 14 },
  providerSheetNav: { flexDirection: "row", gap: 10, marginTop: 14 },
});
