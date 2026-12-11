import React from "react";
import { Modal, Pressable, ScrollView, StyleSheet, Text, useWindowDimensions, View } from "react-native";
import { Clock, X } from "lucide-react-native";
import { SERVICE_GUIDES, ServiceType } from "@roadaid/shared";
import ServiceIcon from "../ServiceIcon";
import { Button } from "../ui";
import { BOTTOM_INSET, colors } from "../ui/theme";

const REQUEST_LABEL: Record<ServiceType, string> = {
  [ServiceType.FUEL]: "Request fuel delivery",
  [ServiceType.TOWING]: "Request towing",
  [ServiceType.LOCKOUT]: "Request lockout help",
};

/**
 * "Learn more" about one service (client copy in packages/shared, 11 Dec 2026). The request button does what
 * tapping the service row does; it is hidden while the pickup is not found yet.
 */
export function ServiceGuideSheet({ service, canRequest, onRequest, onClose }: {
  service: ServiceType | null;
  canRequest: boolean;
  onRequest: (service: ServiceType) => void;
  onClose: () => void;
}) {
  const { height } = useWindowDimensions();
  if (!service) return null;
  const guide = SERVICE_GUIDES[service];
  return (
    <Modal visible transparent animationType="slide" statusBarTranslucent onRequestClose={onClose}>
      <View style={s.backdrop}>
        <Pressable style={StyleSheet.absoluteFill} accessibilityLabel="Close" onPress={onClose} />
        <View accessibilityViewIsModal style={[s.sheet, { maxHeight: Math.round(height * 0.9) }]}>
          <View style={s.handle} />
          <View style={s.head}>
            <View style={s.tile}><ServiceIcon service={service} size={26} color={colors.white} /></View>
            <Text accessibilityRole="header" style={s.title}>{guide.name}</Text>
            <Pressable accessibilityRole="button" accessibilityLabel="Close" onPress={onClose} hitSlop={6} style={s.close}><X color={colors.ink} size={20} /></Pressable>
          </View>
          <ScrollView style={{ flexShrink: 1 }} contentContainerStyle={s.body} showsVerticalScrollIndicator={false}>
            <View style={s.chip}><Clock color="#5A3A00" size={15} /><Text style={s.chipText}>Average arrival: {guide.averageArrival}</Text></View>
            <Text style={s.label}>HOW IT WORKS</Text>
            {guide.steps.map((step, index) => (
              <View key={step} style={s.step}>
                <View style={s.stepNumber}><Text style={s.stepNumberText}>{index + 1}</Text></View>
                <Text style={s.stepText}>{step}</Text>
              </View>
            ))}
            <View style={s.divider} />
            <Text style={s.label}>COST</Text>
            <Text style={s.value}>{guide.cost}</Text>
            <Text style={s.label}>HAVE READY</Text>
            <Text style={s.value}>{guide.haveReady}</Text>
            <Text style={s.label}>GOOD TO KNOW</Text>
            <Text style={s.value}>{guide.goodToKnow}</Text>
          </ScrollView>
          {canRequest ? <View style={s.footer}><Button label={REQUEST_LABEL[service]} onPress={() => { onClose(); onRequest(service); }} /></View> : null}
        </View>
      </View>
    </Modal>
  );
}

const s = StyleSheet.create({
  backdrop: { flex: 1, justifyContent: "flex-end", backgroundColor: "rgba(15,17,20,0.48)" },
  sheet: { backgroundColor: colors.surface, borderTopLeftRadius: 24, borderTopRightRadius: 24, paddingTop: 10, paddingHorizontal: 20, paddingBottom: 12 + BOTTOM_INSET },
  handle: { alignSelf: "center", width: 44, height: 5, borderRadius: 3, backgroundColor: "#CFD3CC", marginBottom: 14 },
  head: { flexDirection: "row", alignItems: "center", gap: 12 },
  tile: { width: 46, height: 46, borderRadius: 11, alignItems: "center", justifyContent: "center", backgroundColor: colors.ink },
  title: { flex: 1, color: colors.ink, fontSize: 22, lineHeight: 28, fontWeight: "900" },
  close: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: "#ECEEE9" },
  body: { paddingBottom: 8 },
  chip: { flexDirection: "row", alignItems: "center", gap: 6, alignSelf: "flex-start", marginTop: 14, paddingHorizontal: 12, paddingVertical: 6, borderRadius: 16, backgroundColor: "#FFF0D0" },
  chipText: { color: "#5A3A00", fontSize: 13, fontWeight: "800" },
  label: { color: colors.slate, fontSize: 12, fontWeight: "900", letterSpacing: 1.2, marginTop: 18, marginBottom: 6 },
  step: { flexDirection: "row", gap: 10, marginBottom: 9 },
  stepNumber: { width: 22, height: 22, borderRadius: 11, marginTop: 1, alignItems: "center", justifyContent: "center", backgroundColor: colors.ink },
  stepNumberText: { color: colors.amber, fontSize: 12, fontWeight: "900" },
  stepText: { flex: 1, color: colors.ink, fontSize: 15, lineHeight: 21 },
  divider: { height: 1, backgroundColor: colors.line, marginTop: 8 },
  value: { color: colors.ink, fontSize: 15, lineHeight: 21 },
  footer: { paddingTop: 12 },
});
