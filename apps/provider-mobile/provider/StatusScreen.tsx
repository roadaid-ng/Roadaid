import React from "react";
import { Text, View } from "react-native";
import { OnboardingStatus } from "@roadaid/shared";
import { Button, Link, Notice, noticeStyles, Summary } from "../ui";
import { DOCUMENT_NAMES, onboardingMessage, readable, SERVICE_NAMES } from "./helpers";
import { pageStyles as p, Screen } from "./PageShell";
import type { Profile } from "./types";

const n = noticeStyles("provider");

/**
 * Application status while a provider is under review, rejected or suspended. Approved providers
 * use the job center and the tabbed account page instead.
 */
export function StatusScreen({ profile, busy, onRefresh, onUpload }: {
  profile?: Profile;
  busy: boolean;
  onRefresh: () => void;
  onUpload: (docType: string) => void;
}) {
  const sentBack = profile?.documents.filter((item) => item.status === "REJECTED") ?? [];
  return (
    <Screen title={profile?.onboardingStatus === OnboardingStatus.SUSPENDED ? "Account suspended" : profile?.onboardingStatus === OnboardingStatus.REJECTED ? "Application needs changes" : "Application under review"} intro="Keep notifications enabled. We will tell you as soon as there is a decision.">
      {sentBack.map((item) => (
        <View key={item.id} style={n.notice} accessibilityRole="alert">
          <Text style={n.noticeTitle}>Upload your {(DOCUMENT_NAMES[item.docType] ?? "document").toLowerCase()} again</Text>
          <Text style={n.noticeBody}>{item.note || "RoadAid could not accept this document."}</Text>
          <Button label="Upload a new copy" onPress={() => onUpload(item.docType)} busy={busy} />
        </View>
      ))}
      <Notice title={sentBack.length ? "Waiting for your new upload" : readable(profile?.onboardingStatus ?? "SUBMITTED")} body={sentBack.length ? "We review your application again as soon as the new copy arrives. You do not need to submit again." : onboardingMessage(profile)} />
      <Text style={p.section}>SERVICES</Text>
      {profile?.services.map((item) => (
        <Summary
          key={item.id}
          label={SERVICE_NAMES[item.serviceType] ?? item.serviceType}
          value={item.rejectionReason ? `${readable(item.status)}: ${item.rejectionReason}` : readable(item.status)}
        />
      ))}
      <Text style={p.section}>DOCUMENTS</Text>
      {profile?.documents.map((item) => (
        <Summary
          key={item.id}
          label={DOCUMENT_NAMES[item.docType] ?? readable(item.docType)}
          value={item.status === "REJECTED" ? "New upload needed" : item.status === "APPROVED" ? "Accepted" : "Being checked"}
        />
      ))}
      <Link label="Refresh status" onPress={onRefresh} />
    </Screen>
  );
}
