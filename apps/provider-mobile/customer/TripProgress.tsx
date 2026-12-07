import React, { useEffect, useRef, useState } from "react";
import { Animated, Easing, StyleSheet, Text, View } from "react-native";
import { colors } from "../ui/theme";

const TRIP_STEPS = [["ASSIGNED", "Assigned"], ["EN_ROUTE", "On the way"], ["ARRIVED", "Arrived"], ["IN_PROGRESS", "In service"]] as const;

/** Four-segment status strip, like the trip progress bar in ride-hailing apps (SPEC §12.1). */
export function TripProgress({ status }: { status: string }) {
  const current = TRIP_STEPS.findIndex(([value]) => value === status);
  return (
    <View accessible accessibilityLabel={`Trip progress: ${TRIP_STEPS[Math.max(0, current)][1]}`} style={s.tripProgress}>
      <View style={s.tripProgressBars}>{TRIP_STEPS.map(([value], index) => <View key={value} style={[s.tripProgressBar, index <= current && s.tripProgressBarDone]} />)}</View>
      <View style={s.tripProgressBars}>{TRIP_STEPS.map(([value, label], index) => <Text key={value} style={[s.tripProgressLabel, index === current && s.tripProgressLabelCurrent]} numberOfLines={1}>{label}</Text>)}</View>
    </View>
  );
}

/** Indeterminate bar shown while RoadAid looks for a responder. */
export function SearchingBar() {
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

const s = StyleSheet.create({
  tripProgress: { marginTop: 14, gap: 6 },
  tripProgressBars: { flexDirection: "row", gap: 6 },
  tripProgressBar: { flex: 1, height: 4, borderRadius: 2, backgroundColor: "#E1E4DE" },
  tripProgressBarDone: { backgroundColor: colors.amberDeep },
  tripProgressLabel: { flex: 1, color: "#8A919C", fontSize: 11, fontWeight: "600" },
  tripProgressLabelCurrent: { color: colors.ink, fontWeight: "800" },
  searchingTrack: { height: 4, borderRadius: 2, backgroundColor: "#F1E4CF", overflow: "hidden", marginTop: 14 },
  searchingFill: { height: 4, borderRadius: 2, backgroundColor: colors.amberDeep },
});
