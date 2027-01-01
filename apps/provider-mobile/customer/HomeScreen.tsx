import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker, PROVIDER_GOOGLE } from "react-native-maps";
import { Bell, ChevronRight, Crosshair, History, Info, LogOut, MapPin, Phone, Truck } from "lucide-react-native";
import { ServiceType } from "@roadaid/shared";
import { canDrawPins } from "../mapFit";
import { PickupPin } from "../PickupPin";
import ServiceIcon from "../ServiceIcon";
import { Notice } from "../ui";
import { BOTTOM_INSET, colors } from "../ui/theme";
import { confirmSignOut, money } from "./helpers";
import { ServiceGuideSheet } from "./ServiceGuideSheet";
import { mapStyles as m } from "./styles";
import type { PickupState, Rate } from "./types";

/** Map home: pickup point and the three service shortcuts. */
export function HomeScreen({ pickup, pickupState, rates, error, onPickup, onLocate, onService, onHistory, onNotifications, onSupport, onSignOut, onProviderMode }: {
  pickup: { lat: number; lng: number; address: string };
  rates: Rate[];
  pickupState: PickupState;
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
  const [mapReady, setMapReady] = useState(false);
  const { height: windowHeight } = useWindowDimensions();
  const homeSheetMax = Math.min(430, Math.round(windowHeight * 0.52)) + BOTTOM_INSET;
  const [homeSheetHeight, setHomeSheetHeight] = useState(homeSheetMax);
  const [guide, setGuide] = useState<ServiceType | null>(null);
  useEffect(() => {
    mapRef.current?.animateToRegion({ latitude: pickup.lat, longitude: pickup.lng, latitudeDelta: 0.025, longitudeDelta: 0.025 }, 450);
  }, [pickup.lat, pickup.lng]);
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <View style={m.mapShell}>
        <StatusBar barStyle="dark-content" />
        <MapView provider={PROVIDER_GOOGLE} userInterfaceStyle="light"
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          initialRegion={{ latitude: pickup.lat, longitude: pickup.lng, latitudeDelta: 0.045, longitudeDelta: 0.045 }}
          loadingEnabled
          loadingBackgroundColor={colors.mapBackground}
          loadingIndicatorColor={colors.amberDeep}
          showsUserLocation
          showsMyLocationButton={false}
          toolbarEnabled={false}
          onMapReady={() => setMapReady(true)}
        >
          {pickupState === "resolved" && canDrawPins(mapReady) ? <Marker coordinate={{ latitude: pickup.lat, longitude: pickup.lng }} title="Your pickup" anchor={{ x: 0.5, y: 0.5 }}><PickupPin /></Marker> : null}
        </MapView>
        <SafeAreaView style={m.mapChrome} edges={["top", "right", "left"]} pointerEvents="box-none">
          <View style={m.floatingBar}>
            <View style={s.compactBrand}>
              <Image source={require("../assets/roadaid-mark.png")} style={m.compactLogo} resizeMode="contain" />
              <View><Text style={m.compactBrandName}>RoadAid</Text><Text style={s.compactTagline}>BUILT FOR CERTAINTY</Text></View>
            </View>
            <View style={{ flexDirection: "row", gap: 8 }}>
              <Pressable accessibilityRole="button" accessibilityLabel="Open notifications" onPress={onNotifications} style={m.roundAction}><Bell color={colors.ink} size={22} /></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Sign out" onPress={() => confirmSignOut(onSignOut)} style={m.roundAction}><LogOut color={colors.ink} size={22} /></Pressable>
            </View>
          </View>
        </SafeAreaView>
        <Pressable accessibilityRole="button" accessibilityLabel="Use my current location" onPress={onLocate} disabled={pickupState === "locating"} style={[s.locateFab, { bottom: homeSheetHeight + 16 }]}>
          {pickupState === "locating" ? <ActivityIndicator color={colors.ink} /> : <Crosshair color={colors.ink} size={23} />}
        </Pressable>
        <View style={[m.bottomSafe, m.mapBottomInset]} pointerEvents="box-none">
          <View style={[m.rideSheet, s.homeSheet, { maxHeight: homeSheetMax }]} onLayout={(event) => setHomeSheetHeight(Math.round(event.nativeEvent.layout.height))}>
            <View style={m.sheetHandle} />
            <ScrollView style={s.homeSheetScroll} contentContainerStyle={m.sheetScrollContent} showsVerticalScrollIndicator={false}>
            <Pressable accessibilityRole="button" accessibilityLabel="Change pickup location" onPress={onPickup} style={s.homePickup}>
              <MapPin color={colors.ink} size={20} />
              <View style={s.homePickupCopy}><Text style={s.homePickupLabel}>{pickupState === "locating" ? "Finding your location" : pickupState === "resolved" ? "Pickup" : "Pickup needed"}</Text><Text style={s.homePickupValue} numberOfLines={1}>{pickupState === "locating" ? "Getting your precise location…" : pickup.address || "Choose the pickup on the map"}</Text></View>
              <Text style={s.changePickup}>Change</Text>
            </Pressable>
            {error ? <Notice title="We couldn’t find your pickup" body={error} warning /> : null}
            <Text style={s.servicesTitle}>What do you need?</Text>
            <View accessibilityRole="list">
              <ServiceRow disabled={pickupState !== "resolved"} onLearnMore={setGuide} service={ServiceType.FUEL} label="Fuel delivery" price={priceLine(ServiceType.FUEL, rates)} onPress={onService} />
              <ServiceRow disabled={pickupState !== "resolved"} onLearnMore={setGuide} service={ServiceType.TOWING} label="Towing" price={priceLine(ServiceType.TOWING, rates)} onPress={onService} />
              <ServiceRow disabled={pickupState !== "resolved"} onLearnMore={setGuide} service={ServiceType.LOCKOUT} label="Vehicle lockout" price={priceLine(ServiceType.LOCKOUT, rates)} onPress={onService} last />
            </View>
            <View style={s.sheetActions}>
              <Pressable accessibilityRole="button" accessibilityLabel="Open request activity" onPress={onHistory} style={s.secondaryAction}><History color={colors.ink} size={20} /><Text style={s.secondaryActionText}>Activity</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Contact support" onPress={onSupport} style={s.secondaryAction}><Phone color={colors.ink} size={20} /><Text style={s.secondaryActionText}>Help</Text></Pressable>
              {onProviderMode ? <Pressable accessibilityRole="button" accessibilityLabel="Switch to Provider mode" onPress={onProviderMode} style={s.secondaryAction}><Truck color={colors.ink} size={20} /><Text style={s.secondaryActionText}>Provider mode</Text></Pressable> : null}
            </View>
            </ScrollView>
          </View>
        </View>
        <ServiceGuideSheet service={guide} canRequest={pickupState === "resolved"} onRequest={onService} onClose={() => setGuide(null)} />
      </View>
    </SafeAreaProvider>
  );
}

