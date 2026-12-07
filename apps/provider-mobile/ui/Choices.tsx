import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { colors } from "./theme";

/** IN_1_HOUR → "In 1 hour", SOMEONE_ELSE → "Someone else". */
export const choiceLabel = (value: string) => { const words = value.replaceAll("_", " ").toLowerCase(); return words.charAt(0).toUpperCase() + words.slice(1); };

/** Single-select chips for enum values. */
export function Choices({ values, value, onChange }: { values: string[]; value: string; onChange: (v: string) => void }) {
  return (
    <View style={s.choices}>
      {values.map((item) => (
        <Pressable
          key={item}
          accessibilityRole="radio"
          accessibilityLabel={choiceLabel(item)}
          accessibilityState={{ selected: item === value }}
          onPress={() => onChange(item)}
          style={[s.choice, item === value && s.choiceActive]}
        >
          <Text style={[s.choiceText, item === value && s.choiceTextActive]}>{choiceLabel(item)}</Text>
        </Pressable>
      ))}
    </View>
  );
}

const s = StyleSheet.create({
  choices: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  choice: { minHeight: 48, flexGrow: 1, paddingHorizontal: 16, borderWidth: 1, borderColor: colors.border, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.white },
  choiceActive: { backgroundColor: colors.ink, borderColor: colors.ink },
  choiceText: { color: colors.ink, fontWeight: "700", fontSize: 15 },
  choiceTextActive: { color: colors.white },
});
