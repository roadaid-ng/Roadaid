import React from "react";
import { Linking } from "react-native";
import { PRIVACY_POLICY_URL } from "@roadaid/shared";
import { Button, Field, Link } from "../ui";
import { Section } from "./Section";

export type SupportDraft = { subject: string; message: string };

/** Message to RoadAid Operations. */
export function Support({ support, onChange, busy, onSend, onDeleteAccount }: { support: SupportDraft; onChange: (value: SupportDraft) => void; busy: boolean; onSend: () => void; onDeleteAccount: () => void }) {
  return (
    <Section title="Contact RoadAid support" intro="Send Operations the details needed to investigate. For immediate danger, contact local emergency services first.">
      <Field label="Subject" value={support.subject} onChangeText={(subject) => onChange({ ...support, subject })} maxLength={160} />
      <Field label="What happened?" value={support.message} onChangeText={(message) => onChange({ ...support, message })} multiline maxLength={3000} />
      <Button label="Send to Operations" busy={busy} disabled={!support.subject.trim() || support.message.trim().length < 10} onPress={onSend} />
      <Link label="Privacy policy" onPress={() => void Linking.openURL(PRIVACY_POLICY_URL)} />
      <Link label="Delete my account" onPress={onDeleteAccount} />
    </Section>
  );
}
