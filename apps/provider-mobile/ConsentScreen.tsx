import React from "react";
import { Linking, StyleSheet, Text, View } from "react-native";
import * as SecureStore from "expo-secure-store";
import { PRIVACY_POLICY_URL } from "@roadaid/shared";
import { PageShell } from "./provider/PageShell";
import { Button, Link } from "./ui";
import { colors } from "./ui/theme";

/** Bump the version when what RoadAid collects changes, so everyone is asked again. */
const CONSENT_KEY = "roadaid-consent-v1";

export async function hasAcceptedConsent() {
  return (await SecureStore.getItemAsync(CONSENT_KEY).catch(() => null)) === "accepted";
}

const POINTS: Array<[string, string]> = [
  ["Your phone number and name", "To sign you in and so you and your responder can call each other during a job."],
  ["Your location", "Customers: the pickup point for a request. Providers: your position while you are online, including when the phone is locked or RoadAid is in the background, so we can send you nearby jobs and show customers your arrival."],
  ["Provider documents and bank details", "To verify providers before they take jobs and to pay their earnings."],
  ["Requests and payments", "Kept as service and financial records."],
];

/**
 * Shown once before sign-in (SPEC §12: Welcome/Consent). Says what RoadAid collects and why, links the
 * privacy policy, and records the agreement on this phone.
 */
export function ConsentScreen({ onAccept }: { onAccept: () => void }) {
  async function accept() {
    await SecureStore.setItemAsync(CONSENT_KEY, "accepted").catch(() => undefined);
    onAccept();
  }
  return (
    <View style={StyleSheet.absoluteFill}>
      <PageShell>
        <Text accessibilityRole="header" style={s.title}>Before you start</Text>
        <Text style={s.intro}>RoadAid uses a few details to get help to you, or jobs to you, quickly. We never sell your data.</Text>
        {POINTS.map(([title, body]) => (
          <View key={title} style={s.point}>
            <Text style={s.pointTitle}>{title}</Text>
            <Text style={s.pointBody}>{body}</Text>
          </View>
        ))}
        <Text style={s.intro}>You can delete your account at any time from Help (customers) or the account page (providers).</Text>
        <Link label="Read the privacy policy" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />
        <Button label="Agree and continue" onPress={() => void accept()} />
      </PageShell>
    </View>
  );
}

const s = StyleSheet.create({
  title: { fontSize: 26, fontWeight: "800", color: colors.ink, marginBottom: 8 },
  intro: { fontSize: 15, lineHeight: 22, color: colors.slate, marginVertical: 8 },
  point: { paddingVertical: 10, borderTopWidth: 1, borderTopColor: colors.line },
  pointTitle: { fontSize: 16, fontWeight: "700", color: colors.ink },
  pointBody: { fontSize: 14, lineHeight: 20, color: colors.slate, marginTop: 2 },
});
