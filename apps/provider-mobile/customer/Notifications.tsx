import React from "react";
import { Pressable, Text } from "react-native";
import { Link, mutedText, Notice, noticeStyles } from "../ui";
import { colors } from "../ui/theme";
import { Section } from "./Section";
import type { InboxNotification } from "./types";

const n = noticeStyles("customer");

/** The customer's notification inbox. */
export function Notifications({ notifications, onReadAll, onRead }: { notifications: InboxNotification[]; onReadAll: () => void; onRead: (item: InboxNotification) => void }) {
  return (
    <Section title="Notifications" intro="Important request, payment, safety, and account updates stay here even after the push alert closes.">
      <Link label="Mark all as read" onPress={onReadAll} />
      {notifications.length ? notifications.map((item) => (
        <Pressable key={item.id} accessibilityRole="button" onPress={() => onRead(item)} style={[n.notice, !item.readAt && { borderColor: colors.amberDeep }]}>
          <Text style={n.noticeTitle}>{item.title}{item.readAt ? "" : " · New"}</Text>
          <Text style={n.noticeBody}>{item.body}</Text>
          <Text style={mutedText.muted}>{new Date(item.createdAt).toLocaleString("en-NG")}</Text>
        </Pressable>
      )) : <Notice title="You’re all caught up" body="New request and payment updates will appear here." />}
    </Section>
  );
}
