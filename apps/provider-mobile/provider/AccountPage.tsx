import React, { useState } from "react";
import { Image, Linking, Pressable, RefreshControl, ScrollView, StatusBar, StyleSheet, Text, View } from "react-native";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { ArrowLeft, ChevronRight, ExternalLink, FileText, LogOut, MessageCircle, Phone, ShieldCheck, User } from "lucide-react-native";
import { PRIVACY_POLICY_URL, SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_E164, SUPPORT_WHATSAPP_URL } from "@roadaid/shared";
import { showDialog } from "../Dialog";
import { Button, Field, NewsOptIn, Notice, Summary } from "../ui";
import { colors } from "../ui/theme";
import { DOCUMENT_NAMES, isOnline, money, readable, SERVICE_NAMES } from "./helpers";
import type { BankAccount, InboxNotification, Payout, Profile, ProviderJobHistory, Wallet } from "./types";

type Tab = "earnings" | "jobs" | "inbox" | "account";
type Bank = { bankName: string; accountNumber: string; accountName: string };

const TABS: Array<{ id: Tab; label: string }> = [
  { id: "earnings", label: "Earnings" },
  { id: "jobs", label: "Jobs" },
  { id: "inbox", label: "Inbox" },
  { id: "account", label: "Account" },
];
const lagosDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(date);
const shortDate = (value: string) => new Date(value).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" });
const signed = (kobo: number) => `${kobo < 0 ? "−" : ""}${money(Math.abs(kobo))}`;

async function openOrExplain(url: string, fallback: string) {
  try { await Linking.openURL(url); } catch { showDialog("Could not open", fallback); }
}

/**
 * An approved provider's account: a fixed header with four tabs instead of one long page.
 * Going online, offers and the active job live in the job center, so they are not repeated here.
 */
