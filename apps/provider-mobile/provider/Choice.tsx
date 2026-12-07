import React from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import { Check, ChevronRight, ShieldCheck, UserRound } from "lucide-react-native";
import { ServiceType } from "@roadaid/shared";
import ServiceIcon from "../ServiceIcon";
import { mutedText } from "../ui";
import { colors } from "../ui/theme";
import { pageStyles } from "./PageShell";

/** Large selectable card for the account type and the service specialty. */
export function Choice({
  label,
  detail,
  selected,
  onPress,
}: {
  label: string;
  detail?: string;
  selected: boolean;
  onPress: () => void;
}) {
  return (
    <Pressable accessibilityRole="checkbox" accessibilityLabel={label} accessibilityState={{ checked: selected }} onPress={onPress} style={[s.choice, selected && s.selected]}>
      <View style={[s.choiceIcon, selected && s.choiceIconSelected]}>{Object.values(ServiceType).includes(label as ServiceType) ? <ServiceIcon service={label as ServiceType} size={25} /> : label === "Customer" ? <UserRound color={colors.ink} size={24} /> : <ShieldCheck color={colors.ink} size={24} />}</View>
      <View style={s.choiceCopy}>
        <Text style={pageStyles.choiceTitle}>
          {label[0] + label.slice(1).toLowerCase()}
        </Text>
        <Text style={mutedText.muted}>{detail ?? "Apply for separate Operations approval"}</Text>
      </View>
      <View style={[s.box, selected && s.checked]}>{selected ? <Check color={colors.white} size={16} strokeWidth={3} /> : <ChevronRight color="#8993A4" size={18} />}</View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  choice: { flexDirection: "row", gap: 13, alignItems: "center", padding: 13, borderWidth: 1, borderColor: "#C8C1B4", borderRadius: 14, backgroundColor: colors.white },
  selected: { borderColor: colors.amberDeep, backgroundColor: colors.cream },
  choiceIcon: { width: 48, height: 48, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: "#F0F2EE" },
  choiceIconSelected: { backgroundColor: colors.amber },
  choiceCopy: { flex: 1, minWidth: 0 },
  box: { width: 24, height: 24, borderWidth: 1, borderColor: "#8993A4", borderRadius: 7, alignItems: "center", justifyContent: "center" },
  checked: { backgroundColor: colors.amberDeep, borderColor: colors.amberDeep },
});
