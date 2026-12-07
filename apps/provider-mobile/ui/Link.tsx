import React from "react";
import { Pressable, StyleSheet, Text } from "react-native";
import { colors } from "./theme";

export function Link({ label, onPress }: { label: string; onPress: () => void }) {
  return (
    <Pressable accessibilityRole="button" accessibilityLabel={label} onPress={onPress} style={s.link}>
      <Text style={s.linkText}>{label}</Text>
    </Pressable>
  );
}

const s = StyleSheet.create({
  link: { minHeight: 44, alignItems: "center", justifyContent: "center" },
  linkText: { color: colors.ink, fontWeight: "700", fontSize: 15, textDecorationLine: "underline" },
});
