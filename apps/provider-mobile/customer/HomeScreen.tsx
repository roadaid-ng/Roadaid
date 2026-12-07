import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, Image, Pressable, ScrollView, StatusBar, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import MapView, { Marker } from "react-native-maps";
import { Bell, Crosshair, History, LogOut, MapPin, Phone, Truck } from "lucide-react-native";
import { ServiceType } from "@roadaid/shared";
import { PickupPin } from "../PickupPin";
import ServiceIcon from "../ServiceIcon";
import { Notice } from "../ui";
import { BOTTOM_INSET, colors } from "../ui/theme";
import { confirmSignOut } from "./helpers";
import { mapStyles as m } from "./styles";
import type { PickupState } from "./types";

/** Map home: pickup point and the three service shortcuts. */
export function HomeScreen({ pickup, pickupState, error, onPickup, onLocate, onService, onHistory, onNotifications, onSupport, onSignOut, onProviderMode }: {
  pickup: { lat: number; lng: number; address: string };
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
  const { height: windowHeight } = useWindowDimensions();
  const homeSheetMax = Math.min(390, Math.round(windowHeight * 0.47)) + BOTTOM_INSET;
  const [homeSheetHeight, setHomeSheetHeight] = useState(homeSheetMax);
  useEffect(() => {
    mapRef.current?.animateToRegion({ latitude: pickup.lat, longitude: pickup.lng, latitudeDelta: 0.025, longitudeDelta: 0.025 }, 450);
  }, [pickup.lat, pickup.lng]);
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <View style={m.mapShell}>
        <StatusBar barStyle="dark-content" />
        <MapView userInterfaceStyle="light"
          ref={mapRef}
          style={StyleSheet.absoluteFill}
          initialRegion={{ latitude: pickup.lat, longitude: pickup.lng, latitudeDelta: 0.045, longitudeDelta: 0.045 }}
          loadingEnabled
          loadingBackgroundColor={colors.mapBackground}
          loadingIndicatorColor={colors.amberDeep}
          showsUserLocation
          showsMyLocationButton={false}
          toolbarEnabled={false}
        >
          {pickupState === "resolved" ? <Marker coordinate={{ latitude: pickup.lat, longitude: pickup.lng }} title="Your pickup" anchor={{ x: 0.5, y: 0.5 }}><PickupPin /></Marker> : null}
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
            <Text style={m.sheetTitle}>What service do you need?</Text>
            <Text style={m.sheetIntro}>Choose a roadside service for your current pickup.</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Review pickup location" onPress={onPickup} style={s.homePickup}>
              <View style={s.homePickupIcon}><MapPin color={colors.ink} size={20} /></View>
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
              <Pressable accessibilityRole="button" accessibilityLabel="Open request activity" onPress={onHistory} style={s.secondaryAction}><History color={colors.ink} size={20} /><Text style={s.secondaryActionText}>Activity</Text></Pressable>
              <Pressable accessibilityRole="button" accessibilityLabel="Contact support" onPress={onSupport} style={s.secondaryAction}><Phone color={colors.ink} size={20} /><Text style={s.secondaryActionText}>Help</Text></Pressable>
              {onProviderMode ? <Pressable accessibilityRole="button" accessibilityLabel="Switch to Provider mode" onPress={onProviderMode} style={s.secondaryAction}><Truck color={colors.ink} size={20} /><Text style={s.secondaryActionText}>Provider mode</Text></Pressable> : null}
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

const s = StyleSheet.create({
  compactBrand: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 7, paddingHorizontal: 9, paddingVertical: 5, backgroundColor: colors.ink, borderRadius: 14, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 10, elevation: 5 },
  compactTagline: { color: colors.amber, fontSize: 7, lineHeight: 10, fontWeight: "900", letterSpacing: 1.1 },
  locateFab: { position: "absolute", right: 18, bottom: 330, width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.17, shadowRadius: 10, elevation: 5 },
  homeSheet: { paddingBottom: 14 + BOTTOM_INSET },
  homeSheetScroll: { flexGrow: 0 },
  homePickup: { minHeight: 58, marginTop: 14, paddingHorizontal: 12, flexDirection: "row", alignItems: "center", gap: 10, borderRadius: 14, backgroundColor: colors.chip },
  homePickupIcon: { width: 38, height: 38, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.amber },
  homePickupCopy: { flex: 1, minWidth: 0 },
  homePickupLabel: { color: colors.brown, fontSize: 9, lineHeight: 12, fontWeight: "900", letterSpacing: 0.9 },
  homePickupValue: { color: colors.ink, fontSize: 14, lineHeight: 19, fontWeight: "800", marginTop: 2 },
  changePickup: { color: colors.brownDark, fontSize: 12, fontWeight: "900" },
  serviceGrid: { flexDirection: "row", gap: 10, marginTop: 18 },
  quickService: { flex: 1, minHeight: 78, borderRadius: 14, alignItems: "center", justifyContent: "center", gap: 5, backgroundColor: colors.cream },
  quickServiceDisabled: { opacity: 0.48 },
  quickServiceIcon: { width: 42, height: 42, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.amber },
  quickServiceLabel: { color: colors.ink, fontSize: 13, fontWeight: "900" },
  sheetActions: { flexDirection: "row", gap: 10, marginTop: 14 },
  secondaryAction: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 8, borderRadius: 14, backgroundColor: colors.chip },
  secondaryActionText: { color: colors.ink, fontSize: 13, fontWeight: "800" },
});
