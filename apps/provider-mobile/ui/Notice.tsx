import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "./theme";
import { UiTone, useUiTone } from "./tone";

export function Notice({ title, body, warning }: { title: string; body: string; warning?: boolean }) {
  const n = noticeStyles(useUiTone());
  return (
    <View style={[n.notice, warning && n.warning]}>
      <Text style={n.noticeTitle}>{title}</Text>
      <Text style={n.noticeBody}>{body}</Text>
    </View>
  );
}

// Plain bordered cards; warnings get a warm tint. No coloured washes for ordinary information.
const customer = StyleSheet.create({
  notice: { backgroundColor: colors.white, borderRadius: 14, padding: 15, borderWidth: 1, borderColor: "#DADDD8", gap: 10 },
  warning: { backgroundColor: colors.cream, borderColor: "#F2D9A2", marginBottom: 18 },
  noticeTitle: { color: colors.ink, fontWeight: "800", fontSize: 15 },
  noticeBody: { color: colors.slate, lineHeight: 20, fontSize: 14 },
});
const provider = StyleSheet.create({
  notice: { backgroundColor: colors.white, borderRadius: 14, padding: 15, borderWidth: 1, borderColor: "#DADDD8", gap: 10 },
  warning: { backgroundColor: colors.cream, borderColor: "#F2D9A2" },
  noticeTitle: { color: colors.ink, fontWeight: "800", fontSize: 15 },
  noticeBody: { color: colors.slate, lineHeight: 20, fontSize: 14 },
});

/** Notice card styles, for lists that render tappable notice-style cards (notifications, job history). */
export const noticeStyles = (tone: UiTone) => (tone === "provider" ? provider : customer);
