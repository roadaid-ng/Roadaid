import { StyleSheet } from "react-native";
import { BOTTOM_INSET, colors } from "../ui/theme";

/** Full-screen map chrome and bottom sheet shared by the customer home and active-trip screens. */
export const mapStyles = StyleSheet.create({
  mapShell: { flex: 1, backgroundColor: colors.mapBackground },
  mapChrome: { position: "absolute", top: 0, left: 0, right: 0, paddingHorizontal: 16 },
  floatingBar: { minHeight: 52, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10 },
  compactLogo: { width: 30, height: 30 },
  compactBrandName: { color: colors.white, fontSize: 15, lineHeight: 17, fontWeight: "900" },
  roundAction: { width: 44, height: 44, borderRadius: 14, alignItems: "center", justifyContent: "center", backgroundColor: colors.white, shadowColor: "#000", shadowOffset: { width: 0, height: 4 }, shadowOpacity: 0.16, shadowRadius: 10, elevation: 5 },
  bottomSafe: { position: "absolute", left: 0, right: 0, bottom: 0, justifyContent: "flex-end" },
  mapBottomInset: {},
  rideSheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingHorizontal: 20, paddingTop: 10, paddingBottom: 12 + BOTTOM_INSET, shadowColor: "#000", shadowOffset: { width: 0, height: -5 }, shadowOpacity: 0.14, shadowRadius: 18, elevation: 16 },
  sheetScrollContent: { paddingBottom: 4 },
  sheetHandle: { width: 42, height: 5, borderRadius: 3, backgroundColor: "#C8CCC6", alignSelf: "center", marginBottom: 15 },
  sheetTitle: { color: colors.ink, fontSize: 22, lineHeight: 27, fontWeight: "900", letterSpacing: -0.5 },
  sheetIntro: { color: colors.slate, fontSize: 14, lineHeight: 20, marginTop: 5 },
});

/** Responder identity row shared by the active-trip sheet and the tracking card in request history. */
export const responderStyles = StyleSheet.create({
  responderName: { color: colors.ink, fontSize: 16, fontWeight: "900" },
  responderRole: { color: "#5D6673", fontSize: 13, marginTop: 3 },
  callButton: {
    width: 48,
    height: 48,
    borderRadius: 24,
    borderWidth: 1,
    borderColor: "#D8D2C5",
    alignItems: "center",
    justifyContent: "center",
  },
});
