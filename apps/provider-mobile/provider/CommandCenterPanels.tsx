import React, { useEffect, useRef } from "react";
import { Animated, Easing, Pressable, StyleSheet, Text, View } from "react-native";
import { Clock3, MapPin, Navigation, Phone, Power } from "lucide-react-native";
import { showDialog } from "../Dialog";
import { Button, Field, Link, Notice, SecondaryButton, Summary } from "../ui";
import { colors } from "../ui/theme";
import { isOnline, jobNeeds, jobStatusLabel, money, SERVICE_NAMES } from "./helpers";
import type { Job, MapPoint, Offer, TrackingState } from "./types";
import { callOrExplain } from "../openLink";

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
    <View style={s.providerJobHeading}><View style={s.providerJobIcon}><Navigation color={colors.amber} size={24} /></View><View style={s.providerJobCopy}><Text style={sheetText.providerSheetTitle}>{SERVICE_NAMES[job.serviceType ?? ""] ?? "Roadside assistance"}</Text><Text style={sheetText.providerSheetIntro}>{job.pickupAddress || "Pickup details are syncing"}</Text></View></View>
    <View style={s.jobStatusLine}><Text style={s.jobStatusText}>{jobStatusLabel(job.status)}</Text><Text style={s.jobPaymentText}>{job.paymentMode === "CASH" ? job.paymentStatus === "PAID" ? `Cash received · ${money(job.priceKobo ?? 0)}` : `Collect ${money(job.priceKobo ?? 0)} cash` : job.paymentStatus === "PAID" ? "Paid in RoadAid" : "Awaiting payment"}</Text></View>
    {jobNeeds(job).map((line) => <Summary key={line.label} label={line.label} value={line.value} />)}
    {customerPhone ? <View style={s.contactRow}><View style={s.contactCopy}><Text style={s.contactLabel}>Roadside contact</Text><Text style={s.contactName} numberOfLines={1}>{job.beneficiaryName ?? job.customer?.fullName ?? "RoadAid customer"}</Text></View><Pressable accessibilityRole="button" accessibilityLabel="Call customer" onPress={() => void callOrExplain(customerPhone)} style={s.contactCall}><Phone color={colors.white} size={20} /></Pressable></View> : null}
    {onShowRoute && ["ASSIGNED", "EN_ROUTE"].includes(job.status) ? <SecondaryButton label="Show pickup route on map" onPress={onShowRoute} /> : null}
    {job.status === "EN_ROUTE" ? <View style={s.pinField}><Field label="Customer pickup PIN" value={pickupPin} onChangeText={(value) => onPickupPinChange(value.replace(/\D/g, "").slice(0, 4))} keyboardType="number-pad" maxLength={4} placeholder="4 digits" /></View> : null}
    {job.paymentMode === "CASH" && job.status === "IN_PROGRESS" && job.paymentStatus !== "PAID" ? <Button label={`Service finished · confirm ${money(job.priceKobo ?? 0)} received`} onPress={() => showDialog(`Received ${money(job.priceKobo ?? 0)} in cash?`, "Confirm only after the customer has paid you the full amount. RoadAid records it on the receipt and your commission balance.", [{ text: "Not yet", style: "cancel" }, { text: "Yes, received", onPress: onCollectCash }])} busy={busy} /> : null}
    {nextAction && !(nextAction[1] === "COMPLETED" && job.paymentMode === "CASH" && job.paymentStatus !== "PAID") ? <Button label={nextAction[0]} onPress={() => onProgress(nextAction[1])} busy={busy} /> : null}
    <Pressable accessibilityRole="button" accessibilityLabel={jobDetailsExpanded ? "Hide job details" : "Show job details"} accessibilityState={{ expanded: jobDetailsExpanded }} onPress={onToggleDetails} style={s.jobDetailsToggle}><Text style={s.jobDetailsToggleText}>{jobDetailsExpanded ? "Hide job details" : "Job details"}</Text><Text style={s.jobDetailsToggleText}>{jobDetailsExpanded ? "−" : "+"}</Text></Pressable>
    {jobDetailsExpanded ? <>{customerPhone ? <Summary label="Contact phone" value={customerPhone} /> : null}<Link label="Cancel and return job to search" onPress={() => showDialog("Return this job?", "The customer will be notified and RoadAid will immediately look for another responder.", [{ text: "Keep job", style: "cancel" }, { text: "Return job", style: "destructive", onPress: onCancelJob }])} /></> : null}
  </>;
}

