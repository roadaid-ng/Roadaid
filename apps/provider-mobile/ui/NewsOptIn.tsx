import React, { useEffect, useState } from "react";
import { Pressable, StyleSheet, Switch, Text, View } from "react-native";
import { request } from "../api/client";
import { showDialog } from "../Dialog";
import { colors } from "./theme";

/**
 * "RoadAid news and offers" switch: off until the person turns it on (Apple 4.5.4 and NDPA need opt-in
 * for promotional pushes). News arrives on its own quiet channel, never the job-offer channel.
 */
export function NewsOptIn() {
  const [enabled, setEnabled] = useState<boolean>();
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    let active = true;
    void request<{ marketing: boolean }>("/notifications/preferences")
      .then((prefs) => { if (active) setEnabled(prefs.marketing); })
      .catch(() => { if (active) setEnabled(false); });
    return () => { active = false; };
  }, []);

  async function change(next: boolean) {
    setEnabled(next);
    setSaving(true);
    try {
      const prefs = await request<{ marketing: boolean }>("/notifications/preferences", { method: "PUT", body: JSON.stringify({ marketing: next }) });
      setEnabled(prefs.marketing);
    } catch (error) {
      setEnabled(!next);
      showDialog("Your choice was not saved", error instanceof Error ? error.message : "Try again.");
    } finally {
      setSaving(false);
    }
  }

  const locked = enabled === undefined || saving;
  // The whole row toggles, like a phone's own settings: tapping the words works, not just the switch.
  return (
    <Pressable
      style={s.row}
      onPress={() => { if (!locked) void change(!enabled); }}
      disabled={locked}
      accessibilityRole="switch"
      accessibilityLabel="RoadAid news and offers"
      accessibilityHint="Occasional updates by notification, at most once a week"
      accessibilityState={{ checked: Boolean(enabled), disabled: locked }}
    >
      <View style={s.copy}>
        <Text style={s.title}>RoadAid news and offers</Text>
        <Text style={s.body}>Occasional updates by notification, at most once a week. Request and job alerts are not affected.</Text>
      </View>
      <View importantForAccessibility="no-hide-descendants" accessibilityElementsHidden>
        <Switch
          value={Boolean(enabled)}
          disabled={locked}
          onValueChange={(next) => void change(next)}
          trackColor={{ false: colors.border, true: colors.amber }}
          thumbColor={colors.white}
        />
      </View>
    </Pressable>
  );
}

const s = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 12, minHeight: 56 },
  copy: { flex: 1, minWidth: 0 },
  title: { color: colors.ink, fontSize: 15, fontWeight: "700" },
  body: { color: colors.muted, fontSize: 13, lineHeight: 18, marginTop: 2 },
});
