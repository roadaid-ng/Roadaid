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
  customer: { minHeight: 50, borderWidth: 1, borderColor: "#B7BDB5", borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, paddingHorizontal: 14 },
  customerText: { color: "#252A32", fontWeight: "900", fontSize: 14 },
  provider: { minHeight: 54, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#E8EBE6", marginTop: 4 },
  providerText: { color: colors.ink, fontSize: 15, fontWeight: "900" },
  disabled: disabledStyle,
});