/** The price line under each service, from the live admin-set rates. */
function priceLine(service: ServiceType, rates: Rate[]) {
  const rate = rates.find((item) => item.serviceType === service);
  if (!rate) return service === ServiceType.FUEL ? "Petrol or diesel brought to you" : service === ServiceType.TOWING ? "Tow to a garage or safe place" : "Get back into your vehicle";
  if (service === ServiceType.FUEL) return `${money(rate.perLitreKobo)}/L + ${money(rate.baseKobo)} delivery`;
  if (service === ServiceType.TOWING) return rate.towingFreeKm ? `${money(rate.baseKobo)} incl. ${rate.towingFreeKm} km, then ${money(rate.perKmKobo)}/km` : `${money(rate.baseKobo)} + ${money(rate.perKmKobo)}/km`;
  return `${money(rate.baseKobo)} fixed price`;
}

function ServiceRow({ service, label, price, disabled, last, onPress, onLearnMore }: { service: ServiceType; label: string; price: string; disabled?: boolean; last?: boolean; onPress: (service: ServiceType) => void; onLearnMore: (service: ServiceType) => void }) {
  return (
    <View style={[s.serviceItem, !last && s.serviceRowDivider]}>
      <Pressable accessibilityRole="button" accessibilityLabel={`${label}, ${price}`} accessibilityHint={disabled ? "Available after your pickup is found" : undefined} accessibilityState={{ disabled: Boolean(disabled) }} disabled={disabled} onPress={() => onPress(service)} style={({ pressed }) => [s.serviceRow, disabled && s.serviceRowDisabled, pressed && s.serviceRowPressed]}>
        <View style={s.serviceTile}><ServiceIcon service={service} size={26} color={colors.white} /></View>
        <View style={s.serviceCopy}><Text style={s.serviceName}>{label}</Text><Text style={s.servicePrice} numberOfLines={1}>{price}</Text></View>
        <ChevronRight color={colors.slate} size={20} />
      </Pressable>
      {/* A separate button, not inside the row, so screen readers reach it; usable before the pickup is found. */}
      <Pressable accessibilityRole="button" accessibilityLabel={`Learn more about ${label.toLowerCase()}`} onPress={() => onLearnMore(service)} hitSlop={{ top: 6, bottom: 10, left: 8, right: 24 }} style={({ pressed }) => [s.learnMore, pressed && s.serviceRowPressed]}>
        <Info color={colors.ink} size={14} /><Text style={s.learnMoreText}>Learn more</Text>
      </Pressable>
    </View>
  );
}

