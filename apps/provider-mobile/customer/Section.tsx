import React from "react";
import { Image, Pressable, StyleSheet, Text, View } from "react-native";
import { ChevronLeft } from "lucide-react-native";
import { colors } from "../ui/theme";

/** Dark brand header above the scrolling customer pages; doubles as the back button. */
export function Header({ onPress }: { onPress?: () => void }) {
  return (
    <Pressable disabled={!onPress} onPress={onPress} style={s.header}>
      {onPress ? <View style={s.headerBack}><ChevronLeft color={colors.white} size={23} /></View> : <Image source={require("../assets/roadaid-mark.png")} style={s.logo} resizeMode="contain" accessibilityIgnoresInvertColors />}
      <View>
        <Text style={s.brand}>RoadAid</Text>
        <Text style={s.tagline}>BUILT FOR CERTAINTY</Text>
      </View>
    </Pressable>
  );
}

/** Page title, intro and form column for one customer page. */
export function Section({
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

const s = StyleSheet.create({
  header: { height: 72, paddingHorizontal: 20, flexDirection: "row", alignItems: "center", gap: 12, borderBottomWidth: 1, borderBottomColor: "#363B44" },
  logo: { width: 44, height: 44 },
  headerBack: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#2A3039" },
  brand: { color: colors.white, fontSize: 18, fontWeight: "900" },
  tagline: { color: colors.amber, fontSize: 9, fontWeight: "900", letterSpacing: 1.4 },
  section: { flex: 1, width: "100%", maxWidth: 620, alignSelf: "center", justifyContent: "flex-start" },
  sectionHeading: { flexDirection: "row", alignItems: "center", gap: 14 },
  sectionIcon: { width: 58, height: 58, borderRadius: 18, alignItems: "center", justifyContent: "center", backgroundColor: colors.amber },
  sectionCopy: { flex: 1, minWidth: 0 },
  title: { color: colors.ink, fontSize: 31, lineHeight: 37, fontWeight: "900", letterSpacing: -0.7 },
  intro: { color: "#5D6673", fontSize: 16, lineHeight: 23, marginTop: 10 },
  form: { marginTop: 26, gap: 15 },
});
