import React from "react";
import { ActivityIndicator, Pressable, StyleSheet, Text } from "react-native";
import { colors } from "./theme";
import { useUiTone } from "./tone";

export function Button({ label, onPress, busy, disabled }: { label: string; onPress: () => void; busy?: boolean; disabled?: boolean }) {
  const provider = useUiTone() === "provider";
  return (
    <Pressable
      accessibilityRole="button"
      accessibilityLabel={label}
      accessibilityState={{ disabled: Boolean(busy || disabled), busy: Boolean(busy) }}
      onPress={onPress}
      disabled={busy || disabled}
      style={[s.button, provider && s.buttonProvider, (busy || disabled) && s.disabled]}
    >
      {busy ? <ActivityIndicator color={colors.ink} /> : <Text style={s.buttonText}>{label}</Text>}
    </Pressable>
  );
}

export const disabledStyle = { opacity: 0.45 };

const s = StyleSheet.create({
  button: { minHeight: 56, backgroundColor: colors.amber, borderRadius: 14, alignItems: "center", justifyContent: "center", paddingHorizontal: 16 },
  buttonProvider: { marginTop: 4 },
  disabled: disabledStyle,
  buttonText: { color: colors.ink, textAlign: "center", fontWeight: "800", fontSize: 17 },
});