const s = StyleSheet.create({
  compactBrand: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 12, paddingVertical: 5, backgroundColor: colors.ink, borderRadius: 22, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 10, elevation: 5 },
  compactTagline: { color: colors.amber, fontSize: 7, lineHeight: 10, fontWeight: "900", letterSpacing: 1.1 },
  locateFab: { position: "absolute", right: 16, bottom: 330, width: 48, height: 48, borderRadius: 24, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.17, shadowRadius: 10, elevation: 5 },
  homeSheet: { paddingBottom: 14 + BOTTOM_INSET },
  homeSheetScroll: { flexGrow: 0 },
  homePickup: { minHeight: 60, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 12, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: "#DADDD8" },
  homePickupCopy: { flex: 1, minWidth: 0 },
  homePickupLabel: { color: colors.slate, fontSize: 12, lineHeight: 16, fontWeight: "600" },
  homePickupValue: { color: colors.ink, fontSize: 15, lineHeight: 20, fontWeight: "700", marginTop: 1 },
  changePickup: { color: colors.ink, fontSize: 14, fontWeight: "700", textDecorationLine: "underline" },
  servicesTitle: { color: colors.ink, fontSize: 20, lineHeight: 25, fontWeight: "800", marginTop: 20, marginBottom: 4 },
  serviceItem: { paddingBottom: 12 },
  serviceRow: { minHeight: 60, flexDirection: "row", alignItems: "center", gap: 14, paddingTop: 12, paddingBottom: 2 },
  serviceRowDivider: { borderBottomWidth: 1, borderBottomColor: colors.line },
  serviceRowDisabled: { opacity: 0.45 },
  serviceRowPressed: { opacity: 0.7 },
  serviceTile: { width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.ink },
  serviceCopy: { flex: 1, minWidth: 0 },
  serviceName: { color: colors.ink, fontSize: 16, fontWeight: "700" },
  servicePrice: { color: colors.slate, fontSize: 13, marginTop: 2, fontVariant: ["tabular-nums"] },
  learnMore: { flexDirection: "row", alignItems: "center", gap: 4, alignSelf: "flex-start", marginLeft: 58, minHeight: 28 },
  learnMoreText: { color: colors.ink, fontSize: 13, fontWeight: "700", textDecorationLine: "underline" },
  sheetActions: { flexDirection: "row", flexWrap: "wrap", justifyContent: "space-around", columnGap: 8, marginTop: 10, borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 10 },
  // Sized by its label: equal thirds cut "Provider mode" short on an iPhone. Large text wraps to a second line.
  secondaryAction: { flexShrink: 0, paddingHorizontal: 4, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 12 },
  secondaryActionText: { color: colors.ink, fontSize: 14, fontWeight: "700" },
});
