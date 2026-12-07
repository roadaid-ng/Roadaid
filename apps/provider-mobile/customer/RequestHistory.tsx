import React from "react";
import { StyleSheet, Text, View } from "react-native";
import { Check } from "lucide-react-native";
import { ServiceType } from "@roadaid/shared";
import ServiceIcon from "../ServiceIcon";
import { Button, Link, mutedText, Notice, SecondaryButton, Summary } from "../ui";
import { colors } from "../ui/theme";
import { ActiveTracking } from "./ActiveTracking";
import { currentResponderPosition, money, PAYMENT_LABELS, positionAgeSeconds, serviceLabel, statusLabel } from "./helpers";
import { RatingForm } from "./RatingForm";
import { Section } from "./Section";
import type { ProviderPosition, RoadRequest } from "./types";

type RequestActions = {
  busy: boolean;
  onShare: (item: RoadRequest) => void;
  onPay: (id: string) => void;
  onCancel: (id: string) => void;
  onRate: (id: string, rating: number, review: string) => Promise<void>;
  onReport: (id: string, reason: string) => Promise<void>;
};

/** The customer's current and past requests, with receipts and ratings. */
export function RequestHistory({ history, positions, onNewRequest, ...actions }: RequestActions & {
  history: RoadRequest[];
  positions: Record<string, ProviderPosition>;
  onNewRequest: () => void;
}) {
  return (
    <Section title="Your requests" intro="Your current and past roadside requests.">
      <Button label="Request roadside help" onPress={onNewRequest} />
      {history.length === 0 ? (
        <Notice title="No requests yet" body="Your first roadside request will appear here." />
      ) : (
        history.map((item) => <RequestCard key={item.id} item={item} position={currentResponderPosition(item, positions[item.id])} {...actions} />)
      )}
    </Section>
  );
}

function RequestCard({ item, position, busy, onShare, onPay, onCancel, onRate, onReport }: RequestActions & { item: RoadRequest; position?: ProviderPosition }) {
  return (
    <View style={s.history}>
      <View style={s.between}>
        <View style={s.historyIdentity}><View style={s.historyIcon}><ServiceIcon service={item.serviceType as ServiceType} size={22} color={colors.white} /></View><View><Text style={s.historyCode}>{item.code}</Text><Text style={s.historyService}>{serviceLabel(item.serviceType)} · {money(item.priceKobo)}</Text></View></View>
        <Text style={[s.status, item.status === "COMPLETED" ? s.statusDone : item.status === "CANCELLED" ? s.statusClosed : null]}>{statusLabel(item.status)}</Text>
      </View>
      <Text style={mutedText.muted}>{item.pickupAddress}</Text>
      <Text style={mutedText.muted}>Payment: {item.status === "CANCELLED" && item.paymentStatus === "NONE" ? "No charge" : PAYMENT_LABELS[item.paymentStatus] ?? item.paymentStatus}</Text>
      {item.scheduledFor ? <Text style={mutedText.muted}>Scheduled: {new Date(item.scheduledFor).toLocaleString("en-NG")}</Text> : null}
      {item.beneficiaryName ? <Text style={mutedText.muted}>Roadside contact: {item.beneficiaryName} · {item.beneficiaryPhone}</Text> : null}
      {item.shareToken && !["COMPLETED", "CANCELLED"].includes(item.status) ? <SecondaryButton label="Share live request status" onPress={() => onShare(item)} /> : null}
      {item.provider && ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"].includes(item.status) && (
        <ActiveTracking request={item} position={position} ageSeconds={positionAgeSeconds(position)} />
      )}
      {item.status === "COMPLETED" && !item.ratingCustomerToProvider ? (
        <View style={s.done}>
          <View style={s.doneIcon}><Check color={colors.white} size={24} strokeWidth={3} /></View>
          <Text style={s.doneTitle}>You’re back on the road</Text>
        </View>
      ) : null}
      {item.status === "COMPLETED" && <Receipt item={item} />}
      {item.paymentStatus !== "PAID" &&
        ((item.paymentMode === "ONLINE_AFTER_ACCEPT" && ["ASSIGNED", "EN_ROUTE", "ARRIVED"].includes(item.status)) ||
          (item.paymentMode === "ONLINE_ON_COMPLETION" && item.status === "COMPLETED")) && (
          <Button label={`Pay ${money(item.priceKobo)}`} onPress={() => onPay(item.id)} busy={busy} />
        )}
      {["REQUESTED", "SEARCHING", "ESCALATED", "ASSIGNED", "EN_ROUTE"].includes(item.status) && (
        <Link label="Cancel this request" onPress={() => onCancel(item.id)} />
      )}
      {item.status === "COMPLETED" && !item.ratingCustomerToProvider ? (
        <RatingForm busy={busy} canReport={!item.disputeFlag} onRate={(value, review) => onRate(item.id, value, review)} onReport={(reason) => onReport(item.id, reason)} />
      ) : null}
    </View>
  );
}

function Receipt({ item }: { item: RoadRequest }) {
  const paid = item.payments?.find((payment) => payment.status === "PAID");
  return (
    <View style={s.receipt}>
      <Text style={s.receiptTitle}>RoadAid receipt</Text>
      <Summary label="Service" value={serviceLabel(item.serviceType)} />
      <Summary label="Total paid" value={money(item.priceKobo)} />
      <Summary
        label="Payment"
        value={
          paid
            ? item.paymentMode === "CASH" || paid.gateway === "MANUAL" ? "Cash to responder" : `${paid.gateway} · ${paid.reference}`
            : PAYMENT_LABELS[item.paymentStatus] ?? item.paymentStatus
        }
      />
      <Summary
        label="Completed"
        value={item.completedAt ? new Date(item.completedAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" }) : "Completion recorded"}
      />
    </View>
  );
}

const s = StyleSheet.create({
  history: { padding: 16, gap: 6, borderWidth: 1, borderColor: "#DADDD8", borderRadius: 14, backgroundColor: colors.white },
  done: { flexDirection: "row", alignItems: "center", gap: 12, marginTop: 10 },
  doneIcon: { width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", backgroundColor: colors.green },
  doneTitle: { flex: 1, color: colors.ink, fontSize: 22, lineHeight: 27, fontWeight: "800" },
  between: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  historyIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 11 },
  historyIcon: { width: 44, height: 44, borderRadius: 10, alignItems: "center", justifyContent: "center", backgroundColor: colors.ink },
  historyCode: { color: colors.slate, fontSize: 13, fontWeight: "600", fontVariant: ["tabular-nums"] },
  historyService: { color: colors.ink, fontSize: 16, fontWeight: "700", marginTop: 2, fontVariant: ["tabular-nums"] },
  status: { alignSelf: "flex-start", overflow: "hidden", color: "#7A4B00", backgroundColor: "#FFF1D6", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, fontSize: 12, fontWeight: "700" },
  statusDone: { color: "#17603A", backgroundColor: "#E4F3EA" },
  statusClosed: { color: "#4B535D", backgroundColor: colors.chip },
  receipt: { marginTop: 10, paddingHorizontal: 14, paddingVertical: 6, backgroundColor: colors.white, borderWidth: 1, borderColor: "#DADDD8", borderRadius: 12 },
  receiptTitle: { color: colors.ink, fontSize: 16, fontWeight: "800", marginTop: 8, marginBottom: 2 },
});
