import { StyleSheet } from "react-native";
import { colors } from "../ui/theme";

/** Grey pill actions: the command center's bottom nav and the customer-rating buttons. */
export const navStyles = StyleSheet.create({
  providerNavAction: { flex: 1, minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 7, borderRadius: 14, backgroundColor: colors.chip },
  providerNavText: { color: colors.ink, fontSize: 12, fontWeight: "800" },
});
