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
export const mutedText = StyleSheet.create({ muted: { color: colors.muted, fontSize: 14, lineHeight: 20 } });

const s = StyleSheet.create({
  summary: { flexDirection: "row", justifyContent: "space-between", gap: 20, paddingVertical: 12, borderBottomWidth: 1, borderBottomColor: colors.line },
  summaryProvider: { gap: 18, paddingVertical: 13, borderBottomColor: colors.line },
  summaryValue: { color: colors.ink, fontWeight: "700", fontSize: 15, flex: 1, textAlign: "right", fontVariant: ["tabular-nums"] },
});
