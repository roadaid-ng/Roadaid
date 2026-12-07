import React from "react";
import { Pressable, Text, View } from "react-native";
import { Link, mutedText, Notice, noticeStyles, Summary } from "../ui";
import { colors } from "../ui/theme";
import { money, SERVICE_NAMES } from "./helpers";
import { pageStyles as p } from "./PageShell";
import { navStyles } from "./styles";
import type { InboxNotification, ProviderJobHistory } from "./types";

const n = noticeStyles("provider");

/** The provider's latest notifications on the account page. */
export function NotificationsPanel({ notifications, onReadAll, onRead }: { notifications: InboxNotification[]; onReadAll: () => void; onRead: (item: InboxNotification) => void }) {
  return (
    <>
      <Text style={p.section}>NOTIFICATIONS</Text>
      <Link label="Mark all notifications as read" onPress={onReadAll} />
      {notifications.length ? notifications.slice(0, 20).map((item) => <Pressable key={item.id} accessibilityRole="button" onPress={() => onRead(item)} style={[n.notice, !item.readAt && { borderColor: colors.amberDeep }]}><Text style={n.noticeTitle}>{item.title}{item.readAt ? "" : " · New"}</Text><Text style={n.noticeBody}>{item.body}</Text><Text style={mutedText.muted}>{new Date(item.createdAt).toLocaleString("en-NG")}</Text></Pressable>) : <Notice title="You’re all caught up" body="Offer, payment, and account updates will appear here." />}
    </>
  );
}

/** Completed and cancelled jobs, with the provider's rating of the customer. */
export function JobHistoryPanel({ jobs, onRateCustomer }: { jobs: ProviderJobHistory[]; onRateCustomer: (requestId: string, rating: number) => void }) {
  return (
    <>
      <Text style={p.section}>JOB HISTORY</Text>
      {jobs.length ? jobs.map((item) => (
        <View key={item.id} style={n.notice}>
          <Text style={n.noticeTitle}>{SERVICE_NAMES[item.serviceType] ?? item.serviceType} · {item.code}</Text>
          <Text style={n.noticeBody}>{item.pickupAddress}</Text>
          <Summary label="Customer" value={item.beneficiaryName ?? item.customer?.fullName ?? "RoadAid customer"} />
          <Summary label="Earning basis" value={money(item.priceKobo)} />
          {item.status === "COMPLETED" && !item.providerRatingToCustomer ? <>
            <Text style={mutedText.muted}>Rate the customer after this completed handoff.</Text>
            <View style={p.row}>{[1, 2, 3, 4, 5].map((rating) => <Pressable key={rating} accessibilityRole="button" accessibilityLabel={`Rate customer ${rating} stars`} onPress={() => onRateCustomer(item.id, rating)} style={navStyles.providerNavAction}><Text style={navStyles.providerNavText}>{rating}★</Text></Pressable>)}</View>
          </> : item.providerRatingToCustomer ? <Summary label="Your customer rating" value={`${item.providerRatingToCustomer}/5`} /> : null}
        </View>
      )) : <Notice title="No completed jobs" body="Completed and cancelled jobs will appear here." />}
    </>
  );
}
