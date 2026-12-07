import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { colors } from "./theme";
import { useUiTone } from "./tone";

/** One label/value row, as used on quotes, receipts and account pages. */
export function Summary({ label, value }: { label: string; value: string }) {
  const provider = useUiTone() === "provider";
  return (
    <View style={[s.summary, provider && s.summaryProvider]}>
      <Text style={mutedText.muted}>{label}</Text>
      <Text style={s.summaryValue}>{value}</Text>
    </View>
  );
}

/** Small grey supporting text, shared by both modes. */
export const mutedText = StyleSheet.create({ muted: { color: colors.muted, fontSize: 12, lineHeight: 18 } });

const s = StyleSheet.create({
  summary: { flexDirection: "row", justifyContent: "space-between", gap: 20, paddingVertical: 13, borderBottomWidth: 1, borderBottomColor: "#DDE0DB" },
  summaryProvider: { gap: 18, paddingVertical: 14, borderBottomColor: "#D8D2C5" },
  summaryValue: { color: colors.ink, fontWeight: "900", flex: 1, textAlign: "right" },
});
