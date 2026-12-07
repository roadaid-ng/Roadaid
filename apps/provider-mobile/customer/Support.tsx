import React from "react";
import { Button, Field } from "../ui";
import { Section } from "./Section";

export type SupportDraft = { subject: string; message: string };

/** Message to RoadAid Operations. */
export function Support({ support, onChange, busy, onSend }: { support: SupportDraft; onChange: (value: SupportDraft) => void; busy: boolean; onSend: () => void }) {
  return (
    <Section title="Contact RoadAid support" intro="Send Operations the details needed to investigate. For immediate danger, contact local emergency services first.">
      <Field label="Subject" value={support.subject} onChangeText={(subject) => onChange({ ...support, subject })} maxLength={160} />
      <Field label="What happened?" value={support.message} onChangeText={(message) => onChange({ ...support, message })} multiline maxLength={3000} />
      <Button label="Send to Operations" busy={busy} disabled={!support.subject.trim() || support.message.trim().length < 10} onPress={onSend} />
    </Section>
  );
}
