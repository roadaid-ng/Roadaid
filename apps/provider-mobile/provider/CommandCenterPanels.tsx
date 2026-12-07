import React from "react";
import { Linking, Pressable, StyleSheet, Text, View } from "react-native";
import { Clock3, Navigation, Phone, Power } from "lucide-react-native";
import { showDialog } from "../Dialog";
import { Button, Field, Link, Notice, SecondaryButton, Summary } from "../ui";
import { colors } from "../ui/theme";
import { isOnline, money, SERVICE_NAMES } from "./helpers";
import type { Job, MapPoint, Offer, TrackingState } from "./types";

export type JobStatusAction = "EN_ROUTE" | "ARRIVED" | "IN_PROGRESS" | "COMPLETED";
export type CommissionPolicy = { dueKobo: number; limitKobo: number; remainingKobo: number; blocked: boolean };

/** The current job: contact, pickup PIN, cash confirmation and the next status step. */
export function JobPanel({ job, busy, detailsExpanded: jobDetailsExpanded, onToggleDetails, pickupPin, onPickupPinChange, onShowRoute, onProgress, onCollectCash, onCancelJob }: {
  job: Job;
  detailsExpanded: boolean;
  onToggleDetails: () => void;
  busy: boolean;
  pickupPin: string;
  onPickupPinChange: (value: string) => void;
  onShowRoute?: () => void;
  onProgress: (status: JobStatusAction) => void;
  onCollectCash: () => void;
  onCancelJob: () => void;
}) {
  const nextAction = job.status === "ASSIGNED" ? ["Start driving", "EN_ROUTE"] as const : job.status === "EN_ROUTE" ? ["Mark arrived", "ARRIVED"] as const : job.status === "ARRIVED" ? ["Start service", "IN_PROGRESS"] as const : job.status === "IN_PROGRESS" ? ["Complete job", "COMPLETED"] as const : null;
  const customerPhone = job.beneficiaryPhone || job.customer?.phone || null;
  return <>
    <View style={s.providerJobHeading}><View style={s.providerJobIcon}><Navigation color={colors.ink} size={25} /></View><View style={s.providerJobCopy}><Text style={sheetText.providerSheetTitle}>{SERVICE_NAMES[job.serviceType ?? ""] ?? "Roadside assistance"}</Text><Text style={sheetText.providerSheetIntro}>{job.pickupAddress || "Pickup details are syncing"}</Text></View></View>
    <View style={s.jobStatusLine}><Text style={s.jobStatusText}>{(job.status || "SYNCING").replaceAll("_", " ")}</Text><Text style={s.jobPaymentText}>{job.paymentMode === "CASH" ? job.paymentStatus === "PAID" ? `Cash received · ${money(job.priceKobo ?? 0)}` : `Collect ${money(job.priceKobo ?? 0)} cash` : job.paymentStatus === "PAID" ? "Paid in RoadAid" : "Awaiting payment"}</Text></View>
    {customerPhone ? <View style={s.contactRow}><View style={s.contactCopy}><Text style={s.contactLabel}>ROADSIDE CONTACT</Text><Text style={s.contactName} numberOfLines={1}>{job.beneficiaryName ?? job.customer?.fullName ?? "RoadAid customer"}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Call customer" onPress={() => void Linking.openURL(`tel:${customerPhone}`)} style={s.contactCall}><Phone color={colors.ink} size={20} /></Pressable></View> : null}
    {onShowRoute && ["ASSIGNED", "EN_ROUTE"].includes(job.status) ? <SecondaryButton label="Show pickup route on map" onPress={onShowRoute} /> : null}
    {job.status === "EN_ROUTE" ? <View style={s.pinField}><Field label="Customer pickup PIN" value={pickupPin} onChangeText={(value) => onPickupPinChange(value.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" maxLength={4} placeholder="4 digits" /></View> : null}
    {job.paymentMode === "CASH" && job.status === "IN_PROGRESS" && job.paymentStatus !== "PAID" ? <Button label={`Service finished · confirm ${money(job.priceKobo ?? 0)} received`} onPress={() => showDialog(`Received ${money(job.priceKobo ?? 0)} in cash?`, "Confirm only after the customer has paid you the full amount. RoadAid records it on the receipt and your commission balance.", [{ text: "Not yet", style: "cancel" }, { text: "Yes, received", onPress: onCollectCash }])} busy={busy} /> : null}
    {nextAction && !(nextAction[1] === "COMPLETED" && job.paymentMode === "CASH" && job.paymentStatus !== "PAID") ? <Button label={nextAction[0]} onPress={() => onProgress(nextAction[1])} busy={busy} /> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={jobDetailsExpanded ? "Hide job details" : "Show job details"} accessibilityState={{ expanded: jobDetailsExpanded }} onPress={onToggleDetails} style={s.jobDetailsToggle}><Text style={s.jobDetailsToggleText}>{jobDetailsExpanded ? "Hide job details" : "Job details"}</Text><Text style={s.jobDetailsToggleText}>{jobDetailsExpanded ? "−" : "+"}</Text></Pressable>
    {jobDetailsExpanded ? <>{customerPhone ? <Summary label="Contact phone" value={customerPhone} /> : null}<Link label="Cancel and return job to search" onPress={() => showDialog("Return this job?", "The customer will be notified and RoadAid will immediately look for another responder.", [{ text: "Keep job", style: "cancel" }, { text: "Return job", style: "destructive", onPress: onCancelJob }])} /></> : null}
  </>;
}

/** One timed offer with earnings, distance and accept/decline. */
export function OfferPanel({ offer, secondsLeft, busy, onRespond }: { offer: Offer; secondsLeft: number; busy: boolean; onRespond: (id: string, accept: boolean) => void }) {
  return <>
    <View style={s.offerHeading}><View style={s.offerHeadingCopy}><Text style={sheetText.providerSheetTitle}>{SERVICE_NAMES[offer.request.serviceType] ?? "Roadside"} request</Text><Text style={sheetText.providerSheetIntro}>{offer.request.pickupAddress}</Text></View><View style={s.offerTimer}><Clock3 color={colors.ink} size={18} /><Text style={s.offerTimerText}>{secondsLeft}s</Text></View></View>
    <View style={s.offerEarnings}><Text style={s.offerEarningsValue}>{money(offer.request.providerNetKobo)}</Text><Text style={s.offerEarningsLabel}>your earnings · {offer.request.paymentMode === "CASH" ? "cash job" : "paid in app"}</Text></View>
    <View style={s.offerTrip}><Text style={s.offerTripText}>{offer.etaSecondsAtOffer ? `${Math.max(1, Math.ceil(offer.etaSecondsAtOffer / 60))} min` : "–"} to pickup</Text>{offer.distanceMAtOffer != null ? <Text style={s.offerTripText}>{(offer.distanceMAtOffer / 1000).toFixed(1)} km away</Text> : null}</View>
    <Summary label="Customer price" value={money(offer.request.priceKobo)} />
    <Summary label="RoadAid commission" value={money(offer.request.commissionKobo)} />
    {offer.request.distanceKm ? <Summary label="Service distance" value={`${offer.request.distanceKm.toFixed(1)} km`} /> : null}
    <View style={s.offerActions}><View style={s.providerFlex}><SecondaryButton label="Decline" onPress={() => onRespond(offer.id, false)} disabled={busy} /></View><View style={s.providerFlex}><Button label={secondsLeft > 0 ? "Accept job" : "Offer expired"} onPress={() => onRespond(offer.id, true)} busy={busy} disabled={secondsLeft <= 0} /></View></View>
  </>;
}

/** Online/offline state, GPS freshness and commission limits while waiting for work. */
export function IdlePanel({ availability, point, trackingState, commissionPolicy, busy, onGoOnline, onGoOffline, onLocationSettings }: {
  availability: string;
  point?: MapPoint;
  trackingState: TrackingState;
  commissionPolicy?: CommissionPolicy;
  busy: boolean;
  onGoOnline: () => void;
  onGoOffline: () => void;
  onLocationSettings: () => void;
}) {
  const online = isOnline(availability);
  const locationAgeSeconds = point?.recordedAt ? Math.max(0, Math.floor((Date.now() - Date.parse(point.recordedAt)) / 1000)) : null;
  return <>
    <View style={s.providerIdleIcon}><Power color={online ? colors.green : colors.brown} size={28} /></View>
    <Text style={sheetText.providerSheetTitle}>{online ? "You’re ready for roadside jobs" : "Go online when you’re ready"}</Text>
    <Text style={sheetText.providerSheetIntro}>{online ? "RoadAid is matching nearby requests to your approved services." : "Share your location to receive one timed offer at a time."}</Text>
    {commissionPolicy?.blocked ? <Notice title="Commission repayment required" body={`You owe ${money(commissionPolicy.dueKobo)} and have reached the ${money(commissionPolicy.limitKobo)} limit. Repay from Account & earnings to go online.`} warning /> : commissionPolicy && commissionPolicy.dueKobo > 0 ? <Text style={sheetText.providerSheetIntro}>Cash commission due: {money(commissionPolicy.dueKobo)} · allowance remaining: {money(commissionPolicy.remainingKobo)}</Text> : null}
    {point ? <Text accessibilityLiveRegion="polite" style={sheetText.providerSheetIntro}>GPS {point.accuracy == null ? "accuracy unavailable" : `±${Math.round(point.accuracy)} m`} · {locationAgeSeconds == null ? "freshness unavailable" : locationAgeSeconds < 15 ? "updated just now" : `updated ${locationAgeSeconds}s ago`}</Text> : null}
    {trackingState === "OFF" && online ? <SecondaryButton label="Fix background location" onPress={onLocationSettings} /> : !online && !commissionPolicy?.blocked ? <Button label="Share location and go online" onPress={onGoOnline} busy={busy} /> : null}
    {online ? <SecondaryButton label="Go offline" onPress={onGoOffline} disabled={busy} /> : null}
  </>;
}

export const sheetText = StyleSheet.create({
  providerSheetTitle: { color: colors.ink, fontSize: 24, lineHeight: 29, fontWeight: "900", letterSpacing: -0.45 },
  providerSheetIntro: { color: colors.slate, fontSize: 14, lineHeight: 20, marginTop: 5 },
});

const s = StyleSheet.create({
  providerIdleIcon: { width: 52, height: 52, borderRadius: 17, alignItems: "center", justifyContent: "center", backgroundColor: colors.cream, marginBottom: 12 },
  providerJobHeading: { flexDirection: "row", alignItems: "center", gap: 13, marginBottom: 6 },
  providerJobIcon: { width: 50, height: 50, borderRadius: 16, alignItems: "center", justifyContent: "center", backgroundColor: colors.amber },
  providerJobCopy: { flex: 1, minWidth: 0 },
  jobStatusLine: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginVertical: 6 },
  jobStatusText: { color: colors.brown, fontSize: 12, fontWeight: "900" },
  jobPaymentText: { color: colors.ink, fontSize: 13, fontWeight: "800" },
  jobDetailsToggle: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8, borderTopWidth: 1, borderTopColor: "#E4DED3" },
  jobDetailsToggleText: { color: "#38404A", fontSize: 14, fontWeight: "800" },
  offerHeading: { flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between", gap: 14, marginBottom: 6 },
  pinField: { marginTop: 10 },
  offerHeadingCopy: { flex: 1, minWidth: 0 },
  offerEarnings: { marginTop: 4, marginBottom: 8 },
  offerEarningsValue: { color: colors.ink, fontSize: 34, fontWeight: "800", letterSpacing: -0.5 },
  offerEarningsLabel: { color: "#5B6472", fontSize: 14, fontWeight: "600" },
  offerTrip: { flexDirection: "row", gap: 10, marginBottom: 6 },
  offerTripText: { color: colors.ink, fontSize: 14, fontWeight: "700", backgroundColor: "#F1F3F0", borderRadius: 999, paddingHorizontal: 12, paddingVertical: 6, overflow: "hidden" },
  contactRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10, padding: 12, borderRadius: 14, backgroundColor: "#F6F7F4" },
  contactCopy: { flex: 1, minWidth: 0 },
  contactLabel: { color: "#5B6472", fontSize: 11, fontWeight: "800", letterSpacing: 0.6 },
  contactName: { color: colors.ink, fontSize: 16, fontWeight: "700", marginTop: 2 },
  contactCall: { width: 44, height: 44, borderRadius: 22, backgroundColor: colors.amber, alignItems: "center", justifyContent: "center" },
  offerTimer: { minWidth: 62, minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "center", gap: 5, borderRadius: 14, backgroundColor: colors.cream },
  offerTimerText: { color: colors.ink, fontSize: 16, fontWeight: "900", fontVariant: ["tabular-nums"] },
  offerActions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 9 },
  providerFlex: { flex: 1 },
});
