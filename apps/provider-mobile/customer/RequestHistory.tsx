import React from "react";
import { StyleSheet, Text, View } from "react-native";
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
        <View style={s.historyIdentity}><View style={s.historyIcon}><ServiceIcon service={item.serviceType as ServiceType} size={22} /></View><View><Text style={s.historyCode}>{item.code}</Text><Text style={s.historyService}>{serviceLabel(item.serviceType)} · {money(item.priceKobo)}</Text></View></View>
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
  history: { padding: 15, borderWidth: 1, borderColor: "#DDE0DB", borderRadius: 16, backgroundColor: colors.white },
  between: { flexDirection: "row", justifyContent: "space-between", gap: 12 },
  historyIdentity: { flex: 1, minWidth: 0, flexDirection: "row", alignItems: "center", gap: 11 },
  historyIcon: { width: 44, height: 44, borderRadius: 13, alignItems: "center", justifyContent: "center", backgroundColor: colors.cream },
  historyCode: { color: colors.ink, fontWeight: "900" },
  historyService: { color: colors.ink, fontWeight: "800", marginTop: 3 },
  status: { alignSelf: "flex-start", overflow: "hidden", color: colors.brownDark, backgroundColor: "#FCE8BC", paddingHorizontal: 10, paddingVertical: 5, borderRadius: 999, fontSize: 12, fontWeight: "900" },
  statusDone: { color: "#17603A", backgroundColor: "#DDF3E6" },
  statusClosed: { color: "#4B535D", backgroundColor: "#E8EBE6" },
  receipt: { marginTop: 14, padding: 16, backgroundColor: colors.white, borderWidth: 1, borderColor: "#D5D8D3", borderRadius: 14 },
  receiptTitle: { color: colors.ink, fontSize: 18, fontWeight: "900", marginBottom: 4 },
});
