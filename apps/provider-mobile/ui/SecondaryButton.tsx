import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { disabledStyle } from "./Button";
import { colors } from "./theme";
import { useUiTone } from "./tone";

/** Outlined on customer screens, a filled grey button on provider screens. */
export function SecondaryButton({ label, onPress, disabled }: { label: string; onPress: () => void; disabled?: boolean }) {
  const provider = useUiTone() === "provider";
  return (
    <Pressable accessibilityRole="button" onPress={onPress} disabled={disabled} style={[provider ? s.provider : s.customer, disabled && s.disabled]}>
      <Text style={provider ? s.providerText : s.customerText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  customer: { minHeight: 50, borderWidth: 1, borderColor: colors.border, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, paddingHorizontal: 14 },
  customerText: { color: colors.ink, fontWeight: "700", fontSize: 15 },
  provider: { minHeight: 52, borderWidth: 1, borderColor: colors.border, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, marginTop: 4 },
  providerText: { color: colors.ink, fontSize: 15, fontWeight: "700" },
  disabled: disabledStyle,
});
