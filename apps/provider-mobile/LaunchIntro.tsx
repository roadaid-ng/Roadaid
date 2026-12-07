import { useEffect, useRef, useState } from "react";
import { AccessibilityInfo, Animated, Easing, Image, StatusBar, StyleSheet, Text, View } from "react-native";
import { APP_TAGLINE } from "@roadaid/shared";

const MIN_INTRO_MS = 1700;

/**
 * Animated launch screen shown over the app while the saved session is restored: the shield springs in,
 * then the RoadAid name and slogan rise into place and a road line draws underneath. It starts from the
 * same dark background and centred shield as the native splash, so the hand-over is seamless.
 */
export function LaunchIntro({ ready, onDone }: { ready: boolean; onDone: () => void }) {
  const logo = useRef(new Animated.Value(0)).current;
  const name = useRef(new Animated.Value(0)).current;
  const slogan = useRef(new Animated.Value(0)).current;
  const road = useRef(new Animated.Value(0)).current;
  const exit = useRef(new Animated.Value(1)).current;
  const [played, setPlayed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const started = Date.now();
    void AccessibilityInfo.isReduceMotionEnabled().then((reduced) => {
      if (cancelled) return;
      if (reduced) {
        [logo, name, slogan, road].forEach((value) => value.setValue(1));
        setPlayed(true);
        return;
      }
      Animated.sequence([
        Animated.spring(logo, { toValue: 1, friction: 6, tension: 70, useNativeDriver: true }),
        Animated.stagger(140, [
          Animated.timing(name, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(slogan, { toValue: 1, duration: 360, easing: Easing.out(Easing.cubic), useNativeDriver: true }),
          Animated.timing(road, { toValue: 1, duration: 520, easing: Easing.inOut(Easing.quad), useNativeDriver: true }),
        ]),
      ]).start(() => {
        const wait = Math.max(0, MIN_INTRO_MS - (Date.now() - started));
        setTimeout(() => !cancelled && setPlayed(true), wait);
      });
    });
    return () => {
      cancelled = true;
    };
  }, [logo, name, slogan, road]);

  useEffect(() => {
    if (!played || !ready) return;
    Animated.timing(exit, { toValue: 0, duration: 280, easing: Easing.in(Easing.quad), useNativeDriver: true }).start(() => onDone());
  }, [played, ready, exit, onDone]);

  const rise = (value: Animated.Value) => ({
    opacity: value,
    transform: [{ translateY: value.interpolate({ inputRange: [0, 1], outputRange: [18, 0] }) }],
  });

  return (
    <Animated.View style={[styles.screen, { opacity: exit }]} accessibilityLabel="RoadAid is starting" accessible>
      <StatusBar barStyle="light-content" />
      <Animated.View style={{ opacity: logo.interpolate({ inputRange: [0, 0.4, 1], outputRange: [0.6, 1, 1] }), transform: [{ scale: logo.interpolate({ inputRange: [0, 1], outputRange: [0.72, 1] }) }] }}>
        <Image source={require("./assets/roadaid-mark.png")} style={styles.logo} resizeMode="contain" />
      </Animated.View>
      <Animated.Text style={[styles.name, rise(name)]}>ROADAID</Animated.Text>
      <Animated.View style={rise(slogan)}>
        <Text style={styles.slogan}>{APP_TAGLINE}</Text>
      </Animated.View>
      <View style={styles.roadTrack}>
        <Animated.View style={[styles.road, { transform: [{ scaleX: road }] }]} />
      </View>
    </Animated.View>
  );
}

const styles = StyleSheet.create({
  screen: { position: "absolute", top: 0, right: 0, bottom: 0, left: 0, zIndex: 100, elevation: 100, backgroundColor: "#191D23", alignItems: "center", justifyContent: "center", paddingHorizontal: 32 },
  logo: { width: 160, height: 160 },
  name: { marginTop: 26, color: "#FFFFFF", fontSize: 44, fontWeight: "900", letterSpacing: 8 },
  slogan: { marginTop: 10, color: "#F4AE3E", fontSize: 14, fontWeight: "900", letterSpacing: 4.5 },
  roadTrack: { marginTop: 28, width: 120, height: 4, borderRadius: 2, overflow: "hidden", backgroundColor: "rgba(244, 174, 62, 0.18)" },
  road: { width: 120, height: 4, borderRadius: 2, backgroundColor: "#F4AE3E" },
});
