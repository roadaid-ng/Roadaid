import React from "react";
import { StyleSheet, Text, TextInput, View } from "react-native";
import { colors } from "./theme";
import { useUiTone } from "./tone";

export function Field({ label, ...props }: React.ComponentProps<typeof TextInput> & { label: string }) {
  const provider = useUiTone() === "provider";
  return (
    <View style={s.field}>
      <Text style={[s.label, provider && s.labelProvider]}>{label}</Text>
      <TextInput {...props} accessibilityLabel={props.accessibilityLabel ?? label} style={[s.input, provider && s.inputProvider]} placeholderTextColor={provider ? "#718096" : "#778196"} />
    </View>
  );
}

const s = StyleSheet.create({
  field: { gap: 7 },
  label: { color: colors.slate, fontSize: 13, fontWeight: "700", letterSpacing: 0.2 },
  labelProvider: { color: colors.slate },
  input: {
    minHeight: 52,
    borderWidth: 1,
    borderColor: colors.border,
    borderRadius: 12,
    paddingHorizontal: 15,
    color: colors.ink,
    backgroundColor: colors.white,
    fontSize: 16,
  },
  inputProvider: { borderColor: colors.border },
});
