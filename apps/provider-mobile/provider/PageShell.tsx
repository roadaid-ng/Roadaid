import React from "react";
import { Image, KeyboardAvoidingView, Platform, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { colors } from "../ui/theme";
import type { Step } from "./types";

/** Dark header and scrolling page used by sign-in, onboarding and the provider account page. */
export function PageShell({ children }: React.PropsWithChildren) {
  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <SafeAreaView style={s.safe} edges={["top", "right", "bottom", "left"]}>
      <StatusBar barStyle="light-content" />
      <View style={s.header}>
        <Image source={require("../assets/roadaid-mark.png")} style={s.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
        <View>
          <Text style={s.brand}>RoadAid</Text>
          <Text style={s.tagline}>BUILT FOR CERTAINTY</Text>
        </View>
      </View>
      {/* iPhone: the ScrollView makes room for the keyboard itself; doing both leaves a large empty gap. */}
      <KeyboardAvoidingView style={s.content} behavior={Platform.OS === "ios" ? undefined : "height"}>
        <ScrollView
          contentContainerStyle={s.page}
          keyboardShouldPersistTaps="handled"
          keyboardDismissMode={Platform.OS === "ios" ? "interactive" : "on-drag"}
          automaticallyAdjustKeyboardInsets={Platform.OS === "ios"}
          contentInsetAdjustmentBehavior="automatic"
        >
        {children}
        </ScrollView>
      </KeyboardAvoidingView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const SEQUENCE: Step[] = ["profile", "services", "documents", "review"];

/** "Provider verification 2 / 4" strip, shown only on the four onboarding steps. */
export function VerificationProgress({ step }: { step: Step }) {
  const position = SEQUENCE.indexOf(step) + 1;
  if (position <= 0) return null;
  return (
    <View style={s.progress}>
      <View style={s.progressHeading}><Text style={s.progressTitle}>Responder verification</Text><Text style={s.progressCount}>{position} / 4</Text></View>
      <View style={s.progressSegments}>{SEQUENCE.map((item, index) => <View key={item} style={[s.progressSegment, index < position && s.progressSegmentActive]} />)}</View>
    </View>
  );
}

/** Title, intro and form column for one provider page. */
export function Screen({
  title,
  intro,
  children,
}: React.PropsWithChildren<{ title: string; intro: string }>) {
  return (
    <View style={s.screen}>
      <Text style={s.title}>{title}</Text>
      <Text style={s.intro}>{intro}</Text>
      <View style={s.form}>{children}</View>
    </View>
  );
}

/** Layout helpers shared by the provider pages. */
export const pageStyles = StyleSheet.create({
  section: { color: "#677286", fontSize: 11, fontWeight: "900", letterSpacing: 1.2, marginTop: 10 },
  row: { flexDirection: "row", gap: 12 },
  flex: { flex: 1 },
  choiceTitle: { color: colors.ink, fontWeight: "900", fontSize: 15 },
});

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.ink },
  content: { flex: 1 },
  header: { height: 72, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: "#363B44" },
  logo: { width: 44, height: 44 },
  brand: { color: colors.white, fontSize: 17, fontWeight: "900" },
  tagline: { color: colors.amber, fontSize: 9, fontWeight: "900", letterSpacing: 1.4 },
  page: { flexGrow: 1, backgroundColor: colors.page, paddingHorizontal: 20, paddingTop: 16, paddingBottom: 56 },
  screen: { flex: 1, justifyContent: "flex-start", maxWidth: 620, width: "100%", alignSelf: "center" },
  title: { color: colors.ink, fontSize: 30, lineHeight: 36, fontWeight: "900", letterSpacing: -0.7 },
  intro: { color: "#566277", fontSize: 16, lineHeight: 23, marginTop: 10 },
  form: { marginTop: 24, gap: 14 },
  progress: { maxWidth: 620, width: "100%", alignSelf: "center", marginBottom: 22, padding: 15, borderRadius: 16, backgroundColor: colors.white },
  progressHeading: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  progressTitle: { color: colors.ink, fontSize: 13, fontWeight: "900" },
  progressCount: { color: colors.brownDark, fontSize: 12, fontWeight: "900", fontVariant: ["tabular-nums"] },
  progressSegments: { flexDirection: "row", gap: 6, marginTop: 11 },
  progressSegment: { flex: 1, height: 5, borderRadius: 3, backgroundColor: "#E2E5E0" },
  progressSegmentActive: { backgroundColor: colors.amberDeep },
});
