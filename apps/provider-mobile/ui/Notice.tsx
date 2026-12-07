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

const customer = StyleSheet.create({
  notice: { backgroundColor: "#E7EFEA", borderRadius: 14, padding: 15 },
  warning: { backgroundColor: colors.cream, marginBottom: 18 },
  noticeTitle: { color: colors.ink, fontWeight: "900" },
  noticeBody: { color: "#4F5964", marginTop: 5, lineHeight: 19 },
});
const provider = StyleSheet.create({
  notice: { backgroundColor: "#E5EDF3", borderRadius: 14, padding: 15 },
  warning: { backgroundColor: "#FFEBC1" },
  noticeTitle: { color: colors.ink, fontWeight: "900" },
  noticeBody: { color: "#4F5C70", marginTop: 5, lineHeight: 19 },
});

/** Notice card styles, for lists that render tappable notice-style cards (notifications, job history). */
export const noticeStyles = (tone: UiTone) => (tone === "provider" ? provider : customer);
