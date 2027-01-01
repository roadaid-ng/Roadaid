import React, { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import MapView, { Marker, Polyline, PROVIDER_GOOGLE } from "react-native-maps";
import { Phone } from "lucide-react-native";
import { canDrawPins } from "../mapFit";
import { PickupPin } from "../PickupPin";
import ResponderMarker, { distanceMeters } from "../ResponderMarker";
import { colors } from "../ui/theme";
import { PICKUP_REACHED_M, servicePresentation, statusLabel } from "./helpers";
import { responderStyles as r } from "./styles";
import type { ProviderPosition, RoadRequest } from "./types";
import { callOrExplain } from "../openLink";

const REQUEST_STEPS = [
  "REQUESTED",
  "SEARCHING",
  "ASSIGNED",
  "EN_ROUTE",
  "ARRIVED",
  "IN_PROGRESS",
  "COMPLETED",
];

/** Live tracking card shown on an assigned request in the history list. */
export function ActiveTracking({
  request,
  position,
  ageSeconds,
}: {
  request: RoadRequest;
  position?: ProviderPosition;
  ageSeconds: number | null;
}) {
  const [mapReady, setMapReady] = useState(false);
  const drawPins = canDrawPins(mapReady);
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
        accessibilityLabel={`Request progress: ${statusLabel(request.status)}`}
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
      <Text style={s.progressLabel}>{statusLabel(request.status)}</Text>
      <View style={s.responderRow}>
        <View style={s.responderIdentity}>
          <View style={s.responderAvatar}>{presentation.icon}</View>
          <View style={s.responderText}>
            <Text style={r.responderName} numberOfLines={1}>
              {request.provider?.fullName ?? request.provider?.phone}
            </Text>
            <Text style={r.responderRole}>{presentation.role}</Text>
          </View>
        </View>
        <Pressable
          accessibilityRole="button"
          accessibilityLabel={`Call ${presentation.role.replace("Your ", "")}`}
          onPress={() => void callOrExplain(request.provider?.phone ?? "")}
          style={r.callButton}
        >
          <Phone color={colors.white} size={22} strokeWidth={2.2} />
        </Pressable>
      </View>
      <View style={s.mapFrame}>
        <MapView provider={PROVIDER_GOOGLE} userInterfaceStyle="light"
          style={s.map}
          loadingEnabled
          loadingBackgroundColor={colors.mapBackground}
          loadingIndicatorColor={colors.amberDeep}
          region={{ ...center, latitudeDelta: 0.035, longitudeDelta: 0.035 }}
          showsCompass={false}
          showsMyLocationButton={false}
          toolbarEnabled={false}
          onMapReady={() => setMapReady(true)}
        >
          {drawPins && validPickup && !(provider && distanceMeters(provider, pickup) < PICKUP_REACHED_M) && (
            <Marker coordinate={pickup} title="Your pickup" anchor={{ x: 0.5, y: 0.5 }}>
              <PickupPin />
            </Marker>
          )}
          {drawPins && provider && (
            <ResponderMarker coordinate={provider} heading={position?.heading} speed={position?.speed} serviceType={request.serviceType} title={presentation.role} />
          )}
          {drawPins && validPickup && provider && (
            <Polyline
              coordinates={[provider, pickup]}
              strokeColor={colors.amberDeep}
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

const s = StyleSheet.create({
  tracking: { marginTop: 16, backgroundColor: colors.white, borderRadius: 16, overflow: "hidden" },
  trackingHero: { padding: 18, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 16 },
  trackingCopy: { flex: 1, minWidth: 0 },
  trackingTitle: { color: colors.ink, fontSize: 20, lineHeight: 26, fontWeight: "900", letterSpacing: -0.35 },
  trackingEta: { color: "#5D6673", fontSize: 14, lineHeight: 20, marginTop: 4 },
  serviceIcon: { width: 56, height: 56, borderRadius: 16, backgroundColor: colors.amber, alignItems: "center", justifyContent: "center" },
  progressSegments: { flexDirection: "row", gap: 5, paddingHorizontal: 18 },
  progressSegment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "#E4E1D9" },
  progressSegmentActive: { backgroundColor: colors.amberDeep },
  progressLabel: { color: colors.brownDark, fontSize: 11, fontWeight: "900", letterSpacing: 0.7, marginHorizontal: 18, marginTop: 10 },
  responderRow: { minHeight: 82, paddingHorizontal: 18, marginTop: 14, borderTopWidth: 1, borderTopColor: "#ECE8DF", flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 14 },
  responderIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 12 },
  responderAvatar: { width: 46, height: 46, borderRadius: 14, backgroundColor: colors.cream, alignItems: "center", justifyContent: "center" },
  responderText: { flex: 1, minWidth: 0 },
  mapFrame: { height: 300, backgroundColor: "#E7EFEA", overflow: "hidden" },
  map: { width: "100%", height: "100%" },
  locationState: { position: "absolute", left: 12, bottom: 12, backgroundColor: colors.ink, borderRadius: 12, paddingHorizontal: 12, paddingVertical: 8, maxWidth: "88%" },
  locationStateWarning: { backgroundColor: colors.brownDark },
  locationStateText: { color: colors.white, fontSize: 12, fontWeight: "800" },
});
