import React from "react";
import { Text, View } from "react-native";
import { OnboardingStatus } from "@roadaid/shared";
import { Button, Link, Notice, noticeStyles, Summary } from "../ui";
import { DOCUMENT_NAMES, jobStatusLabel, onboardingMessage, readable, SERVICE_NAMES } from "./helpers";
import { pageStyles as p, Screen } from "./PageShell";
import type { Job, Offer, Profile, TrackingState } from "./types";

const n = noticeStyles("provider");

/**
 * Application status for a provider under review and, once approved, the account page
 * (its panels arrive as `account`), tracking state, job, offers and earnings.
 */
export function StatusScreen({ profile, account, earnings, trackingState, job, offers, busy, onLocationSettings, onProgress, onCancelJob, onGoOnline, onRespond, onRefresh, onUpload }: {
  profile?: Profile;
  account: React.ReactNode;
  earnings: React.ReactNode;
  trackingState: TrackingState;
  job: Job | null;
  offers: Offer[];
  busy: boolean;
  onLocationSettings: () => void;
  onProgress: (status: string) => void;
  onCancelJob: () => void;
  onGoOnline: () => void;
  onRespond: (id: string, accept: boolean) => void;
  onRefresh: () => void;
  onUpload: (docType: string) => void;
}) {
  const sentBack = profile?.documents.filter((item) => item.status === "REJECTED") ?? [];
  return (
    <Screen
      title={
        profile?.onboardingStatus === OnboardingStatus.APPROVED
          ? "Ready for roadside jobs"
          : "Application under review"
      }
      intro="Keep notifications enabled. Offers and active jobs refresh automatically."
    >
      {sentBack.map((item) => (
        <View key={item.id} style={n.notice} accessibilityRole="alert">
          <Text style={n.noticeTitle}>Upload your {(DOCUMENT_NAMES[item.docType] ?? "document").toLowerCase()} again</Text>
          <Text style={n.noticeBody}>{item.note || "RoadAid could not accept this document."}</Text>
          <Button label="Upload a new copy" onPress={() => onUpload(item.docType)} busy={busy} />
        </View>
      ))}
      <Notice title={sentBack.length ? "Waiting for your new upload" : readable(profile?.onboardingStatus ?? "SUBMITTED")} body={sentBack.length ? "We review your application again as soon as the new copy arrives. You do not need to submit again." : onboardingMessage(profile)} />
      {profile?.onboardingStatus === OnboardingStatus.APPROVED && (
        <>
          {account}
          <Notice
            title={trackingState === "ACTIVE" ? "Live job tracking" : trackingState === "IDLE" ? "Background location ready" : "Background location needs attention"}
            body={trackingState === "ACTIVE" ? "Your location is updating about every 5 seconds. Failed updates are queued and sent oldest-first when your connection returns." : trackingState === "IDLE" ? "RoadAid checks your position about every 30 seconds while you wait for work." : "Allow location all the time before going online so tracking continues while your phone is locked."}
            warning={trackingState === "OFF"}
          />
          {trackingState === "OFF" && <Link label="Open location settings" onPress={onLocationSettings} />}
          {job ? (
            <View style={n.notice}>
              <Text style={n.noticeTitle}>
                {[job.serviceType, job.code].filter(Boolean).join(" · ") || "Active roadside job"}
              </Text>
              <Text style={n.noticeBody}>{job.pickupAddress || "Pickup details are syncing. Refresh status if they do not appear."}</Text>
              <Text style={n.noticeBody}>
                Roadside contact:{" "}
                {job.beneficiaryName ?? job.customer?.fullName ?? job.customer?.phone ?? "RoadAid customer"}
              </Text>
              <Summary label="Job status" value={jobStatusLabel(job.status)} />
              {job.status === "ASSIGNED" && <Button label="Start driving" onPress={() => onProgress("EN_ROUTE")} busy={busy} />}
              {job.status === "EN_ROUTE" && <Button label="Mark arrived" onPress={() => onProgress("ARRIVED")} busy={busy} />}
              {job.status === "ARRIVED" && <Button label="Start service" onPress={() => onProgress("IN_PROGRESS")} busy={busy} />}
              {job.status === "IN_PROGRESS" && <Button label="Complete job" onPress={() => onProgress("COMPLETED")} busy={busy} />}
              <Link label="Cancel and return job to search" onPress={onCancelJob} />
            </View>
          ) : (
            <Button label="Share location and go online" onPress={onGoOnline} busy={busy} />
          )}
          <Text style={p.section}>LIVE OFFERS</Text>
          {offers.length === 0 ? (
            <Notice
              title="No active offer"
              body="Stay online. A matching request will appear here with a server-controlled expiry time."
            />
          ) : (
            offers.map((offer) => (
              <View key={offer.id} style={n.notice}>
                <Text style={n.noticeTitle}>
                  {SERVICE_NAMES[offer.request.serviceType] ?? offer.request.serviceType} · {offer.request.code}
                </Text>
                <Text style={n.noticeBody}>
                  {offer.request.pickupAddress}
                  {offer.etaSecondsAtOffer
                    ? ` · about ${Math.ceil(offer.etaSecondsAtOffer / 60)} min away`
                    : ""}
                </Text>
                <Text style={n.noticeBody}>
                  Expires {new Date(offer.expiresAt).toLocaleTimeString()}
                </Text>
                <View style={p.row}>
                  <View style={p.flex}>
                    <Button label="Decline" onPress={() => onRespond(offer.id, false)} busy={busy} />
                  </View>
                  <View style={p.flex}>
                    <Button label="Accept job" onPress={() => onRespond(offer.id, true)} busy={busy} />
                  </View>
                </View>
              </View>
            ))
          )}
          {earnings}
        </>
      )}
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
