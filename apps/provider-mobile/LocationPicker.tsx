import React, { useEffect, useRef, useState } from "react";
import { ActivityIndicator, FlatList, Keyboard, KeyboardAvoidingView, Platform, Pressable, StatusBar, StyleSheet, Text, TextInput, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import MapView, { PROVIDER_GOOGLE, Region } from "react-native-maps";
import { ArrowLeft, Crosshair, MapPin, Search } from "lucide-react-native";
import * as Location from "expo-location";
import { resolveAddress } from "./address";
import { ABUJA_CENTER, ABUJA_SERVICE_AREA_ERROR, isWithinAbujaServiceArea } from "@roadaid/shared";

type Point = { lat: number; lng: number; address: string; placeId?: string | null };
type Suggestion = { placeId: string; description: string; primaryText: string; secondaryText: string };

export default function LocationPicker({ title, initial, token, apiRequest, onConfirm, onCancel }: {
  title: string;
  initial: Point;
  token: string;
  apiRequest: <T>(path: string, options?: RequestInit, token?: string) => Promise<T>;
  onConfirm: (point: Point) => void;
  onCancel: () => void;
}) {
  const isPickup = title === "Confirm pickup";
  const map = useRef<MapView>(null);
  const searchSequence = useRef(0);
  const reverseSequence = useRef(0);
  const mapGestureActive = useRef(false);
  const safeInitial = isWithinAbujaServiceArea(initial)
    ? initial
    : { lat: ABUJA_CENTER.latitude, lng: ABUJA_CENTER.longitude, address: "Abuja, Nigeria" };
  const [point, setPoint] = useState(safeInitial);
  const [query, setQuery] = useState(safeInitial.address);
  const [suggestions, setSuggestions] = useState<Suggestion[]>([]);
  const [searchFocused, setSearchFocused] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  useEffect(() => {
    const clean = query.trim();
    if (!searchFocused || clean.length < 3 || clean === point.address) { setSuggestions([]); return; }
    const sequence = ++searchSequence.current;
    const timer = setTimeout(() => {
      setLoading(true);
      apiRequest<Suggestion[]>("/maps/autocomplete", {
        method: "POST",
        body: JSON.stringify({ input: clean, location: { lat: point.lat, lng: point.lng } }),
      }, token).then((items) => {
        if (sequence === searchSequence.current) setSuggestions(items);
      }).catch((reason) => {
        if (sequence === searchSequence.current) setError(reason instanceof Error ? reason.message : "Location search is unavailable");
      }).finally(() => {
        if (sequence === searchSequence.current) setLoading(false);
      });
    }, 350);
    return () => clearTimeout(timer);
  }, [query, point.address, point.lat, point.lng, searchFocused, token]);

  async function choose(item: Suggestion) {
    setLoading(true); setError("");
    try {
      const selected = await apiRequest<Point>("/maps/place", { method: "POST", body: JSON.stringify({ placeId: item.placeId }) }, token);
      setPoint(selected); setQuery(selected.address); setSuggestions([]);
      setSearchFocused(false); Keyboard.dismiss();
      map.current?.animateToRegion(region(selected), 350);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Could not load that location"); }
    finally { setLoading(false); }
  }

  async function reverse(next: { lat: number; lng: number }) {
    if (!isWithinAbujaServiceArea(next)) {
      setError(ABUJA_SERVICE_AREA_ERROR);
      map.current?.animateToRegion(region(point), 250);
      return;
    }
    const sequence = ++reverseSequence.current;
    setLoading(true); setError("");
    setSuggestions([]); setSearchFocused(false); Keyboard.dismiss();
    setPoint({ ...next, address: "Finding this address…" });
    try {
      const resolved = await resolveAddress(next, () => apiRequest<Point>("/maps/reverse", { method: "POST", body: JSON.stringify(next) }, token));
      if (sequence === reverseSequence.current) { setPoint(resolved); setQuery(resolved.address); }
    } finally {
      if (sequence === reverseSequence.current) setLoading(false);
    }
  }

  async function useGps() {
    setLoading(true); setError("");
    try {
      const permission = await Location.requestForegroundPermissionsAsync();
      if (!permission.granted) throw new Error("Enable precise location in phone settings, then try again.");
      const current = await Location.getCurrentPositionAsync({ accuracy: Location.Accuracy.High });
      const next = { lat: current.coords.latitude, lng: current.coords.longitude };
      if (!isWithinAbujaServiceArea(next)) throw new Error(ABUJA_SERVICE_AREA_ERROR);
      map.current?.animateToRegion(region(next), 350);
      await reverse(next);
    } catch (reason) { setError(reason instanceof Error ? reason.message : "Current location is unavailable"); }
    finally { setLoading(false); }
  }

  return (
    <SafeAreaView style={styles.safe}>
      <StatusBar barStyle="dark-content" />
      <MapView provider={PROVIDER_GOOGLE} userInterfaceStyle="light"
        ref={map}
        style={StyleSheet.absoluteFill}
        initialRegion={region(point)}
        // Always set both: on iPhone a missing maximum is sent as 0, and Google Maps crashes when it is below the minimum.
        minZoomLevel={10}
        maxZoomLevel={21}
        loadingEnabled
        loadingBackgroundColor="#E9ECE8"
        loadingIndicatorColor="#D38A1C"
        toolbarEnabled={false}
        showsUserLocation
        showsMyLocationButton={false}
        onPanDrag={() => {
          mapGestureActive.current = true;
          setSuggestions([]); setSearchFocused(false); Keyboard.dismiss();
          setError("");
        }}
        onRegionChangeComplete={(next, details) => {
          // iPhones also report the map's own starting position here; only a move made by hand changes the address.
          if (Platform.OS === "ios") {
            if (!details.isGesture) return;
            mapGestureActive.current = true;
          }
          const center = { lat: next.latitude, lng: next.longitude };
          if (!isWithinAbujaServiceArea(center)) {
            setError(ABUJA_SERVICE_AREA_ERROR);
            map.current?.animateToRegion(region(point), 250);
            mapGestureActive.current = false;
            return;
          }
          if (mapGestureActive.current) void reverse(center);
          mapGestureActive.current = false;
        }}
      />
      <View pointerEvents="none" style={styles.centerPin}>
        <View style={styles.centerPinBubble}><MapPin color="#191D23" fill="#F4AE3E" size={25} /></View>
        <View style={styles.centerPinTip} />
        <View style={styles.centerPinShadow} />
      </View>
      <KeyboardAvoidingView behavior={Platform.OS === "ios" ? "padding" : undefined} style={styles.overlay} pointerEvents="box-none">
        <View style={styles.top}>
          <Pressable accessibilityRole="button" accessibilityLabel="Go back" onPress={onCancel} style={styles.iconButton}><ArrowLeft color="#191D23" size={23} /></Pressable>
          <View style={styles.searchBox}><Search color="#59636F" size={20} /><TextInput accessibilityLabel={`${title} search`} selectTextOnFocus value={query} onFocus={() => setSearchFocused(true)} onChangeText={(value) => { setQuery(value); setSearchFocused(true); }} placeholder="Search street, landmark or business" placeholderTextColor="#737C87" style={styles.input} returnKeyType="search" />{loading ? <ActivityIndicator color="#191D23" /> : null}</View>
        </View>
        {searchFocused && suggestions.length ? <FlatList keyboardShouldPersistTaps="handled" data={suggestions} keyExtractor={(item) => item.placeId} style={styles.suggestions} renderItem={({ item }) => <Pressable onPress={() => void choose(item)} style={styles.suggestion}><MapPin color="#83520F" size={20} /><View style={styles.suggestionCopy}><Text style={styles.primary}>{item.primaryText}</Text><Text style={styles.secondary} numberOfLines={2}>{item.secondaryText}</Text></View></Pressable>} /> : null}
        {error ? <View accessibilityLiveRegion="polite" style={styles.error}><Text style={styles.errorText}>{error}</Text></View> : null}
        <View style={styles.bottom}>
          <Pressable accessibilityRole="button" accessibilityLabel="Use current GPS location" onPress={() => void useGps()} style={styles.gps}><Crosshair color="#191D23" size={21} /><Text style={styles.gpsText}>Use current location</Text></Pressable>
          <View style={styles.confirmCard}><Text style={styles.title}>{title}</Text><Text style={styles.address} numberOfLines={2}>{point.address || (isPickup ? "Move the map to the exact roadside location" : "Search an address or move the map to the destination")}</Text><Text style={styles.hint}>{isPickup ? "Move the map until the pin is exactly where the responder should meet you." : "Move the map until the pin is exactly where the vehicle should be taken."}</Text><Pressable accessibilityRole="button" accessibilityLabel={isPickup ? "Confirm pickup point" : "Confirm destination"} disabled={!point.address || loading || !isWithinAbujaServiceArea(point)} onPress={() => onConfirm(point)} style={[styles.confirm, (!point.address || loading || !isWithinAbujaServiceArea(point)) && styles.disabled]}><Text style={styles.confirmText}>{isPickup ? "Confirm pickup point" : "Confirm destination"}</Text></Pressable></View>
        </View>
      </KeyboardAvoidingView>
    </SafeAreaView>
  );
}

function region(point: { lat: number; lng: number }): Region {
  return { latitude: point.lat, longitude: point.lng, latitudeDelta: 0.025, longitudeDelta: 0.025 };
}

const styles = StyleSheet.create({
  safe: { flex: 1, backgroundColor: "#E9ECE8" }, overlay: { flex: 1, justifyContent: "space-between" },
  top: { flexDirection: "row", gap: 10, padding: 14, alignItems: "center" },
  iconButton: { width: 50, height: 50, borderRadius: 15, backgroundColor: "#FFFFFF", alignItems: "center", justifyContent: "center", elevation: 5 },
  searchBox: { flex: 1, minHeight: 52, flexDirection: "row", alignItems: "center", gap: 9, paddingHorizontal: 14, borderRadius: 15, backgroundColor: "#FFFFFF", elevation: 5 },
  input: { flex: 1, minHeight: 50, color: "#191D23", fontSize: 16 },
  suggestions: { position: "absolute", top: 74, left: 74, right: 14, maxHeight: 260, borderRadius: 15, backgroundColor: "#FFFFFF", elevation: 7 },
  suggestion: { minHeight: 64, flexDirection: "row", alignItems: "center", gap: 12, paddingHorizontal: 14, paddingVertical: 10, borderBottomWidth: StyleSheet.hairlineWidth, borderBottomColor: "#DDE0DB" },
  suggestionCopy: { flex: 1, minWidth: 0 }, primary: { color: "#191D23", fontWeight: "800", fontSize: 15 }, secondary: { color: "#59636F", fontSize: 12, lineHeight: 17, marginTop: 2 },
  error: { marginHorizontal: 14, marginTop: 68, borderRadius: 12, backgroundColor: "#FFF0CC", padding: 12 }, errorText: { color: "#5E3A0B", fontWeight: "700" },
  centerPin: { position: "absolute", left: "50%", top: "50%", width: 48, height: 66, marginLeft: -24, marginTop: -55, alignItems: "center" },
  centerPinBubble: { width: 48, height: 48, borderRadius: 24, backgroundColor: "#F4AE3E", borderWidth: 3, borderColor: "#FFFFFF", alignItems: "center", justifyContent: "center", elevation: 8 },
  centerPinTip: { width: 0, height: 0, marginTop: -3, borderLeftWidth: 7, borderRightWidth: 7, borderTopWidth: 12, borderLeftColor: "transparent", borderRightColor: "transparent", borderTopColor: "#F4AE3E" },
  centerPinShadow: { width: 22, height: 7, marginTop: 2, borderRadius: 11, backgroundColor: "rgba(25,29,35,0.22)" },
  bottom: { position: "absolute", left: 0, right: 0, bottom: 0, gap: 10, padding: 14 }, gps: { alignSelf: "flex-end", minHeight: 48, flexDirection: "row", alignItems: "center", gap: 8, paddingHorizontal: 15, borderRadius: 14, backgroundColor: "#FFFFFF", elevation: 5 }, gpsText: { color: "#191D23", fontWeight: "800" },
  confirmCard: { flexShrink: 0, borderRadius: 22, backgroundColor: "#F9FAF8", padding: 18, elevation: 10 }, title: { color: "#191D23", fontSize: 22, fontWeight: "900" }, address: { color: "#263247", fontSize: 16, lineHeight: 22, fontWeight: "700", marginTop: 8 }, hint: { color: "#667185", fontSize: 12, marginTop: 5 },
  confirm: { minHeight: 54, alignItems: "center", justifyContent: "center", borderRadius: 14, backgroundColor: "#F4AE3E", marginTop: 15 }, confirmText: { color: "#191D23", fontWeight: "900", fontSize: 15 }, disabled: { opacity: 0.45 },
});
