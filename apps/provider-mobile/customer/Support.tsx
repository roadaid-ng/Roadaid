import React from "react";
import { Linking } from "react-native";
import { PRIVACY_POLICY_URL, SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_E164, SUPPORT_WHATSAPP_URL } from "@roadaid/shared";
import { Button, Field, Link, NewsOptIn, SecondaryButton } from "../ui";
import { showDialog } from "../Dialog";
import { Section } from "./Section";

export type SupportDraft = { subject: string; message: string };

/** Open WhatsApp or the dialler; say what to do instead if the phone cannot. */
async function openOrExplain(url: string, fallback: string) {
  try {
    await Linking.openURL(url);
  } catch {
    showDialog("Could not open", fallback);
  }
}

/** Message to RoadAid Operations. */
export function Support({ support, onChange, busy, onSend, onDeleteAccount }: { support: SupportDraft; onChange: (value: SupportDraft) => void; busy: boolean; onSend: () => void; onDeleteAccount: () => void }) {
  return (
    <Section title="Contact RoadAid support" intro="Chat with us on WhatsApp, call us, or send Operations the details below. For immediate danger, contact local emergency services first.">
      <SecondaryButton label="Chat on WhatsApp" onPress={() => void openOrExplain(SUPPORT_WHATSAPP_URL, "WhatsApp could not be opened. Message us on " + SUPPORT_PHONE_DISPLAY + ".")} />
      <SecondaryButton label={`Call ${SUPPORT_PHONE_DISPLAY}`} onPress={() => void openOrExplain(`tel:${SUPPORT_PHONE_E164}`, "Calls are not available on this device. Our number is " + SUPPORT_PHONE_DISPLAY + ".")} />
      <Field label="Subject" value={support.subject} onChangeText={(subject) => onChange({ ...support, subject })} maxLength={160} />
      <Field label="What happened?" value={support.message} onChangeText={(message) => onChange({ ...support, message })} multiline maxLength={3000} />
      <Button label="Send to Operations" busy={busy} disabled={!support.subject.trim() || support.message.trim().length < 10} onPress={onSend} />
      <NewsOptIn />
      <Link label="Privacy policy" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />
      <Link label="Delete my account" onPress={onDeleteAccount} />
    </Section>
  );
}