export function AccountPage(props: {
  profile: Profile;
  wallet?: Wallet;
  payouts: Payout[];
  jobs: ProviderJobHistory[];
  notifications: InboxNotification[];
  bank: Bank; onBank: (value: Bank) => void;
  payoutNaira: string; onPayoutNaira: (value: string) => void;
  busy: boolean;
  error?: string;
  onBack: () => void;
  onRefresh: () => Promise<void>;
  onSaveBank: () => Promise<boolean>;
  onRequestPayout: () => Promise<boolean>;
  onRateCustomer: (requestId: string, rating: number) => void;
  onReadAll: () => void;
  onRead: (item: InboxNotification) => void;
  onUpload: (docType: string) => void;
  onCustomerMode: () => void;
  onSignOut: () => void;
  onDeleteAccount: () => void;
}) {
  const { profile, notifications } = props;
  const [tab, setTab] = useState<Tab>("earnings");
  const [refreshing, setRefreshing] = useState(false);
  const unread = notifications.filter((item) => !item.readAt).length;
  const service = profile.services[0];
  const online = isOnline(profile.availability);

  async function refresh() {
    setRefreshing(true);
    try { await props.onRefresh(); } finally { setRefreshing(false); }
  }

  return (
    <SafeAreaProvider style={{ flex: 1 }}>
      <SafeAreaView style={s.safe} edges={["top", "right", "left"]}>
        <StatusBar barStyle="light-content" />
        <View style={s.header}>
          <View style={s.headerRow}>
            <Pressable accessibilityRole="button" accessibilityLabel="Back to job center" onPress={props.onBack} hitSlop={12} style={s.back}>
              <ArrowLeft color={colors.white} size={22} />
            </Pressable>
            <Image source={require("../assets/roadaid-mark.png")} style={s.logo} resizeMode="contain" accessibilityIgnoresInvertColors />
            <View style={s.headerCopy}>
              <Text style={s.name} numberOfLines={1}>{profile.businessName || "Your account"}</Text>
              <Text style={s.sub} numberOfLines={1}>{service ? SERVICE_NAMES[service.serviceType] ?? service.serviceType : "Provider"} · <Text style={s.approved}>Approved</Text></Text>
            </View>
            <View style={[s.chip, online && s.chipOnline]}><Text style={[s.chipText, online && s.chipTextOnline]}>{online ? "Online" : "Offline"}</Text></View>
          </View>
          <View style={s.tabs} accessibilityRole="tablist">
            {TABS.map((item) => {
              const selected = tab === item.id;
              return (
                <Pressable key={item.id} accessibilityRole="tab" accessibilityState={{ selected }} accessibilityLabel={item.id === "inbox" && unread ? `Inbox, ${unread} unread` : item.label} onPress={() => setTab(item.id)} style={[s.tab, selected && s.tabOn]}>
                  <Text style={[s.tabText, selected && s.tabTextOn]}>{item.label}{item.id === "inbox" && unread ? <Text style={s.badge}> {unread}</Text> : null}</Text>
                </Pressable>
              );
            })}
          </View>
        </View>
        <ScrollView contentContainerStyle={s.body} refreshControl={<RefreshControl refreshing={refreshing} onRefresh={() => void refresh()} tintColor={colors.ink} />}>
          {props.error ? <Notice title="We could not continue" body={props.error} warning /> : null}
          {tab === "earnings" && <EarningsTab {...props} />}
          {tab === "jobs" && <JobsTab jobs={props.jobs} onRate={props.onRateCustomer} />}
          {tab === "inbox" && <InboxTab notifications={notifications} onReadAll={props.onReadAll} onRead={props.onRead} />}
          {tab === "account" && <AccountTab {...props} />}
        </ScrollView>
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

function EarningsTab({ profile, wallet, payouts, bank, onBank, payoutNaira, onPayoutNaira, busy, onSaveBank, onRequestPayout }: React.ComponentProps<typeof AccountPage>) {
  const [editingBank, setEditingBank] = useState(false);
  const [askingPayout, setAskingPayout] = useState(false);
  const [savedBank, setSavedBank] = useState<BankAccount | undefined>(profile.bankAccounts?.[0]);
  const todayKey = lagosDay(new Date());
  const today = wallet?.entries.filter((entry) => entry.amountKobo > 0 && lagosDay(new Date(entry.createdAt)) === todayKey) ?? [];
  const todayKobo = today.reduce((total, entry) => total + entry.amountKobo, 0);
  const due = wallet?.cashCommissionDueKobo ?? 0;
  const limit = wallet?.cashCommissionLimitKobo ?? 0;
  const usedPercent = limit > 0 ? Math.min(100, Math.round((due * 100) / limit)) : 0;
  const payoutWaiting = payouts.some((payout) => payout.status === "REQUESTED");
  // Activity: ledger entries and payout requests together, newest first.
  const activity = [
    ...(wallet?.entries ?? []).map((entry) => ({ id: entry.id, title: entry.description, meta: shortDate(entry.createdAt), at: entry.createdAt, amount: signed(entry.amountKobo), negative: entry.amountKobo < 0 })),
    ...payouts.map((payout) => ({ id: payout.id, title: "Payout request", meta: `${shortDate(payout.requestedAt)} · ${readable(payout.status)}`, at: payout.requestedAt, amount: money(payout.amountKobo), negative: false })),
  ].sort((a, b) => Date.parse(b.at) - Date.parse(a.at)).slice(0, 6);

  async function saveBank() {
    if (await onSaveBank()) { setSavedBank({ ...bank }); setEditingBank(false); }
  }
  async function sendPayout() {
    if (await onRequestPayout()) setAskingPayout(false);
  }
  function startPayout() {
    if (!savedBank) { setEditingBank(true); showDialog("Add your bank account first", "Payouts go to the bank account saved below."); return; }
    if (payoutWaiting) { showDialog("A payout is already waiting", "RoadAid Operations reviews one payout request at a time."); return; }
    setAskingPayout(true);
  }

  return (
    <>
      <View style={[s.card, s.balance]}>
        <Text style={s.balanceLabel}>Available balance</Text>
        <Text style={s.balanceValue}>{signed(wallet?.balanceKobo ?? 0)}</Text>
        <View style={s.balanceRow}>
          <Text style={s.balanceMeta}>Today {money(todayKobo)} · {today.length} {today.length === 1 ? "job" : "jobs"}</Text>
          <Pressable accessibilityRole="button" onPress={startPayout} hitSlop={8}><Text style={s.balanceAction}>Request payout ›</Text></Pressable>
        </View>
        {askingPayout ? (
          <View style={s.inlineForm}>
            <Field label="Amount (whole naira)" value={payoutNaira} onChangeText={(value) => onPayoutNaira(value.replace(/\D/g, ""))} keyboardType="number-pad" />
            <Button label="Send payout request" onPress={() => void sendPayout()} busy={busy} disabled={!payoutNaira} />
            <Pressable accessibilityRole="button" onPress={() => setAskingPayout(false)} style={s.textButton}><Text style={s.balanceMeta}>Cancel</Text></Pressable>
          </View>
        ) : null}
      </View>

      {due > 0 || wallet?.commissionBlocked ? (
        <View style={[s.card, wallet?.commissionBlocked && s.cardWarning]}>
          <View style={s.row}><Text style={s.strong}>Cash commission owed</Text><Text style={[s.strong, s.amount]}>{money(due)}</Text></View>
          <View style={s.meter} accessibilityLabel={`${usedPercent}% of your commission limit used`}><View style={[s.meterFill, { width: `${usedPercent}%` }, wallet?.commissionBlocked && s.meterBlocked]} /></View>
          <Text style={s.muted}>{wallet?.commissionBlocked ? "Offers are paused. Transfer what you owe to go online again." : `${money(wallet?.cashCommissionRemainingKobo ?? 0)} left before offers pause · limit ${money(limit)}`}</Text>
          <Text style={[s.section, s.sectionInCard]}>PAY BY BANK TRANSFER</Text>
          {wallet?.settlementAccount ? (
            <View style={s.transferBox}>
              <Summary label="Bank" value={wallet.settlementAccount.bankName} />
              <Summary label="Account number" value={wallet.settlementAccount.accountNumber} />
              <Summary label="Account name" value={wallet.settlementAccount.accountName} />
              <Summary label="Narration / reference" value={wallet.transferReference} />
            </View>
          ) : (
            <Text style={s.muted}>RoadAid’s bank details will appear here. Until then, contact support on WhatsApp for where to pay.</Text>
          )}
          <Text style={[s.muted, s.gapTop]}>Transfer {money(due)} in one go, or part of it. Put {wallet?.transferReference ?? "your reference"} in the narration so Finance knows it is from you. Your balance updates once Finance confirms the money has arrived, usually within one working day.</Text>
          {wallet?.cashCommissions.map((commission) => (
            <View key={commission.requestId} style={[s.row, s.divided]}>
              <View style={s.flex}><Text style={s.strong} numberOfLines={1}>{commission.code}</Text><Text style={s.muted}>Cash job</Text></View>
              <Text style={s.amount}>{money(commission.amountKobo)}</Text>
            </View>
          ))}
        </View>
      ) : null}

      <Text style={s.section}>RECENT ACTIVITY</Text>
      <View style={s.list}>
        {activity.length ? activity.map((item, index) => (
          <View key={item.id} style={[s.row, s.listRow, index > 0 && s.divided]}>
            <View style={s.flex}><Text style={s.rowTitle} numberOfLines={1}>{item.title}</Text><Text style={s.muted}>{item.meta}</Text></View>
            <Text style={[s.amount, item.negative && s.negative]}>{item.amount}</Text>
          </View>
        )) : <Text style={[s.muted, s.empty]}>Completed jobs and payouts will appear here.</Text>}
      </View>

      <Text style={s.section}>PAYOUT ACCOUNT</Text>
      <View style={s.card}>
        {editingBank || !savedBank ? (
          <>
            <Field label="Bank name" value={bank.bankName} onChangeText={(bankName) => onBank({ ...bank, bankName })} maxLength={100} />
            <Field label="10-digit account number" value={bank.accountNumber} onChangeText={(accountNumber) => onBank({ ...bank, accountNumber: accountNumber.replace(/\D/g, "").slice(0, 10) })} keyboardType="number-pad" />
            <Field label="Account name" value={bank.accountName} onChangeText={(accountName) => onBank({ ...bank, accountName })} maxLength={255} />
            <Button label="Save bank account" onPress={() => void saveBank()} busy={busy} disabled={!bank.bankName.trim() || bank.accountNumber.length !== 10 || !bank.accountName.trim()} />
            {savedBank ? <Pressable accessibilityRole="button" onPress={() => setEditingBank(false)} style={s.textButton}><Text style={s.muted}>Cancel</Text></Pressable> : null}
          </>
        ) : (
          <View style={s.row}>
            <View style={s.flex}><Text style={s.strong}>{savedBank.bankName} ·· {savedBank.accountNumber.slice(-4)}</Text><Text style={s.muted}>{savedBank.accountName}</Text></View>
            <Pressable accessibilityRole="button" accessibilityLabel="Change bank account" onPress={() => { onBank({ bankName: savedBank.bankName, accountNumber: savedBank.accountNumber, accountName: savedBank.accountName }); setEditingBank(true); }} style={s.ghost}><Text style={s.ghostText}>Change</Text></Pressable>
          </View>
        )}
      </View>
    </>
  );
}

function JobsTab({ jobs, onRate }: { jobs: ProviderJobHistory[]; onRate: (requestId: string, rating: number) => void }) {
  if (!jobs.length) return <Notice title="No jobs yet" body="Completed and cancelled jobs will appear here." />;
  return (
    <View style={s.list}>
      {jobs.map((job, index) => (
        <View key={job.id} style={[s.listRow, index > 0 && s.divided]}>
          <View style={s.row}>
            <View style={s.flex}>
              <Text style={s.rowTitle} numberOfLines={1}>{SERVICE_NAMES[job.serviceType] ?? job.serviceType} · {job.code}</Text>
              <Text style={s.muted} numberOfLines={1}>{job.pickupAddress}</Text>
              <Text style={s.muted}>{job.completedAt ? shortDate(job.completedAt) : readable(job.status)}{job.paymentMode === "CASH" ? " · Cash" : ""}</Text>
            </View>
            <View style={s.alignEnd}>
              <Text style={s.amount}>{money(job.priceKobo)}</Text>
              <Text style={[s.muted, job.status === "COMPLETED" ? s.good : undefined]}>{job.status === "COMPLETED" ? "Completed" : "Cancelled"}</Text>
            </View>
          </View>
          {job.status === "COMPLETED" && !job.providerRatingToCustomer ? (
            <View style={[s.row, s.gapTop]}>
              <Text style={s.muted}>Rate the customer</Text>
              <View style={s.stars}>
                {[1, 2, 3, 4, 5].map((rating) => (
                  <Pressable key={rating} accessibilityRole="button" accessibilityLabel={`Rate customer ${rating} of 5`} onPress={() => onRate(job.id, rating)} hitSlop={4} style={s.star}><Text style={s.starText}>☆</Text></Pressable>
                ))}
              </View>
            </View>
          ) : job.providerRatingToCustomer ? <Text style={[s.muted, s.gapTop]}>You rated the customer {"★".repeat(job.providerRatingToCustomer)}</Text> : null}
        </View>
      ))}
    </View>
  );
}

function InboxTab({ notifications, onReadAll, onRead }: { notifications: InboxNotification[]; onReadAll: () => void; onRead: (item: InboxNotification) => void }) {
  if (!notifications.length) return <Notice title="You’re all caught up" body="Offer, payment and account updates will appear here." />;
  const items = notifications.slice(0, 30);
  return (
    <>
      {notifications.some((item) => !item.readAt) ? (
        <Pressable accessibilityRole="button" onPress={onReadAll} style={s.readAll}><Text style={s.link}>Mark all as read</Text></Pressable>
      ) : null}
      <View style={s.list}>
        {items.map((item, index) => (
          <Pressable key={item.id} accessibilityRole="button" accessibilityLabel={`${item.readAt ? "" : "Unread. "}${item.title}. ${item.body}`} onPress={() => !item.readAt && onRead(item)} style={[s.listRow, s.inboxRow, index > 0 && s.divided]}>
            <View style={[s.dot, !item.readAt && s.dotOn]} />
            <View style={s.flex}>
              <Text style={[s.rowTitle, !item.readAt && s.strong]}>{item.title}</Text>
              <Text style={s.muted}>{item.body}</Text>
              <Text style={[s.muted, s.small]}>{shortDate(item.createdAt)}</Text>
            </View>
          </Pressable>
        ))}
      </View>
    </>
  );
}

function AccountTab({ profile, onUpload, onCustomerMode, onSignOut, onDeleteAccount }: React.ComponentProps<typeof AccountPage>) {
  const accepted = profile.documents.filter((doc) => doc.status === "APPROVED").length;
  const sentBack = profile.documents.filter((doc) => doc.status === "REJECTED");
  const [showDocs, setShowDocs] = useState(sentBack.length > 0);
  return (
    <>
      <Text style={[s.section, s.firstSection]}>VERIFICATION</Text>
      <View style={s.list}>
        {profile.services.map((item) => (
          <View key={item.id} style={[s.row, s.listRow]}><Text style={s.rowTitle}>{SERVICE_NAMES[item.serviceType] ?? item.serviceType}</Text><Text style={item.status === "APPROVED" ? s.good : s.muted}>{readable(item.status)}</Text></View>
        ))}
        <Pressable accessibilityRole="button" accessibilityState={{ expanded: showDocs }} onPress={() => setShowDocs(!showDocs)} style={[s.row, s.listRow, s.divided]}>
          <Text style={s.rowTitle}>Documents</Text>
          <Text style={sentBack.length ? s.warn : s.good}>{sentBack.length ? `${sentBack.length} to upload again` : `${accepted} accepted`} {showDocs ? "▴" : "▾"}</Text>
        </Pressable>
        {showDocs ? profile.documents.map((doc) => (
          <View key={doc.id} style={[s.listRow, s.divided]}>
            <View style={s.row}>
              <View style={[s.rowIcon]}><FileText color={colors.ink} size={16} /></View>
              <Text style={[s.rowTitle, s.flex]}>{DOCUMENT_NAMES[doc.docType] ?? readable(doc.docType)}</Text>
              <Text style={doc.status === "REJECTED" ? s.warn : doc.status === "APPROVED" ? s.good : s.muted}>{doc.status === "REJECTED" ? "Upload again" : doc.status === "APPROVED" ? "Accepted" : "Being checked"}</Text>
            </View>
            {doc.status === "REJECTED" ? <>
              {doc.note ? <Text style={[s.muted, s.gapTop]}>{doc.note}</Text> : null}
              <Pressable accessibilityRole="button" onPress={() => onUpload(doc.docType)} style={[s.ghost, s.gapTop, s.selfStart]}><Text style={s.ghostText}>Upload a new copy</Text></Pressable>
            </> : null}
          </View>
        )) : null}
      </View>

      <Text style={s.section}>HELP</Text>
      <View style={s.list}>
        <MenuRow icon={<MessageCircle color={colors.ink} size={18} />} label="Chat on WhatsApp" onPress={() => void openOrExplain(SUPPORT_WHATSAPP_URL, `WhatsApp could not be opened. Message us on ${SUPPORT_PHONE_DISPLAY}.`)} />
        <MenuRow divided icon={<Phone color={colors.ink} size={18} />} label={`Call ${SUPPORT_PHONE_DISPLAY}`} onPress={() => void openOrExplain(`tel:${SUPPORT_PHONE_E164}`, `Calls are not available on this device. Our number is ${SUPPORT_PHONE_DISPLAY}.`)} />
      </View>

      <Text style={s.section}>NOTIFICATIONS</Text>
      <View style={s.list}><NewsOptIn /></View>

      <Text style={s.section}>APP</Text>
      <View style={s.list}>
        <MenuRow icon={<User color={colors.ink} size={18} />} label="Switch to customer mode" onPress={onCustomerMode} />
        <MenuRow divided icon={<ShieldCheck color={colors.ink} size={18} />} label="Privacy policy" external onPress={() => void openOrExplain(PRIVACY_POLICY_URL, "Open roadaid.ng/privacy in your browser.")} />
        <MenuRow divided icon={<LogOut color={colors.ink} size={18} />} label="Sign out" onPress={onSignOut} />
      </View>
      <Pressable accessibilityRole="button" onPress={onDeleteAccount} style={s.delete}><Text style={s.deleteText}>Delete my account</Text></Pressable>
    </>
  );
}

function MenuRow({ icon, label, onPress, divided, external }: { icon: React.ReactNode; label: string; onPress: () => void; divided?: boolean; external?: boolean }) {
  return (
    <Pressable accessibilityRole={external ? "link" : "button"} accessibilityLabel={label} onPress={onPress} style={[s.row, s.listRow, divided && s.divided]}>
      <View style={s.rowIcon}>{icon}</View>
      <Text style={[s.rowTitle, s.flex]}>{label}</Text>
      {external ? <ExternalLink color={colors.muted} size={17} /> : <ChevronRight color={colors.muted} size={18} />}
    </Pressable>
  );
}

const s = StyleSheet.create({
  safe: { flex: 1, backgroundColor: colors.ink },
  header: { backgroundColor: colors.ink, paddingHorizontal: 16, paddingTop: 10 },
  headerRow: { flexDirection: "row", alignItems: "center", gap: 10 },
  back: { width: 36, height: 36, alignItems: "center", justifyContent: "center", marginLeft: -6 },
  logo: { width: 30, height: 30 },
  headerCopy: { flex: 1, minWidth: 0 },
  name: { color: colors.white, fontSize: 17, fontWeight: "800" },
  sub: { color: "#B9BEC6", fontSize: 13, marginTop: 1 },
  approved: { color: "#64CF99", fontWeight: "700" },
  chip: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 9, backgroundColor: "#2A2F37" },
  chipOnline: { backgroundColor: "#1F7A4D" },
  chipText: { color: "#D5D9DE", fontSize: 12, fontWeight: "700" },
  chipTextOnline: { color: colors.white },
  tabs: { flexDirection: "row", marginTop: 12 },
  tab: { flex: 1, alignItems: "center", paddingTop: 8, paddingBottom: 11, borderBottomWidth: 3, borderBottomColor: "transparent", minHeight: 44, justifyContent: "center" },
  tabOn: { borderBottomColor: colors.amber },
  tabText: { color: "#B9BEC6", fontSize: 14, fontWeight: "600" },
  tabTextOn: { color: colors.white, fontWeight: "800" },
  badge: { color: colors.amber, fontWeight: "800" },
  body: { padding: 16, paddingBottom: 40, backgroundColor: colors.page, flexGrow: 1 },
  card: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 16, padding: 14, marginBottom: 12 },
  cardWarning: { borderColor: colors.danger },
  balance: { backgroundColor: colors.ink, borderColor: colors.ink },
  balanceLabel: { color: "#B9BEC6", fontSize: 13 },
  balanceValue: { color: colors.white, fontSize: 30, fontWeight: "800", marginTop: 2, marginBottom: 10, fontVariant: ["tabular-nums"] },
  balanceRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center", gap: 12 },
  balanceMeta: { color: "#B9BEC6", fontSize: 13, flexShrink: 1 },
  balanceAction: { color: colors.amber, fontSize: 14, fontWeight: "800" },
  inlineForm: { marginTop: 12, padding: 12, borderRadius: 12, backgroundColor: colors.white },
  row: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", gap: 12 },
  flex: { flex: 1, minWidth: 0 },
  alignEnd: { alignItems: "flex-end" },
  selfStart: { alignSelf: "flex-start" },
  strong: { color: colors.ink, fontSize: 15, fontWeight: "800" },
  amount: { color: colors.ink, fontSize: 15, fontWeight: "700", fontVariant: ["tabular-nums"], flexShrink: 0 },
  negative: { color: colors.danger },
  muted: { color: colors.muted, fontSize: 13, lineHeight: 18 },
  small: { fontSize: 12, marginTop: 2 },
  good: { color: colors.green, fontSize: 13, fontWeight: "700" },
  warn: { color: colors.danger, fontSize: 13, fontWeight: "700" },
  gapTop: { marginTop: 8 },
  sectionInCard: { marginTop: 16, marginLeft: 0 },
  transferBox: { borderTopWidth: 1, borderTopColor: colors.line },
  meter: { height: 8, borderRadius: 4, backgroundColor: colors.chip, overflow: "hidden", marginTop: 10, marginBottom: 8 },
  meterFill: { height: "100%", backgroundColor: colors.amber },
  meterBlocked: { backgroundColor: colors.danger },
  divided: { borderTopWidth: 1, borderTopColor: colors.line },
  pill: { backgroundColor: colors.amber, borderRadius: 11, paddingHorizontal: 14, minHeight: 40, justifyContent: "center", marginTop: 10 },
  pillText: { color: colors.ink, fontSize: 14, fontWeight: "800" },
  dim: { opacity: 0.45 },
  section: { color: colors.muted, fontSize: 12, fontWeight: "800", letterSpacing: 0.8, marginTop: 10, marginBottom: 8, marginLeft: 2 },
  firstSection: { marginTop: 0 },
  list: { backgroundColor: colors.white, borderWidth: 1, borderColor: colors.line, borderRadius: 16, paddingHorizontal: 14, marginBottom: 12 },
  listRow: { paddingVertical: 12, minHeight: 48 },
  rowTitle: { color: colors.ink, fontSize: 15 },
  rowIcon: { width: 32, height: 32, borderRadius: 9, backgroundColor: colors.chip, alignItems: "center", justifyContent: "center" },
  empty: { paddingVertical: 16 },
  ghost: { borderWidth: 1, borderColor: colors.border, borderRadius: 10, paddingHorizontal: 12, minHeight: 38, justifyContent: "center", backgroundColor: colors.white },
  ghostText: { color: colors.ink, fontWeight: "700", fontSize: 14 },
  textButton: { minHeight: 40, alignItems: "center", justifyContent: "center" },
  stars: { flexDirection: "row", gap: 2 },
  star: { width: 34, height: 34, alignItems: "center", justifyContent: "center" },
  starText: { fontSize: 22, color: colors.amberDeep },
  readAll: { alignSelf: "flex-end", minHeight: 36, justifyContent: "center", marginBottom: 6 },
  link: { color: colors.ink, fontWeight: "700", textDecorationLine: "underline" },
  inboxRow: { flexDirection: "row", gap: 10 },
  dot: { width: 8, height: 8, borderRadius: 4, marginTop: 7 },
  dotOn: { backgroundColor: colors.amberDeep },
  delete: { alignItems: "center", minHeight: 48, justifyContent: "center", marginTop: 4 },
  deleteText: { color: colors.danger, fontWeight: "700", fontSize: 15 },
});