/** One timed offer: countdown, where and what, the money split, then decline or accept. */
export function OfferPanel({ offer, secondsLeft, busy, onRespond }: { offer: Offer; secondsLeft: number; busy: boolean; onRespond: (id: string, accept: boolean) => void }) {
  // The first value seen is the full offer window, so the bar empties in step with the server deadline.
  const offerWindow = useRef<{ id: string; total: number }>({ id: offer.id, total: Math.max(1, secondsLeft) });
  if (offerWindow.current.id !== offer.id) offerWindow.current = { id: offer.id, total: Math.max(1, secondsLeft) };
  const share = Math.min(1, secondsLeft / offerWindow.current.total);
  const urgent = secondsLeft <= 10;
  // The line shrinks continuously to zero at the deadline instead of jumping once a second with the clock.
  const remaining = useRef(new Animated.Value(share)).current;
  useEffect(() => {
    remaining.setValue(share);
    const run = Animated.timing(remaining, { toValue: 0, duration: Math.max(0, secondsLeft) * 1000, easing: Easing.linear, useNativeDriver: true });
    run.start();
    return () => run.stop();
    // Restart only for a new offer: the clock's once-a-second ticks must not restart the animation.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [offer.id]);
  const details = offer.request.details as { litres?: number; fuelType?: string; destination?: { address?: string } } | null;
  const towTo = details?.destination?.address?.trim();
  const what = offer.request.serviceType === "FUEL" && details?.litres ? ` · ${details.litres} L ${String(details.fuelType ?? "").toLowerCase()}` : "";
  const minutes = offer.etaSecondsAtOffer ? Math.max(1, Math.ceil(offer.etaSecondsAtOffer / 60)) : undefined;
  const km = offer.distanceMAtOffer != null ? (offer.distanceMAtOffer / 1000).toFixed(1) : undefined;
  return <>
    <View style={s.offerTop}>
      <Text style={s.offerKicker}>NEW JOB</Text>
      <View style={s.offerTimer} accessible accessibilityLiveRegion="polite" accessibilityLabel={`${secondsLeft} seconds left to accept`}><Clock3 color={urgent ? colors.danger : colors.ink} size={18} /><Text style={[s.offerTimerText, urgent && s.offerTimerUrgent]}>{Math.floor(secondsLeft / 60)}:{String(secondsLeft % 60).padStart(2, "0")}</Text></View>
    </View>
    <View style={s.offerBar}><Animated.View style={[s.offerBarFill, { transformOrigin: "left", transform: [{ scaleX: remaining }] }, urgent && s.offerBarUrgent]} /></View>
    <Text style={s.offerTitle}>{SERVICE_NAMES[offer.request.serviceType] ?? "Roadside job"}{what}</Text>
    {km || minutes ? <Text style={s.offerTrip}>{[km ? `${km} km away` : undefined, minutes ? `about ${minutes} min` : undefined].filter(Boolean).join(" · ")}</Text> : null}
    <View style={s.offerPlace}><MapPin color={colors.ink} size={20} /><Text style={s.offerPlaceText}>{offer.request.pickupAddress}</Text></View>
    {offer.request.serviceType === "TOWING" && towTo ? <Text style={s.offerTrip}>Tow to {towTo}</Text> : null}
    {offer.request.distanceKm ? <Text style={s.offerTrip}>Tow distance {offer.request.distanceKm.toFixed(1)} km</Text> : null}
    <View style={s.offerMoney}>
      <View style={s.offerMoneyRow}><Text style={s.offerMoneyText}>Customer pays</Text><Text style={s.offerMoneyText}>{money(offer.request.priceKobo)}</Text></View>
      {offer.request.fuelCostKobo > 0 ? <View style={s.offerMoneyRow}><Text style={s.offerMoneyMuted}>Cost of the fuel</Text><Text style={s.offerMoneyMuted}>−{money(offer.request.fuelCostKobo)}</Text></View> : null}
      <View style={s.offerMoneyRow}><Text style={s.offerMoneyMuted}>RoadAid commission</Text><Text style={s.offerMoneyMuted}>−{money(offer.request.commissionKobo)}</Text></View>
      <View style={[s.offerMoneyRow, s.offerMoneyTotal]}><Text style={s.offerEarn}>You earn</Text><Text style={s.offerEarn}>{money(offer.request.earningKobo)}</Text></View>
      <Text style={s.offerMoneyMuted}>{offer.request.paymentMode === "CASH" ? "The customer pays you in cash after the job." : "Paid in the app."}</Text>
    </View>
    <View style={s.offerActions}>
      <View style={s.offerDecline}><SecondaryButton label="Decline" onPress={() => onRespond(offer.id, false)} disabled={busy} /></View>
      <View style={s.providerFlex}><Button label={secondsLeft > 0 ? "Accept job" : "Offer expired"} onPress={() => onRespond(offer.id, true)} busy={busy} disabled={secondsLeft <= 0} /></View>
    </View>
  </>;
}

/** "just now", "5 min ago", "3 hours ago", "2 days ago". */
function ageLabel(seconds: number) {
  const minutes = Math.floor(seconds / 60);
  if (minutes < 1) return "just now";
  if (minutes < 60) return `${minutes} min ago`;
  const hours = Math.floor(minutes / 60);
  if (hours < 24) return hours === 1 ? "1 hour ago" : `${hours} hours ago`;
  const days = Math.floor(hours / 24);
  return days === 1 ? "1 day ago" : `${days} days ago`;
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
    {/* Offline providers are not tracked, so an age there would only count up and mean nothing. */}
    {online && point ? <Text style={sheetText.providerSheetIntro}>{point.accuracy == null ? "Location" : `Location accurate to ${Math.round(point.accuracy)} m`}{locationAgeSeconds == null ? "" : ` · updated ${ageLabel(locationAgeSeconds)}`}</Text> : null}
    {trackingState === "OFF" && online ? <SecondaryButton label="Turn on location sharing" onPress={onLocationSettings} /> : !online && !commissionPolicy?.blocked ? <View style={s.goOnline}><Button label="Share location and go online" onPress={onGoOnline} busy={busy} /></View> : null}
    {online ? <SecondaryButton label="Go offline" onPress={onGoOffline} disabled={busy} /> : null}
  </>;
}

export const sheetText = StyleSheet.create({
  providerSheetTitle: { color: colors.ink, fontSize: 24, lineHeight: 29, fontWeight: "800", letterSpacing: -0.3 },
  providerSheetIntro: { color: colors.slate, fontSize: 15, lineHeight: 21, marginTop: 4 },
});

const s = StyleSheet.create({
  goOnline: { marginTop: 12 },
  providerIdleIcon: { width: 52, height: 52, borderRadius: 26, alignItems: "center", justifyContent: "center", backgroundColor: colors.chip, marginBottom: 12 },
  providerJobHeading: { flexDirection: "row", alignItems: "center", gap: 13, marginBottom: 6 },
  providerJobIcon: { width: 48, height: 48, borderRadius: 12, alignItems: "center", justifyContent: "center", backgroundColor: colors.ink },
  providerJobCopy: { flex: 1, minWidth: 0 },
  jobStatusLine: { minHeight: 46, flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 10, marginVertical: 6 },
  jobStatusText: { color: colors.slate, fontSize: 13, fontWeight: "700", letterSpacing: 0.4 },
  jobPaymentText: { color: colors.ink, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"] },
  jobDetailsToggle: { minHeight: 48, flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 8, borderTopWidth: 1, borderTopColor: colors.line },
  jobDetailsToggleText: { color: colors.ink, fontSize: 15, fontWeight: "700" },
  pinField: { marginTop: 10 },
  offerTop: { flexDirection: "row", alignItems: "center", justifyContent: "space-between" },
  offerKicker: { color: colors.slate, fontSize: 13, fontWeight: "700", letterSpacing: 0.6 },
  offerBar: { height: 4, borderRadius: 2, backgroundColor: colors.line, marginTop: 10, overflow: "hidden" },
  offerBarFill: { width: "100%", height: 4, backgroundColor: colors.ink },
  offerBarUrgent: { backgroundColor: colors.danger },
  offerTitle: { color: colors.ink, fontSize: 24, lineHeight: 29, fontWeight: "800", marginTop: 14 },
  offerTrip: { color: colors.slate, fontSize: 15, marginTop: 4, fontVariant: ["tabular-nums"] },
  offerPlace: { flexDirection: "row", alignItems: "flex-start", gap: 10, marginTop: 12 },
  offerPlaceText: { flex: 1, color: colors.ink, fontSize: 15, lineHeight: 21 },
  offerMoney: { marginTop: 14, padding: 14, gap: 6, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: "#DADDD8" },
  offerMoneyRow: { flexDirection: "row", justifyContent: "space-between" },
  offerMoneyText: { color: colors.ink, fontSize: 15, fontVariant: ["tabular-nums"] },
  offerMoneyMuted: { color: colors.slate, fontSize: 14, fontVariant: ["tabular-nums"] },
  offerMoneyTotal: { borderTopWidth: 1, borderTopColor: colors.line, paddingTop: 8, marginTop: 2 },
  offerEarn: { color: colors.ink, fontSize: 19, fontWeight: "800", fontVariant: ["tabular-nums"] },
  offerDecline: { width: 120 },
  contactRow: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10, padding: 12, borderRadius: 12, backgroundColor: colors.white, borderWidth: 1, borderColor: "#DADDD8" },
  contactCopy: { flex: 1, minWidth: 0 },
  contactLabel: { color: colors.slate, fontSize: 12, fontWeight: "600" },
  contactName: { color: colors.ink, fontSize: 16, fontWeight: "700", marginTop: 2 },
  contactCall: { width: 48, height: 48, borderRadius: 24, backgroundColor: colors.ink, alignItems: "center", justifyContent: "center" },
  offerTimer: { minHeight: 44, flexDirection: "row", alignItems: "center", gap: 6 },
  offerTimerText: { color: colors.ink, fontSize: 17, fontWeight: "800", fontVariant: ["tabular-nums"] },
  offerTimerUrgent: { color: colors.danger },
  offerActions: { flexDirection: "row", alignItems: "center", gap: 10, marginTop: 14 },
  providerFlex: { flex: 1 },
});
