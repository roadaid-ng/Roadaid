"use client";
import { label } from "./labels";

import { useCallback, useEffect, useRef, useState } from "react";
import { PricingEditor, type CommissionSetting, type PriceRule, type PricingSave } from "./PricingEditor";
import { ProviderReview, type ReviewCheck, type ReviewProvider } from "./ProviderReview";
import { Newsletters } from "./Newsletters";
import { MoneyTodayCard, type MoneyToday } from "./MoneyToday";
import { Waitlist } from "./Waitlist";
import { CommissionTransfers } from "./CommissionTransfers";
import { AdminUsers, type AdminUser } from "./AdminUsers";
import { PhoneHeader, PhoneTabs } from "./PhoneHeader";
import Image from "next/image";
import { Check, X, ReceiptText, SlidersHorizontal, Activity, Banknote, Download, MapPin, MessageSquareText, LayoutDashboard, UserRoundCheck, Search, Settings2, ScrollText, Users, LogOut, KeyRound, ChevronDown, ChevronRight, Phone } from "lucide-react";
import { APIProvider, Map, AdvancedMarker } from "@vis.gl/react-google-maps";
import { io } from "socket.io-client";

function apiBaseUrl(value?: string) {
  const base = (value ?? "http://localhost:3000").replace(/\/+$/, "");
  return base.endsWith("/v1") ? base : `${base}/v1`;
}

const API = apiBaseUrl(process.env.NEXT_PUBLIC_API_URL);
const ADMIN_TOKEN_KEY = "roadaid-admin-token";
const ADMIN_REFRESH_KEY = "roadaid-admin-refresh";
const SESSION_EXPIRED_EVENT = "roadaid:admin-session-expired";
const SESSION_RENEWED_EVENT = "roadaid:admin-session-renewed";
const SESSION_EXPIRED_MESSAGE = "Your session expired. Sign in again to continue.";
const UNREACHABLE_MESSAGE = "RoadAid can't be reached. Check your connection; the page will update when it is back.";
type Provider = ReviewProvider;
type DispatchSetting = { id: string; serviceType: string; offerTimeoutSeconds: number; searchRadiusKm: number; maxOffers: number; candidateShortlistSize: number; staleLocationSeconds: number; maxSearchDurationSeconds: number };
type RequestEvent = {
  id: string;
  type: string;
  actorType: string;
  createdAt: string;
};
type RoadRequest = {
  id: string;
  code: string;
  serviceType: string;
  status: string;
  paymentStatus: string;
  priceKobo: number;
  pickupAddress: string;
  createdAt: string;
  events?: RequestEvent[];
  customer?: { phone: string; fullName?: string | null };
};
type Dashboard = { moneyToday?: MoneyToday; requestsToday: number; activeJobs: number; completedToday: number; completionRateBps: number; onlineProviders: number; escalatedCount: number; revenueTodayKobo: number; avgTimeToAcceptSeconds: number; cancelledToday: number; cancellationRateBps: number; offersToday: number; offerAcceptanceRateBps: number; openSupportCases: number; pendingPayouts: number };
type LiveProvider = { providerId: string; fullName?: string | null; availability: string; lat: number; lng: number; receivedAt: string };
type LiveSnapshot = { providers: LiveProvider[]; activeRequests: Array<{ id: string; code: string; serviceType: string; status: string; pickupAddress: string; etaSeconds?: number | null; lat: number; lng: number }>; serverNow: string };
type Payment = { id: string; requestId: string; reference: string; amountKobo: number; status: string; gateway: string; paidAt?: string | null; request: { code: string; serviceType: string; status: string; paymentStatus: string } };
type Payout = { id: string; amountKobo: number; status: string; requestedAt: string; paidReference?: string | null; provider: { user: { fullName?: string | null; phone: string } } };
type AdminRole = "SUPER_ADMIN" | "OPERATIONS" | "FINANCE";
type SupportCase = { id: string; requestId?: string | null; subject: string; message: string; status: string; createdAt: string; user: { fullName?: string | null; phone: string; role: string } };
type Customer = { id: string; phone: string; email?: string | null; fullName?: string | null; status: string; createdAt: string; _count: { serviceRequests: number; customerVehicles: number } };
type AuditLog = { id: string; actorRole: string; action: string; entityType: string; entityId: string; createdAt: string };
type AdminNotification = { id: string; title: string; body: string; readAt?: string | null; createdAt: string; user: { fullName?: string | null; phone: string; role: string } };
type AdminView = "overview" | "requests" | "providers" | "customers" | "finance" | "support" | "newsletter" | "waitlist" | "settings" | "audit" | "admins";

const FINANCE_TABS = [{ id: "commission", label: "Commission" }, { id: "payments", label: "Payments" }, { id: "payouts", label: "Payouts" }, { id: "reports", label: "Reports" }] as const;
type FinanceTab = (typeof FINANCE_TABS)[number]["id"];
const AUDIT_TABS = [{ id: "changes", label: "Admin changes" }, { id: "notifications", label: "Notifications" }] as const;
type AuditTab = (typeof AUDIT_TABS)[number]["id"];

/** Below 1024 px the portal uses its phone layout: a menu button, lists in place of tables, and records as their own page. */
const isPhoneLayout = () => window.matchMedia("(max-width: 1023px)").matches;

function sessionFromToken(token: string): { role: AdminRole; expiresAt: number; userId?: string } | undefined {
  try {
    const payload = token.split(".")[1].replace(/-/g, "+").replace(/_/g, "/");
    const decoded = JSON.parse(atob(payload.padEnd(Math.ceil(payload.length / 4) * 4, "="))) as {
      adminRole?: AdminRole;
      exp?: number;
      userId?: string;
    };
    if (!decoded.adminRole || !decoded.exp) return undefined;
    return { role: decoded.adminRole, expiresAt: decoded.exp * 1000, userId: decoded.userId };
  } catch {
    return undefined;
  }
}

function expireAdminSession() {
  localStorage.removeItem(ADMIN_TOKEN_KEY);
  localStorage.removeItem(ADMIN_REFRESH_KEY);
  window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
}

const isFresh = (token: string | null, marginMs = 30_000) => Boolean(token && (sessionFromToken(token)?.expiresAt ?? 0) > Date.now() + marginMs);

let renewal: Promise<string> | undefined;

/**
 * Swaps the saved refresh token for a new session, so admins are not signed out every 15 minutes.
 * Callers that arrive together share one renewal. The session ends only when the server refuses it, not when it cannot be reached.
 */
function renewSession(): Promise<string> {
  renewal ??= requestRenewal().finally(() => { renewal = undefined; });
  return renewal;
}

async function requestRenewal(): Promise<string> {
  const refreshToken = localStorage.getItem(ADMIN_REFRESH_KEY);
  if (!refreshToken) {
    expireAdminSession();
    throw new Error(SESSION_EXPIRED_MESSAGE);
  }
  const response = await fetch(`${API}/auth/refresh`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ refreshToken }) }).catch(() => undefined);
  const body = (await response?.json().catch(() => undefined)) as { accessToken?: string; refreshToken?: string } | undefined;
  // Signed out (here or in another tab) or renewed by another tab while this request was on its way.
  const current = localStorage.getItem(ADMIN_REFRESH_KEY);
  if (current !== refreshToken) {
    const saved = localStorage.getItem(ADMIN_TOKEN_KEY);
    if (current && saved && isFresh(saved)) return announceRenewal(saved);
    if (!current) throw new Error(SESSION_EXPIRED_MESSAGE);
  }
  if (response && [400, 401, 403].includes(response.status)) {
    expireAdminSession();
    throw new Error(SESSION_EXPIRED_MESSAGE);
  }
  if (!response?.ok || !body?.accessToken || !body.refreshToken) throw new Error(UNREACHABLE_MESSAGE);
  localStorage.setItem(ADMIN_TOKEN_KEY, body.accessToken);
  localStorage.setItem(ADMIN_REFRESH_KEY, body.refreshToken);
  return announceRenewal(body.accessToken);
}

function announceRenewal(token: string) {
  window.dispatchEvent(new CustomEvent(SESSION_RENEWED_EVENT, { detail: token }));
  return token;
}

/**
 * Sends a signed-in request. Browsers pause timers in a background tab, so the page's token may have run out by the time
 * the admin comes back: it is renewed before sending, and once more if the server still refuses it.
 */
async function authorizedFetch(path: string, token: string, options: RequestInit = {}): Promise<Response> {
  const saved = localStorage.getItem(ADMIN_TOKEN_KEY);
  const usable = isFresh(token) ? token : saved && isFresh(saved) ? saved : await renewSession();
  const send = (accessToken: string) =>
    fetch(`${API}${path}`, { ...options, headers: { "Content-Type": "application/json", Authorization: `Bearer ${accessToken}`, ...options.headers } })
      .catch(() => { throw new Error(UNREACHABLE_MESSAGE); });
  let response = await send(usable);
  if (response.status === 401) response = await send(await renewSession());
  if (response.status === 401) {
    expireAdminSession();
    throw new Error(SESSION_EXPIRED_MESSAGE);
  }
  return response;
}

async function call<T>(
  path: string,
  token: string,
  options: RequestInit = {},
): Promise<T> {
  const response = token
    ? await authorizedFetch(path, token, options)
    : await fetch(`${API}${path}`, { ...options, headers: { "Content-Type": "application/json", ...options.headers } });
  const body = await response.json().catch(() => ({}));
  if (!response.ok)
    throw new Error(body.message ?? "The operation could not be completed.");
  return body as T;
}

export default function AdminHomePage() {
  const [token, setToken] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [providers, setProviders] = useState<Provider[]>([]);
  const [selected, setSelected] = useState<Provider>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const [prices, setPrices] = useState<PriceRule[]>([]);
  const [dispatchSettings, setDispatchSettings] = useState<DispatchSetting[]>([]);
  const [commissionSettings, setCommissionSettings] = useState<CommissionSetting[]>([]);
  const [requests, setRequests] = useState<RoadRequest[]>([]);
  const [selectedRequest, setSelectedRequest] = useState<RoadRequest>();
  const [adminRole, setAdminRole] = useState<AdminRole>("SUPER_ADMIN");
  const [dashboard, setDashboard] = useState<Dashboard>();
  const [live, setLive] = useState<LiveSnapshot>();
  const [payments, setPayments] = useState<Payment[]>([]);
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [supportCases, setSupportCases] = useState<SupportCase[]>([]);
  const [customers, setCustomers] = useState<Customer[]>([]);
  const [auditLogs, setAuditLogs] = useState<AuditLog[]>([]);
  const [notificationHistory, setNotificationHistory] = useState<AdminNotification[]>([]);
  const [activeView, setActiveView] = useState<AdminView>("overview");
  const [financeTab, setFinanceTab] = useState<FinanceTab>("commission");
  const [auditTab, setAuditTab] = useState<AuditTab>("changes");
  const [requestQuery, setRequestQuery] = useState("");
  const [requestStatus, setRequestStatus] = useState("ALL");
  const [loadingData, setLoadingData] = useState(false);
  const [reportFrom, setReportFrom] = useState("");
  const [reportTo, setReportTo] = useState("");
  const [adminUsers, setAdminUsers] = useState<AdminUser[]>([]);
  const [liveConnected, setLiveConnected] = useState(false);
  const [lastUpdated, setLastUpdated] = useState<Date>();
  const selectedIdRef = useRef<string | undefined>(undefined);
  const loadRef = useRef<(accessToken?: string) => Promise<void>>(async () => undefined);

  const endSession = useCallback((showExpiredMessage = false) => {
    localStorage.removeItem(ADMIN_TOKEN_KEY);
    localStorage.removeItem(ADMIN_REFRESH_KEY);
    selectedIdRef.current = undefined;
    setAdminUsers([]);
    setToken("");
    setDashboard(undefined);
    setLive(undefined);
    setSelected(undefined);
    setSelectedRequest(undefined);
    setProviders([]);
    setPrices([]);
    setDispatchSettings([]);
    setCommissionSettings([]);
    setRequests([]);
    setPayments([]);
    setPayouts([]);
    setSupportCases([]);
    setCustomers([]);
    setAuditLogs([]);
    setNotificationHistory([]);
    setError(showExpiredMessage ? SESSION_EXPIRED_MESSAGE : "");
  }, []);

  useEffect(() => {
    const handleSessionExpiry = () => endSession(true);
    const handleSessionRenewal = (event: Event) => setToken((event as CustomEvent<string>).detail);
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpiry);
    window.addEventListener(SESSION_RENEWED_EVENT, handleSessionRenewal);
    return () => {
      window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpiry);
      window.removeEventListener(SESSION_RENEWED_EVENT, handleSessionRenewal);
    };
  }, [endSession]);

  useEffect(() => {
    const saved = localStorage.getItem(ADMIN_TOKEN_KEY);
    if (!saved) return;
    setToken(saved);
    setAdminRole(sessionFromToken(saved)?.role ?? "OPERATIONS");
    // An expired token is renewed by the first request.
    void load(saved).catch((caught) => setError(caught instanceof Error ? caught.message : "Unable to load dashboard data."));
    // Session bootstrap intentionally runs once; load reads the saved token passed above.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endSession]);
  useEffect(() => {
    if (!token) return;
    const session = sessionFromToken(token);
    if (!session) {
      endSession(true);
      return;
    }
    // Renew the session a minute before it runs out. If the server cannot be reached, the next request tries again.
    const renewTimer = window.setTimeout(
      () => void renewSession().catch(() => undefined),
      Math.min(Math.max(session.expiresAt - Date.now() - 60_000, 0), 2_147_483_647),
    );
    const socket = io(API.replace(/\/v1$/, ""), { auth: { token }, transports: ["websocket", "polling"] });
    let refreshTimer: ReturnType<typeof setTimeout> | undefined;
    const refresh = () => { if (refreshTimer) clearTimeout(refreshTimer); refreshTimer = setTimeout(() => void loadRef.current(token).catch(() => undefined), 500); };
    socket.on("connect", () => { setLiveConnected(true); refresh(); });
    socket.on("disconnect", () => setLiveConnected(false));
    socket.on("request.updated", refresh);
    socket.on("admin.alert", refresh);
    socket.on("provider.availability", refresh);
    socket.on("provider.updated", refresh);
    socket.on("provider.location", (position: { providerId: string; lat: number; lng: number; receivedAt: string }) => setLive((current) => current ? { ...current, providers: current.providers.map((provider) => provider.providerId === position.providerId ? { ...provider, ...position } : provider) } : current));
    // Safety net when the live connection drops: reload every 30 seconds while the tab is open, and at once when it comes back into view.
    const poll = window.setInterval(() => { if (document.visibilityState === "visible") refresh(); }, 30_000);
    const onVisible = () => { if (document.visibilityState === "visible") refresh(); };
    document.addEventListener("visibilitychange", onVisible);
    return () => { window.clearTimeout(renewTimer); window.clearInterval(poll); document.removeEventListener("visibilitychange", onVisible); if (refreshTimer) clearTimeout(refreshTimer); socket.disconnect(); setLiveConnected(false); };
    // Reconnect only when the authenticated token changes.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [endSession, token]);
  // On a phone a section, request or provider opens as a new page, so start it from the top.
  useEffect(() => {
    if (isPhoneLayout()) window.scrollTo({ top: 0, behavior: "instant" });
  }, [activeView, selected?.userId, selectedRequest?.id, financeTab, auditTab]);
  function closeProvider() {
    selectedIdRef.current = undefined;
    setSelected(undefined);
  }
  function goTo(view: AdminView) {
    if (isPhoneLayout()) {
      closeProvider();
      setSelectedRequest(undefined);
    }
    setActiveView(view);
  }
  async function act(fn: () => Promise<void>) {
    setBusy(true);
    setError("");
    try {
      await fn();
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "Unexpected error");
    } finally {
      setBusy(false);
    }
  }
  async function login(event: React.FormEvent) {
    event.preventDefault();
    await act(async () => {
      const auth = await call<{ accessToken: string; refreshToken: string; user: { adminRole: AdminRole } }>(
        "/admin/auth/login",
        "",
        { method: "POST", body: JSON.stringify({ email, password }) },
      );
      localStorage.setItem(ADMIN_TOKEN_KEY, auth.accessToken);
      localStorage.setItem(ADMIN_REFRESH_KEY, auth.refreshToken);
      setToken(auth.accessToken);
      setAdminRole(auth.user.adminRole);
      await load(auth.accessToken);
    });
  }
  async function load(accessToken = token) {
    setLoadingData(true);
    try {
      const session = sessionFromToken(accessToken);
      if (!session) {
        expireAdminSession();
        throw new Error(SESSION_EXPIRED_MESSAGE);
      }
      const role = session.role;
      setAdminRole(role);
      setDashboard(await call<Dashboard>("/admin/dashboard", accessToken));
      if (role !== "FINANCE") {
        const [providerData, priceData, dispatchData, requestData, liveData, supportData, customerData, auditData, notificationData] = await Promise.all([
          call<Provider[]>("/admin/providers", accessToken), call<PriceRule[]>("/admin/pricing", accessToken), call<DispatchSetting[]>("/admin/dispatch-settings", accessToken), call<RoadRequest[]>("/admin/requests", accessToken), call<LiveSnapshot>("/admin/live", accessToken), call<SupportCase[]>("/admin/support-cases", accessToken), call<{ items: Customer[] }>("/admin/customers", accessToken), call<{ items: AuditLog[] }>("/admin/audit-logs", accessToken), call<AdminNotification[]>("/admin/notifications", accessToken),
        ]);
        setProviders(providerData); setPrices(priceData); setDispatchSettings(dispatchData); setRequests(requestData); setLive(liveData); setSupportCases(supportData); setCustomers(customerData.items); setAuditLogs(auditData.items); setNotificationHistory(notificationData);
        if (selectedIdRef.current) await openProvider(selectedIdRef.current, accessToken);
      }
      if (role !== "OPERATIONS") {
        const [paymentData, payoutData, commissionData] = await Promise.all([call<Payment[]>("/admin/payments", accessToken), call<Payout[]>("/admin/payouts", accessToken), call<CommissionSetting[]>("/admin/commission-settings", accessToken)]);
        setPayments(paymentData); setPayouts(payoutData); setCommissionSettings(commissionData);
      }
      if (role === "SUPER_ADMIN") setAdminUsers(await call<AdminUser[]>("/admin/users", accessToken));
      setLastUpdated(new Date());
      setError((current) => (current === UNREACHABLE_MESSAGE ? "" : current));
    } finally { setLoadingData(false); }
  }
  loadRef.current = load;
  async function openProvider(id: string, accessToken = token) {
    selectedIdRef.current = id;
    const data = await call<Provider>(`/admin/providers/${id}`, accessToken);
    if (selectedIdRef.current === id) setSelected(data);
  }
  async function mutate(path: string, body?: object) {
    await act(async () => {
      await call(path, token, {
        method: "POST",
        body: body ? JSON.stringify(body) : undefined,
      });
      await load();
    });
  }
  // Stable per token, so the newsletter screen loads once instead of on every dashboard render.
  const adminApi = useCallback(<T,>(path: string, options?: RequestInit) => call<T>(path, token, options), [token]);
  /** Saves one review check without reloading the dashboard or locking the page; the caller shows the tick at once. */
  async function toggleCheck(providerId: string, check: ReviewCheck, done: boolean) {
    try {
      const result = await call<{ reviewChecks: Provider["reviewChecks"] }>(`/admin/providers/${providerId}/checks/${check}`, token, { method: "POST", body: JSON.stringify({ done }) });
      setSelected((current) => (current?.userId === providerId ? { ...current, reviewChecks: result.reviewChecks } : current));
      setProviders((current) => current.map((provider) => (provider.userId === providerId ? { ...provider, reviewChecks: result.reviewChecks } : provider)));
    } catch (caught) {
      setError(caught instanceof Error ? caught.message : "That check could not be saved. Try again.");
    }
  }
  async function savePricing(rule: PriceRule, change: PricingSave) {
    if (change.rule) await call(`/admin/pricing/${rule.serviceType}`, token, { method: "POST", body: JSON.stringify(change.rule) });
    if (change.commissionBps !== undefined) await call(`/admin/commission-settings/${rule.serviceType}`, token, { method: "POST", body: JSON.stringify({ commissionBps: change.commissionBps }) });
    await load();
  }
  async function editDispatch(setting: DispatchSetting) {
    const timeout = window.prompt(`${label(setting.serviceType)} offer timeout in seconds`, String(setting.offerTimeoutSeconds));
    if (timeout === null) return;
    const radius = window.prompt(`${label(setting.serviceType)} search radius in kilometres`, String(setting.searchRadiusKm));
    if (radius === null) return;
    const maxOffers = window.prompt(`${label(setting.serviceType)} maximum sequential offers`, String(setting.maxOffers));
    if (maxOffers === null) return;
    await mutate(`/admin/dispatch-settings/${setting.serviceType}`, { ...setting, offerTimeoutSeconds: Number(timeout), searchRadiusKm: Number(radius), maxOffers: Number(maxOffers) });
  }
  async function editCommission(setting: CommissionSetting) {
    const percent = window.prompt(`${label(setting.serviceType)} platform commission percentage`, String(setting.commissionBps / 100));
    if (percent === null) return;
    const commissionBps = Math.round(Number(percent) * 100);
    if (!Number.isFinite(commissionBps)) return setError("Enter a valid commission percentage.");
    await mutate(`/admin/commission-settings/${setting.serviceType}`, { commissionBps });
  }
  function confirmCustomerDeletion(customer: Customer) {
    if (window.confirm(`Delete the account for ${customer.phone}? Their name, phone number, vehicles and notifications are erased; request and payment records stay without their details. This cannot be undone.`)) void mutate(`/admin/users/${customer.id}/delete-account`);
  }
  async function openRequest(id: string) {
    await act(async () =>
      setSelectedRequest(
        await call<RoadRequest>(`/admin/requests/${id}`, token),
      ),
    );
  }
  async function redispatchRequest(id: string) {
    await act(async () => {
      await call(`/admin/requests/${id}/redispatch`, token, { method: "POST" });
      setSelectedRequest(
        await call<RoadRequest>(`/admin/requests/${id}`, token),
      );
      await load();
    });
  }
  async function cancelRequest(id: string) {
    const reason = window.prompt("Why is Operations cancelling this request?");
    if (!reason) return;
    await act(async () => {
      await call(`/admin/requests/${id}/cancel`, token, {
        method: "POST",
        body: JSON.stringify({ reason }),
      });
      setSelectedRequest(
        await call<RoadRequest>(`/admin/requests/${id}`, token),
      );
      await load();
    });
  }
  async function assignRequest(id: string) {
    await act(async () => {
      const providers = await call<
        Array<{
          userId: string;
          fullName?: string;
          phone: string;
          distanceM: number;
        }>
      >(`/admin/requests/${id}/eligible-providers`, token);
      if (!providers.length)
        throw new Error(
          "No approved online responder with fresh GPS is currently eligible.",
        );
      const choices = providers
        .map(
          (provider) =>
            `${provider.fullName ?? provider.phone}, ${Math.round(provider.distanceM)} m away: ${provider.userId}`,
        )
        .join("\n");
      const providerId = window.prompt(
        `Copy the responder ID to assign:\n\n${choices}`,
      );
      if (!providerId) return;
      await call(`/admin/requests/${id}/assign`, token, {
        method: "POST",
        body: JSON.stringify({ providerId: providerId.trim() }),
      });
      setSelectedRequest(
        await call<RoadRequest>(`/admin/requests/${id}`, token),
      );
      await load();
    });
  }

  async function markRequestPaid(id: string) {
    const reason = window.prompt('Why is this payment being recorded manually?');
    if (!reason) return;
    await mutate(`/admin/requests/${id}/mark-paid`, { reason });
    await openRequest(id);
  }

  async function refundRequest(id: string) {
    const reason = window.prompt('Reason for the refund');
    if (!reason) return;
    const refundReference = window.prompt('Paystack or bank refund reference (optional)') || undefined;
    await mutate(`/admin/requests/${id}/refund`, { reason, refundReference });
    await openRequest(id);
  }

  async function decidePayout(id: string, approve: boolean) {
    const note = window.prompt(approve ? "Approval note (optional)" : "Why is this payout being rejected?");
    if (!approve && !note) return;
    await mutate(`/admin/payouts/${id}/${approve ? "approve" : "reject"}`, { note: note || undefined });
  }

  async function markPayoutPaid(id: string) {
    const reference = window.prompt("Enter the completed bank-transfer reference");
    if (!reference?.trim()) return;
    await mutate(`/admin/payouts/${id}/mark-paid`, { reference: reference.trim() });
  }

  async function downloadReport(kind: "requests" | "revenue" | "providers" | "payouts") {
    await act(async () => {
      const query = new URLSearchParams({ format: "csv" });
      if (reportFrom) query.set("from", `${reportFrom}T00:00:00+01:00`);
      if (reportTo) query.set("to", `${reportTo}T23:59:59+01:00`);
      const response = await authorizedFetch(`/admin/reports/${kind}?${query}`, token);
      if (!response.ok) throw new Error("The report could not be generated. Check your permissions and try again.");
      const url = URL.createObjectURL(await response.blob());
      const anchor = document.createElement("a"); anchor.href = url; anchor.download = `roadaid-${kind}.csv`; anchor.click(); URL.revokeObjectURL(url);
    });
  }

  const filteredRequests = requests.filter((item) => {
    const query = requestQuery.trim().toLowerCase();
    return (requestStatus === "ALL" || item.status === requestStatus) && (!query || [item.code, item.serviceType, item.pickupAddress, item.customer?.fullName, item.customer?.phone].some((value) => value?.toLowerCase().includes(query)));
  });
  const attentionItems = (dashboard?.escalatedCount ?? 0) + supportCases.filter((item) => item.status === "OPEN").length + payouts.filter((item) => item.status === "REQUESTED").length + providers.filter((item) => item.onboardingStatus === "SUBMITTED").length;
  const navigation: Array<{ id: AdminView; label: string; icon: React.ReactNode; badge?: number; roles?: AdminRole[] }> = [
    { id: "overview", label: "Overview", icon: <LayoutDashboard size={18} />, badge: attentionItems },
    { id: "requests", label: "Requests", icon: <ReceiptText size={18} />, badge: dashboard?.escalatedCount, roles: ["SUPER_ADMIN", "OPERATIONS"] },
    { id: "providers", label: "Responders", icon: <UserRoundCheck size={18} />, badge: providers.filter((item) => item.onboardingStatus === "SUBMITTED").length, roles: ["SUPER_ADMIN", "OPERATIONS"] },
    { id: "customers", label: "Customers", icon: <Users size={18} />, roles: ["SUPER_ADMIN", "OPERATIONS"] },
    { id: "finance", label: "Finance", icon: <Banknote size={18} />, badge: payouts.filter((item) => item.status === "REQUESTED").length, roles: ["SUPER_ADMIN", "FINANCE"] },
    { id: "support", label: "Support", icon: <MessageSquareText size={18} />, badge: supportCases.filter((item) => item.status === "OPEN").length, roles: ["SUPER_ADMIN", "OPERATIONS"] },
    { id: "newsletter", label: "Newsletter", icon: <MessageSquareText size={18} />, roles: ["SUPER_ADMIN", "OPERATIONS"] },
    { id: "waitlist", label: "Waitlist", icon: <MapPin size={18} />, roles: ["SUPER_ADMIN", "OPERATIONS"] },
    { id: "settings", label: "Configuration", icon: <Settings2 size={18} />, roles: ["SUPER_ADMIN", "OPERATIONS"] },
    { id: "audit", label: "Audit log", icon: <ScrollText size={18} />, roles: ["SUPER_ADMIN", "OPERATIONS"] },
    { id: "admins", label: "Admin users", icon: <KeyRound size={18} />, roles: ["SUPER_ADMIN"] },
  ];
  const sections = navigation.filter((item) => !item.roles || item.roles.includes(adminRole));
  const phoneDetail = activeView === "requests" && selectedRequest
    ? { title: selectedRequest.code, subtitle: "Requests", onBack: () => setSelectedRequest(undefined) }
    : activeView === "providers" && selected
      ? { title: selected.user?.fullName || selected.businessName || "Unnamed responder", subtitle: `Responders · ${selected.services.map((service) => label(service.serviceType)).join(", ") || "No service chosen"}`, onBack: closeProvider }
      : undefined;

  if (!token)
    return (
      <main className="min-h-screen bg-[#191D23] text-slate-100 grid place-items-center p-6">
        <form onSubmit={login} className="w-full max-w-md">
          <div className="flex items-center gap-3 mb-10">
            <BrandMark />
            <div>
              <h1 className="font-black text-xl">RoadAid</h1>
              <p className="text-amber-300 text-[10px] font-black tracking-[0.18em]">
                BUILT FOR CERTAINTY
              </p>
            </div>
          </div>
          <h2 className="text-4xl font-black tracking-[-0.03em]">
            Sign in
          </h2>
          <p className="text-slate-400 mt-3 leading-6">
            For RoadAid staff only.
          </p>
          {error && <ErrorMessage message={error} />}
          <div className="mt-8 space-y-5">
            <Field
              label="Work email"
              value={email}
              onChange={setEmail}
              type="email"
              autoComplete="email"
            />
            <Field
              label="Password"
              value={password}
              onChange={setPassword}
              type="password"
              autoComplete="current-password"
            />
            <button
              disabled={busy}
              className="w-full h-14 rounded-[14px] bg-[#F4AE3E] text-[#191D23] font-black disabled:opacity-50 focus:outline-none focus:ring-4 focus:ring-[#F4AE3E]/30"
            >
              {busy ? "Signing in…" : "Sign in"}
            </button>
          </div>
        </form>
      </main>
    );

  return (
    <main className="min-h-screen bg-[#F4F5F2] text-[#191D23]">
      <PhoneHeader
        title={sections.find((item) => item.id === activeView)?.label ?? "RoadAid"}
        // Overview repeats the other sections' counts, so it carries none here and the total is not doubled.
        items={sections.map((item) => ({ id: item.id, label: item.label, badge: item.id === "overview" ? undefined : item.badge, startsGroup: item.id === "newsletter" || item.id === "settings" }))}
        activeId={activeView}
        role={label(adminRole)}
        connected={liveConnected}
        detail={phoneDetail}
        onSelect={(id) => goTo(id as AdminView)}
        onSignOut={() => endSession()}
      />
      <header className="hidden lg:block bg-[#191D23] text-white">
        <div className="max-w-[1440px] mx-auto px-4 sm:px-6 py-3 flex flex-wrap items-center gap-x-6 gap-y-2">
          <div className="flex items-center gap-2 font-extrabold tracking-[0.12em]"><BrandMark />ROADAID</div>
          <div className="ml-auto flex items-center gap-3 lg:order-last">
            <span className="flex items-center gap-2 text-sm text-slate-300" title={lastUpdated ? `Updated ${lastUpdated.toLocaleTimeString("en-NG")}` : undefined}>
              <span className={`w-2 h-2 rounded-full ${liveConnected ? "bg-emerald-400" : "bg-amber-400"}`} aria-hidden />
              {liveConnected ? "Live" : "Reconnecting…"}
            </span>
            <span className="hidden sm:inline text-sm text-slate-300">{adminRole === "SUPER_ADMIN" ? "Super admin" : adminRole === "FINANCE" ? "Finance" : "Operations"}</span>
            <button onClick={() => endSession()} className="h-10 w-10 grid place-items-center rounded-lg hover:bg-white/10 focus:outline-none focus:ring-2 focus:ring-[#F4AE3E]" aria-label="Sign out" title="Sign out"><LogOut size={18} /></button>
          </div>
          <nav className="flex-1 flex flex-wrap gap-1" aria-label="Sections">
            {sections.map((item) => <button key={item.id} onClick={() => setActiveView(item.id)} aria-current={activeView === item.id ? "page" : undefined} className={`min-h-10 px-3 rounded-lg flex items-center gap-2 text-sm font-semibold whitespace-nowrap focus:outline-none focus:ring-2 focus:ring-[#F4AE3E] ${activeView === item.id ? "bg-white/15 text-white" : "text-slate-300 hover:text-white hover:bg-white/10"}`}>{item.label}{item.badge ? <span className="min-w-5 h-5 px-1.5 rounded-full grid place-items-center text-xs font-extrabold bg-[#F4AE3E] text-[#191D23]">{item.badge}</span> : null}</button>)}
          </nav>
        </div>
      </header>
      <div className="max-w-[1440px] mx-auto p-4 sm:p-6 max-lg:flex max-lg:flex-col">
        {activeView === "overview" && <section className="mb-4 lg:mb-8 max-lg:order-2" aria-busy={loadingData}>
          <div className="hidden lg:flex flex-col md:flex-row md:items-end justify-between gap-4">
            <div>
              <h2 className="text-3xl font-black tracking-[-0.03em]">Today across RoadAid</h2>
              <p className="text-slate-600 mt-2">Live operational and financial health for Abuja, shown in Lagos time.</p>
            </div>
            <Status value={loadingData ? "REFRESHING" : adminRole.replace("_", " ")} />
          </div>
          {dashboard ? (
            <><div className="lg:hidden bg-white border border-[#DADDD8] rounded-2xl overflow-hidden">
              <div className="px-4 py-3.5 border-b border-[#E3E5E1]"><h2 className="text-lg font-extrabold">Today</h2><p className="text-sm text-slate-600">Abuja, Lagos time</p></div>
              <div className="grid grid-cols-2 sm:grid-cols-5 gap-px bg-[#E3E5E1]">
                <PhoneMetric label="Requests" value={dashboard.requestsToday} />
                <PhoneMetric label="Active jobs" value={dashboard.activeJobs} />
                <PhoneMetric label="Completed" value={dashboard.completedToday} />
                {dashboard.moneyToday && <PhoneMetric label="RoadAid commission" value={money(dashboard.moneyToday.commissionKobo)} />}
                <PhoneMetric label="Responders online" value={dashboard.onlineProviders} />
                <PhoneMetric label="Time to accept" value={`${dashboard.avgTimeToAcceptSeconds}s`} />
                <PhoneMetric label="Completion" value={`${(dashboard.completionRateBps / 100).toFixed(1)}%`} />
                <PhoneMetric label="Cancelled" value={`${(dashboard.cancellationRateBps / 100).toFixed(1)}%`} alert={dashboard.cancellationRateBps > 1500} />
                <PhoneMetric label="Offers accepted" value={`${(dashboard.offerAcceptanceRateBps / 100).toFixed(1)}%`} />
                <PhoneMetric label="Pending payouts" value={dashboard.pendingPayouts} alert={dashboard.pendingPayouts > 0} />
              </div>
            </div><div className="hidden mt-6 lg:grid grid-cols-2 md:grid-cols-4 xl:grid-cols-8 border-y border-[#C9CDD2] divide-x divide-[#DADDD8] bg-[#FFFFFF]">
              <Metric label="Requests" value={dashboard.requestsToday} />
              <Metric label="Active jobs" value={dashboard.activeJobs} />
              <Metric label="Completed" value={dashboard.completedToday} />
              <Metric label="Completion" value={`${(dashboard.completionRateBps / 100).toFixed(1)}%`} />
              <Metric label="Online" value={dashboard.onlineProviders} />
              <Metric label="Escalated" value={dashboard.escalatedCount} alert={dashboard.escalatedCount > 0} />
              {dashboard.moneyToday && <Metric label="Commission" value={money(dashboard.moneyToday.commissionKobo)} />}
              <Metric label="Accept time" value={`${dashboard.avgTimeToAcceptSeconds}s`} />
            </div><div className="hidden mt-4 lg:grid sm:grid-cols-2 xl:grid-cols-4 bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl divide-y sm:divide-y-0 sm:divide-x divide-[#E3E5E1]"><Metric label="Offer acceptance" value={`${(dashboard.offerAcceptanceRateBps / 100).toFixed(1)}%`} /><Metric label="Cancellation rate" value={`${(dashboard.cancellationRateBps / 100).toFixed(1)}%`} alert={dashboard.cancellationRateBps > 1500} /><Metric label="Support workload" value={dashboard.openSupportCases} alert={dashboard.openSupportCases > 0} /><Metric label="Pending payouts" value={dashboard.pendingPayouts} alert={dashboard.pendingPayouts > 0} /></div>{dashboard.moneyToday && <MoneyTodayCard money={dashboard.moneyToday} />}</>
          ) : <div className="mt-6 p-6 bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl text-slate-600">Dashboard figures are unavailable. Refresh to try again.</div>}
        </section>}
        {error && <ErrorMessage message={error} />}
        {adminRole !== "FINANCE" && <>
        {activeView === "overview" && live && (
          <section className="mb-4 lg:mb-8 max-lg:order-3 grid grid-cols-[minmax(0,1fr)] xl:grid-cols-[1.6fr_0.9fr] bg-[#191D23] text-white rounded-2xl overflow-hidden">
            <div className="h-[220px] lg:h-auto lg:min-h-[390px] bg-slate-200">
              {process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY ? (
                <APIProvider apiKey={process.env.NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY}>
                  <Map defaultCenter={{ lat: 9.0765, lng: 7.3986 }} defaultZoom={11} mapId="ROAD_AID_LIVE" gestureHandling={isPhoneLayout() ? "cooperative" : "greedy"} disableDefaultUI>
                    {live.providers.map((provider) => <AdvancedMarker key={provider.providerId} position={{ lat: provider.lat, lng: provider.lng }} title={`${provider.fullName || "Responder"} · ${label(provider.availability)}`}><div className={`w-4 h-4 rounded-full ring-4 ring-white/80 ${provider.availability === "BUSY" ? "bg-amber-500" : "bg-emerald-600"}`} /></AdvancedMarker>)}
                    {live.activeRequests.map((request) => <AdvancedMarker key={request.id} position={{ lat: request.lat, lng: request.lng }} title={`${request.code} · ${label(request.status)}`}><div className="w-5 h-5 rotate-45 bg-red-700 ring-4 ring-white/80" /></AdvancedMarker>)}
                  </Map>
                </APIProvider>
              ) : <div className="h-full lg:min-h-[390px] grid place-items-center text-center p-4 lg:p-8 text-slate-700"><div><MapPin className="mx-auto" /><p className="font-black mt-3">Map key not configured</p><p className="text-sm mt-1 [overflow-wrap:anywhere]">Set NEXT_PUBLIC_GOOGLE_MAPS_BROWSER_KEY to display responder markers.</p></div></div>}
            </div>
            <div className="p-4 lg:p-6 min-w-0">
              <p className="lg:hidden mb-4 flex flex-wrap gap-x-4 gap-y-1 text-sm text-slate-300">
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-emerald-600 ring-2 ring-white/80" aria-hidden />Online</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rounded-full bg-amber-500 ring-2 ring-white/80" aria-hidden />On a job</span>
                <span className="flex items-center gap-1.5"><span className="w-2.5 h-2.5 rotate-45 bg-red-700 ring-2 ring-white/80" aria-hidden />Request</span>
              </p>
              <div className="flex items-center gap-3"><Activity size={19} className="text-amber-300" /><h3 className="font-black text-xl">Live response field</h3></div>
              <p className="text-slate-300 text-sm mt-2">{live.providers.length} visible responders · {live.activeRequests.length} active requests</p>
              <div className="mt-5 divide-y divide-slate-700 max-h-[290px] overflow-y-auto">
                {live.activeRequests.length ? live.activeRequests.map((request) => <button key={request.id} onClick={() => { goTo("requests"); void openRequest(request.id); }} className="w-full text-left py-3 focus:outline-none focus:ring-2 focus:ring-amber-300 rounded"><div className="flex justify-between gap-3"><b className="truncate">{request.code}</b><span className="text-amber-300 text-xs font-black">{label(request.status)}</span></div><p className="text-sm text-slate-300 truncate mt-1">{label(request.serviceType)} · {request.pickupAddress}</p></button>) : <p className="py-8 text-slate-300">No active requests right now.</p>}
              </div>
            </div>
          </section>
        )}
        {activeView === "overview" && <section className="mb-4 lg:mb-8 max-lg:order-1 bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden"><div className="px-4 py-3.5 lg:p-5 border-b border-[#DADDD8]"><h3 className="font-black text-lg lg:text-xl">Requires attention</h3><p className="hidden lg:block text-sm text-slate-500 mt-1">Work that could delay a customer, responder or payment.</p></div><div className="grid lg:grid-cols-2 xl:grid-cols-4 divide-y lg:divide-y-0 lg:divide-x divide-[#E3E5E1]"><AttentionItem label="Escalated requests" value={dashboard?.escalatedCount ?? 0} onClick={() => { setRequestStatus("ESCALATED"); goTo("requests"); }} /><AttentionItem label="Responder applications" value={providers.filter((item) => item.onboardingStatus === "SUBMITTED").length} onClick={() => goTo("providers")} /><AttentionItem label="Open support cases" value={supportCases.filter((item) => item.status === "OPEN").length} onClick={() => goTo("support")} /><AttentionItem label="Payout approvals" value={payouts.filter((item) => item.status === "REQUESTED").length} onClick={() => { setFinanceTab("payouts"); goTo("finance"); }} /></div></section>}
        {activeView === "providers" && <>
          <div className="hidden lg:block mb-5">
            <h1 className="text-2xl sm:text-3xl font-extrabold tracking-tight">Responders</h1>
            <p className="text-slate-600 mt-1">Check documents, base location and gear, then approve or reject in one step.</p>
          </div>
          <ProviderReview providers={providers} selected={selected} busy={busy} onOpen={(id) => void act(() => openProvider(id))} onPost={mutate} onToggleCheck={toggleCheck} canDeleteAccounts={adminRole === "SUPER_ADMIN"} />
        </>}
        <div className="grid xl:grid-cols-2 gap-6 lg:mt-8">
          {activeView === "settings" && <section className="bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden xl:col-span-2">
            <div className="px-5 py-4 border-b border-[#DADDD8] flex items-center gap-3">
              <SlidersHorizontal size={18} className="text-[#191D23]" />
              <div>
                <h3 className="font-black">Pricing control</h3>
                <p className="text-sm text-slate-500">
                  Amounts in naira. Changes apply to new requests only.
                </p>
              </div>
            </div>
            <div className="divide-y divide-[#E3E5E1]">
              {prices.map((rule) => (
                <PricingEditor
                  key={`${rule.id}-${rule.baseKobo}-${rule.perKmKobo}-${rule.perLitreKobo}-${rule.towingFreeKm}-${commissionSettings.find((item) => item.serviceType === rule.serviceType)?.commissionBps ?? ""}`}
                  rule={rule}
                  commission={commissionSettings.find((item) => item.serviceType === rule.serviceType)}
                  onSave={(change) => savePricing(rule, change)}
                />
              ))}
            </div>
            <div className="px-5 py-4 border-y border-[#DADDD8]"><h3 className="font-black">Dispatch controls</h3><p className="text-sm text-slate-500 mt-1">Sequential offer timing and responder search limits.</p></div>
            <div className="divide-y divide-[#E3E5E1]">{dispatchSettings.map((setting) => <div key={setting.id} className="px-4 py-3.5 lg:p-5 flex items-center justify-between gap-3 lg:gap-5"><div><p className="font-black">{label(setting.serviceType)}</p><p className="text-sm text-slate-600 mt-2 tabular-nums">{setting.offerTimeoutSeconds}s offer · {setting.searchRadiusKm}km radius · {setting.maxOffers} attempts</p><p className="text-xs text-slate-500 mt-1">Fresh GPS within {setting.staleLocationSeconds}s · search up to {Math.round(setting.maxSearchDurationSeconds / 60)} min</p></div><Action quiet label="Edit dispatch" onClick={() => void editDispatch(setting)} /></div>)}</div>
          </section>}
          {activeView === "requests" && <section className="lg:bg-[#FFFFFF] lg:border border-[#DADDD8] rounded-2xl lg:overflow-hidden xl:col-span-2 min-w-0">
            <div className="hidden lg:flex px-5 py-4 border-b border-[#DADDD8] items-center gap-3">
              <ReceiptText size={18} className="text-[#191D23]" />
              <div>
                <h3 className="font-black">Request queue</h3>
                <p className="text-sm text-slate-500">
                  Locked prices and state-event history.
                </p>
              </div>
            </div>
            <div className={`${selectedRequest ? "hidden lg:grid" : "grid"} mb-3 lg:mb-0 lg:p-4 lg:border-b border-[#DADDD8] md:grid-cols-[1fr_220px] gap-3`}><div className="relative"><Search size={17} className="absolute left-3 top-4 lg:top-3.5 text-slate-500" aria-hidden /><input type="search" aria-label="Search requests" value={requestQuery} onChange={(event) => setRequestQuery(event.target.value)} placeholder="Code, customer, phone or address" className="w-full h-12 lg:h-11 max-lg:text-base pl-10 pr-3 rounded-xl border border-[#C9CDD2] bg-white focus:outline-none focus:ring-2 focus:ring-[#191D23]" /></div><select value={requestStatus} onChange={(event) => setRequestStatus(event.target.value)} className="h-12 lg:h-11 max-lg:text-base px-3 rounded-xl border border-[#C9CDD2] bg-white focus:outline-none focus:ring-2 focus:ring-[#191D23]" aria-label="Filter request status"><option value="ALL">All statuses</option>{["REQUESTED","SEARCHING","ASSIGNED","EN_ROUTE","ARRIVED","IN_PROGRESS","COMPLETED","CANCELLED","ESCALATED"].map((status) => <option key={status} value={status}>{label(status)}</option>)}</select></div>
            {filteredRequests.length === 0 ? (
              <div className={`${selectedRequest ? "hidden lg:block" : ""} p-10 text-center text-slate-600`}>
                {requests.length ? "No requests match." : "Customer requests will appear here."}
              </div>
            ) : (
              <div className={`${selectedRequest ? "hidden lg:block" : ""} divide-y divide-[#E3E5E1] max-lg:bg-white max-lg:border border-[#DADDD8] max-lg:rounded-2xl overflow-hidden`}>
                {filteredRequests.map((item) => (
                  <button
                    key={item.id}
                    onClick={() => void openRequest(item.id)}
                    className="w-full px-4 py-3.5 lg:p-5 text-left hover:bg-[#F4F5F2] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#191D23]"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                      <p className="font-black whitespace-nowrap max-lg:text-[15px]">{item.code}</p>
                      <Status value={item.status} />
                    </div>
                    <p className="text-sm font-bold mt-1 lg:mt-2">
                      {label(item.serviceType)} · {money(item.priceKobo)}
                    </p>
                    <p className="text-xs text-slate-500 mt-1 truncate">
                      {item.pickupAddress}
                    </p>
                  </button>
                ))}
              </div>
            )}
            {selectedRequest && (
              <div className="lg:p-5 lg:bg-slate-50 lg:border-t border-[#DADDD8]">
                <div className="max-lg:p-4 max-lg:bg-white max-lg:border border-[#DADDD8] max-lg:rounded-2xl lg:flex flex-wrap items-center justify-between gap-3">
                  <div className="lg:hidden">
                    <Status value={selectedRequest.status} />
                    <h2 className="mt-2.5 text-2xl font-extrabold">{label(selectedRequest.serviceType)} · {money(selectedRequest.priceKobo)}</h2>
                    <p className="mt-1 text-slate-600">{selectedRequest.pickupAddress}</p>
                    <p className="mt-1 text-sm text-slate-600">Payment: {label(selectedRequest.paymentStatus)}</p>
                  </div>
                  <h4 className="hidden lg:block font-black">{selectedRequest.code} timeline</h4>
                  <div className="flex flex-wrap gap-2 max-lg:mt-4 max-lg:empty:hidden">
                    {selectedRequest.status === 'ESCALATED' && <Action wide label="Re-dispatch" onClick={() => void redispatchRequest(selectedRequest.id)} />}
                    {['ESCALATED', 'SEARCHING'].includes(selectedRequest.status) && <Action wide quiet label="Assign responder" onClick={() => void assignRequest(selectedRequest.id)} />}
                    {!['COMPLETED', 'CANCELLED'].includes(selectedRequest.status) && <Action wide label="Cancel" tone="danger" onClick={() => void cancelRequest(selectedRequest.id)} />}
                    {adminRole !== 'OPERATIONS' && selectedRequest.paymentStatus !== 'PAID' && selectedRequest.paymentStatus !== 'REFUNDED' && <Action wide quiet label="Mark paid" onClick={() => void markRequestPaid(selectedRequest.id)} />}
                    {adminRole !== 'OPERATIONS' && selectedRequest.paymentStatus === 'PAID' && <Action wide label="Refund" tone="danger" onClick={() => void refundRequest(selectedRequest.id)} />}
                  </div>
                </div>
                {selectedRequest.customer ? (
                  <div className="lg:hidden mt-4 bg-white border border-[#DADDD8] rounded-2xl pl-4 pr-1 py-2.5 flex items-center justify-between gap-3">
                    <div className="min-w-0"><p className="text-sm text-slate-600">Customer</p><p className="font-bold truncate">{selectedRequest.customer.fullName || "No name yet"}</p><p className="text-sm text-slate-600 tabular-nums">{selectedRequest.customer.phone}</p></div>
                    <a href={`tel:${selectedRequest.customer.phone}`} className="min-h-12 px-3.5 flex items-center gap-2 font-bold underline underline-offset-[3px]"><Phone size={18} aria-hidden />Call</a>
                  </div>
                ) : null}
                {/* Newest first on a phone, where the latest event matters most; oldest first on computers as before. */}
                <div className="mt-4 lg:mt-3 flex flex-col-reverse lg:flex-col gap-3 max-lg:p-4 max-lg:bg-white max-lg:border border-[#DADDD8] max-lg:rounded-2xl">
                  {selectedRequest.events?.map((event) => (
                    <div
                      key={event.id}
                      className="flex justify-between gap-4 text-sm"
                    >
                      <span>
                        <b>{label(event.type)}</b> · {label(event.actorType)}
                      </span>
                      <time className="text-slate-500 tabular-nums">
                        {new Date(event.createdAt).toLocaleString("en-NG", {
                          timeZone: "Africa/Lagos",
                        })}
                      </time>
                    </div>
                  ))}
                </div>
              </div>
            )}
          </section>}
        </div>
        </>}
        {activeView === "customers" && adminRole !== "FINANCE" && <section className="bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden"><div className="hidden lg:block p-5 border-b border-[#DADDD8]"><h2 className="text-2xl font-black">Customers</h2><p className="text-sm text-slate-500 mt-1">Account activity, saved vehicles and request volume.</p></div><div className="lg:hidden divide-y divide-[#E3E5E1]">{customers.map((customer) => <details key={customer.id} className="group">
          <summary className="list-none [&::-webkit-details-marker]:hidden cursor-pointer px-4 py-3.5 flex items-center gap-3 focus:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[#191D23]">
            <span className="flex-1 min-w-0"><span className={`block truncate ${customer.fullName ? "font-bold" : "text-slate-600"}`}>{customer.fullName || "No name yet"}</span><span className="block text-sm text-slate-600 tabular-nums mt-0.5">{customer.phone}</span></span>
            <Status value={customer.status} /><ChevronDown size={20} className="text-slate-600 shrink-0 group-open:rotate-180" aria-hidden />
          </summary>
          <div className="px-4 py-3 bg-[#F9FAF8] border-t border-[#E3E5E1]">
            <dl className="grid grid-cols-[1fr_auto] gap-y-2"><dt className="text-slate-600">Requests</dt><dd className="font-bold text-right tabular-nums">{customer._count.serviceRequests}</dd><dt className="text-slate-600">Saved vehicles</dt><dd className="font-bold text-right tabular-nums">{customer._count.customerVehicles}</dd><dt className="text-slate-600">Joined</dt><dd className="font-bold text-right">{new Date(customer.createdAt).toLocaleDateString("en-NG", { dateStyle: "medium" })}</dd></dl>
            {adminRole === "SUPER_ADMIN" && customer.status !== "DELETED" ? <div className="flex mt-3"><Action wide label="Delete account" tone="danger" onClick={() => confirmCustomerDeletion(customer)} /></div> : null}
          </div>
        </details>)}</div><div className="hidden lg:block overflow-x-auto"><table className="w-full text-sm"><thead className="bg-[#EEF0EC] text-left text-slate-600"><tr><th className="p-4">Customer</th><th className="p-4">Phone</th><th className="p-4">Requests</th><th className="p-4">Vehicles</th><th className="p-4">Status</th><th className="p-4">Joined</th>{adminRole === "SUPER_ADMIN" ? <th className="p-4"><span className="sr-only">Actions</span></th> : null}</tr></thead><tbody className="divide-y divide-[#E3E5E1]">{customers.map((customer) => <tr key={customer.id}><td className={`p-4 ${customer.fullName ? "font-black" : "text-slate-600"}`}>{customer.fullName || "No name yet"}</td><td className="p-4 tabular-nums">{customer.phone}</td><td className="p-4 tabular-nums">{customer._count.serviceRequests}</td><td className="p-4 tabular-nums">{customer._count.customerVehicles}</td><td className="p-4"><Status value={customer.status} /></td><td className="p-4 text-slate-500">{new Date(customer.createdAt).toLocaleDateString("en-NG")}</td>{adminRole === "SUPER_ADMIN" ? <td className="p-4">{customer.status !== "DELETED" ? <Action label="Delete account" tone="danger" onClick={() => confirmCustomerDeletion(customer)} /> : null}</td> : null}</tr>)}</tbody></table></div>{!customers.length ? <EmptyMessage title="No customer accounts" body="Customer registrations will appear here." /> : null}</section>}
        {activeView === "audit" && adminRole !== "FINANCE" && <div className="lg:space-y-6"><PhoneTabs label="Audit log view" tabs={AUDIT_TABS} value={auditTab} onChange={setAuditTab} /><section className={`${auditTab === "changes" ? "" : "max-lg:hidden"} bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden`}><div className="hidden lg:block p-5 border-b border-[#DADDD8]"><h2 className="text-2xl font-black">Audit log</h2><p className="text-sm text-slate-500 mt-1">Immutable accountability for administrative changes.</p></div><div className="divide-y divide-[#E3E5E1]">{auditLogs.map((entry) => <div key={entry.id} className="px-4 py-3.5 lg:p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-1 lg:gap-3"><div className="min-w-0"><p className="font-black">{label(entry.action)}</p><p className="text-sm text-slate-600 mt-1">{label(entry.actorRole)} · {label(entry.entityType)}<span className="hidden lg:inline"> · {entry.entityId}</span></p></div><time className="text-sm text-slate-500 tabular-nums">{new Date(entry.createdAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}</time></div>)}{!auditLogs.length ? <EmptyMessage title="No administrative changes" body="Audited actions will appear here." /> : null}</div></section><section className={`${auditTab === "notifications" ? "" : "max-lg:hidden"} bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden`}><div className="hidden lg:block p-5 border-b border-[#DADDD8]"><h2 className="text-2xl font-black">Notification history</h2><p className="text-sm text-slate-500 mt-1">Operational messages stored for customer and responder inboxes.</p></div><div className="divide-y divide-[#E3E5E1] lg:max-h-[540px] lg:overflow-y-auto">{notificationHistory.map((item) => <div key={item.id} className="px-4 py-3.5 lg:p-5 flex items-start justify-between gap-4"><div><p className="font-black">{item.title}</p><p className="text-sm mt-1">{item.body}</p><p className="text-xs text-slate-500 mt-2">{item.user.fullName || item.user.phone} · {label(item.user.role)}</p></div><div className="text-right shrink-0"><Status value={item.readAt ? "READ" : "UNREAD"} /><p className="text-xs text-slate-500 mt-2">{new Date(item.createdAt).toLocaleString("en-NG")}</p></div></div>)}</div></section></div>}
        {activeView === "support" && adminRole !== "FINANCE" && (
          <section className="lg:mt-8 bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden">
            <div className="hidden lg:flex p-5 border-b border-[#DADDD8] items-center gap-3"><MessageSquareText size={19} className="text-[#191D23]" /><div><h3 className="font-black">Customer and responder support</h3><p className="text-sm text-slate-500">Persisted help requests assigned to Operations.</p></div></div>
            <div className="divide-y divide-[#E3E5E1] lg:max-h-[520px] lg:overflow-y-auto">{supportCases.length ? supportCases.map((item) => <div key={item.id} className="p-4 lg:p-5"><div className="flex items-start justify-between gap-4"><div><p className="font-black">{item.subject}</p><p className="text-sm text-slate-600 mt-1">{item.user.fullName || item.user.phone} · {label(item.user.role)}</p><p className="text-sm mt-3 whitespace-pre-wrap">{item.message}</p><p className="text-xs text-slate-500 mt-2">{new Date(item.createdAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}{item.requestId ? ` · Request ${item.requestId}` : ""}</p></div><Status value={item.status} /></div><div className="flex flex-wrap gap-2 mt-4">{item.status === "OPEN" ? <Action wide label="Start review" onClick={() => void mutate(`/admin/support-cases/${item.id}/status`, { status: "IN_PROGRESS" })} /> : null}{item.status !== "RESOLVED" ? <Action wide quiet label="Resolve" onClick={() => void mutate(`/admin/support-cases/${item.id}/status`, { status: "RESOLVED" })} /> : null}</div></div>) : <EmptyMessage title="No support cases" body="New customer and responder help requests will appear here." />}</div>
          </section>
        )}
        {activeView === "newsletter" && adminRole !== "FINANCE" && <Newsletters api={adminApi} />}
        {activeView === "waitlist" && adminRole !== "FINANCE" && <Waitlist api={adminApi} />}
        {activeView === "admins" && adminRole === "SUPER_ADMIN" && <AdminUsers users={adminUsers} currentUserId={sessionFromToken(token)?.userId} busy={busy} onPost={mutate} />}
        {activeView === "finance" && adminRole !== "OPERATIONS" && (
          <section className="lg:mt-8 grid xl:grid-cols-2 lg:gap-6">
            <PhoneTabs label="Finance view" tabs={FINANCE_TABS} value={financeTab} onChange={setFinanceTab} />
            <div className={`${financeTab === "commission" ? "" : "max-lg:hidden"} xl:col-span-2 min-w-0`}><CommissionTransfers api={adminApi} canEditAccount={adminRole === "SUPER_ADMIN"} /></div>
            <div className={`${financeTab === "commission" ? "max-lg:mt-4" : "max-lg:hidden"} xl:col-span-2 bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden`}><div className="px-4 py-3.5 lg:p-5 border-b border-[#DADDD8]"><h3 className="font-black">RoadAid commission</h3><p className="text-sm text-slate-500 mt-1">Percentage RoadAid takes from each new job: the delivery fee for fuel, the whole price for towing and lockout. Each request keeps the split locked when it was made.</p></div><div className="grid lg:grid-cols-3 divide-y lg:divide-y-0 lg:divide-x divide-[#E3E5E1]">{commissionSettings.map((setting) => <div key={setting.id} className="px-4 py-2 lg:p-5 max-lg:flex items-center gap-3"><p className="font-black flex-1">{label(setting.serviceType)}</p><p className="text-lg lg:text-3xl font-black lg:mt-2 tabular-nums">{(setting.commissionBps / 100).toFixed(2)}%</p><Action quiet label="Edit commission" phoneLabel="Edit" onClick={() => void editCommission(setting)} /></div>)}</div></div>
            <div className={`${financeTab === "payments" ? "" : "max-lg:hidden"} min-w-0 bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden`}>
              <div className="hidden lg:flex p-5 border-b border-[#DADDD8] items-center justify-between gap-4"><div className="flex items-center gap-3"><Banknote size={19} className="text-[#191D23]" /><div><h3 className="font-black">Payments</h3><p className="text-sm text-slate-500">Latest customer collections and refunds.</p></div></div><Action label="Payments CSV" onClick={() => void downloadReport("revenue")} /></div>
              <div className="divide-y divide-[#E3E5E1] lg:max-h-[520px] lg:overflow-y-auto">{payments.length ? payments.map((payment) => {
                const isCommission = payment.reference.startsWith("RA-COM-"); // older Paystack settlements only
                const isCash = payment.reference.startsWith("RA-CASH-");
                return <div key={payment.id} className="p-4 lg:p-5"><div className="flex items-start justify-between gap-4"><div className="min-w-0"><p className="font-black truncate">{payment.request.code}</p><p className="text-sm text-slate-600 mt-1 truncate">{isCommission ? "Responder commission settlement" : isCash ? "Cash collected by responder" : payment.gateway} · {payment.reference}</p><p className="text-xs text-slate-500 mt-1">{label(payment.request.serviceType)}</p></div><div className="text-right shrink-0"><p className="font-black tabular-nums">{money(payment.amountKobo)}</p><Status value={payment.status} /></div></div>{!isCommission && !isCash ? <div className="flex flex-wrap gap-2 mt-4">{["PENDING", "FAILED"].includes(payment.status) && payment.request.paymentStatus !== "PAID" && <Action wide quiet label="Mark request paid" onClick={() => void markRequestPaid(payment.requestId)} />}{payment.status === "PAID" && <Action wide label="Refund" tone="danger" onClick={() => void refundRequest(payment.requestId)} />}</div> : null}</div>;
              }) : <EmptyMessage title="No payments recorded" body="Customer payments and responder commission settlements will appear here." />}</div>
            </div>
            <div className={`${financeTab === "payouts" ? "" : "max-lg:hidden"} min-w-0 bg-[#FFFFFF] border border-[#DADDD8] rounded-2xl overflow-hidden`}>
              <div className="hidden lg:flex p-5 border-b border-[#DADDD8] items-center justify-between gap-4"><div><h3 className="font-black">Responder payouts</h3><p className="text-sm text-slate-500">Manual bank transfers with audited approval.</p></div><Action label="Payout CSV" onClick={() => void downloadReport("payouts")} /></div>
              <div className="divide-y divide-[#E3E5E1] lg:max-h-[520px] lg:overflow-y-auto">{payouts.length ? payouts.map((payout) => <div key={payout.id} className="p-4 lg:p-5"><div className="flex items-start justify-between gap-4"><div className="min-w-0"><p className="font-black truncate">{payout.provider.user.fullName || payout.provider.user.phone}</p><p className="text-xs text-slate-500 mt-1">Requested {new Date(payout.requestedAt).toLocaleString("en-NG", { timeZone: "Africa/Lagos" })}</p></div><div className="text-right shrink-0"><p className="font-black tabular-nums">{money(payout.amountKobo)}</p><Status value={payout.status} text={payout.status === "REQUESTED" ? "Requested" : undefined} /></div></div><div className="flex flex-wrap gap-2 mt-4">{payout.status === "REQUESTED" && <><Action wide label="Approve" onClick={() => void decidePayout(payout.id, true)} /><Action wide label="Reject" tone="danger" onClick={() => void decidePayout(payout.id, false)} /></>}{payout.status === "APPROVED" && <Action wide quiet label="Record bank transfer" onClick={() => void markPayoutPaid(payout.id)} />}</div></div>) : <EmptyMessage title="No payout requests" body="Responder payout requests will appear here for review." />}</div>
            </div>
            <div className={`${financeTab === "reports" ? "" : "hidden"} lg:hidden bg-white border border-[#DADDD8] rounded-2xl overflow-hidden`}>
              <div className="px-4 py-3.5 border-b border-[#E3E5E1]"><h3 className="text-lg font-extrabold">Reports</h3><p className="text-sm text-slate-600">Choose dates, or leave them empty for everything.</p></div>
              <div className="p-4 grid gap-3.5 border-b border-[#E3E5E1]">
                <label className="text-sm font-bold">From<input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} className="mt-1 block w-full h-12 px-3 text-base font-normal rounded-xl border border-[#A9AFB7] bg-white focus:outline-none focus:ring-2 focus:ring-[#191D23]" /></label>
                <label className="text-sm font-bold">To<input type="date" value={reportTo} min={reportFrom || undefined} onChange={(event) => setReportTo(event.target.value)} className="mt-1 block w-full h-12 px-3 text-base font-normal rounded-xl border border-[#A9AFB7] bg-white focus:outline-none focus:ring-2 focus:ring-[#191D23]" /></label>
              </div>
              <div className="divide-y divide-[#E3E5E1]">{(["requests", "providers", "revenue", "payouts"] as const).map((kind) => <div key={kind} className="pl-4 pr-2 py-2 flex items-center justify-between gap-3"><span className="font-bold">{label(kind)}</span><button type="button" disabled={busy} onClick={() => void downloadReport(kind)} aria-label={`Download ${kind} CSV`} className="min-h-12 px-3.5 rounded-xl border border-[#A9AFB7] flex items-center gap-2 font-bold disabled:opacity-50 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#191D23]"><Download size={18} aria-hidden />CSV</button></div>)}</div>
            </div>
            <div className="xl:col-span-2 hidden lg:flex flex-wrap items-end gap-3 p-5 bg-[#191D23] text-white rounded-2xl"><Download size={18} className="text-[#F4AE3E] self-center" /><p className="font-black mr-auto self-center">Operational reports</p><label className="text-xs font-bold"><span className="block mb-1 text-slate-300">From</span><input type="date" value={reportFrom} onChange={(event) => setReportFrom(event.target.value)} className="h-10 rounded-xl bg-[#252A32] border border-slate-600 px-3 text-white focus:outline-none focus:ring-2 focus:ring-[#F4AE3E]" /></label><label className="text-xs font-bold"><span className="block mb-1 text-slate-300">To</span><input type="date" value={reportTo} min={reportFrom || undefined} onChange={(event) => setReportTo(event.target.value)} className="h-10 rounded-xl bg-[#252A32] border border-slate-600 px-3 text-white focus:outline-none focus:ring-2 focus:ring-[#F4AE3E]" /></label><Action label="Requests CSV" onClick={() => void downloadReport("requests")} /><Action label="Responders CSV" onClick={() => void downloadReport("providers")} /></div>
          </section>
        )}
      </div>
    </main>
  );
}

function money(kobo: number) {
  return `₦${Math.trunc(kobo / 100).toLocaleString("en-NG")}`;
}

function BrandMark() {
  return (
    <Image
      src="/roadaid-mark.svg"
      alt=""
      width={44}
      height={44}
      className="w-11 h-11 shrink-0 object-contain"
    />
  );
}
function Field({
  label,
  value,
  onChange,
  ...props
}: { label: string; value: string; onChange: (value: string) => void } & Omit<
  React.InputHTMLAttributes<HTMLInputElement>,
  "onChange" | "value"
>) {
  return (
    <label className="block">
      <span className="block text-sm font-black mb-2">{label}</span>
      <input
        {...props}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className="w-full h-14 rounded-[14px] border border-slate-600 bg-slate-900 px-4 text-white focus:outline-none focus:ring-4 focus:ring-amber-300/25 focus:border-amber-300"
      />
    </label>
  );
}
/** Green: finished well. Red: needs action or went wrong. Blue: a responder is on it. Grey: closed. Amber: waiting. */
function statusTone(value: string) {
  if (["COMPLETED", "APPROVED", "PAID", "ACTIVE", "ONLINE", "RESOLVED"].includes(value)) return "bg-emerald-100 text-emerald-800";
  if (["ESCALATED", "REJECTED", "SUSPENDED", "FAILED", "REFUNDED"].includes(value)) return "bg-red-100 text-red-800";
  if (["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"].includes(value)) return "bg-blue-100 text-blue-800";
  if (["CANCELLED", "DELETED", "CLOSED", "READ"].includes(value)) return "bg-slate-200 text-slate-700";
  return "bg-amber-100 text-amber-900";
}
/** Coloured status pill with readable wording; `text` overrides it where a code means something else (payouts). */
function Status({ value, text }: { value: string; text?: string }) {
  return (
    <span
      className={`text-xs lg:text-[10px] font-black lg:tracking-wide px-2.5 lg:px-2 py-1 rounded-full whitespace-nowrap shrink-0 ${statusTone(value)}`}
    >
      {text ?? label(value)}
    </span>
  );
}
function Metric({ label, value, alert }: { label: string; value: string | number; alert?: boolean }) {
  return <div className="px-4 py-5 min-w-0"><p className="text-xs text-slate-500">{label}</p><p className={`font-black tabular-nums mt-1 truncate ${alert ? "text-red-700" : "text-slate-900"}`} title={String(value)}>{value}</p></div>;
}
function PhoneMetric({ label, value, alert }: { label: string; value: string | number; alert?: boolean }) {
  return <div className="bg-white px-4 py-3 min-w-0"><p className="text-sm text-slate-600">{label}</p><p className={`text-[22px] leading-7 font-extrabold tabular-nums truncate ${alert ? "text-red-700" : ""}`}>{value}</p></div>;
}
function AttentionItem({ label, value, onClick }: { label: string; value: number; onClick: () => void }) {
  return <button onClick={onClick} className="px-4 py-3.5 lg:p-5 flex lg:block items-center gap-3 text-left hover:bg-[#F4F5F2] focus:outline-none focus:ring-2 focus:ring-inset focus:ring-[#191D23]"><span className={`max-lg:order-2 text-[22px] lg:text-3xl font-black tabular-nums ${value ? "text-red-700" : "text-emerald-700"}`}>{value}</span><span className="flex-1"><span className="block text-base lg:text-sm font-bold lg:mt-1">{label}</span><span className="block text-sm lg:text-xs text-slate-600 mt-0.5 lg:mt-2">{value ? "Open queue" : "Nothing waiting"}</span></span><ChevronRight size={20} className="lg:hidden order-3 text-slate-600" aria-hidden /></button>;
}
function EmptyMessage({ title, body }: { title: string; body: string }) {
  return <div className="p-10 text-center"><p className="font-black">{title}</p><p className="text-sm text-slate-500 mt-1">{body}</p></div>;
}
function Action({
  label,
  onClick,
  tone,
  disabled,
  wide,
  quiet,
  phoneLabel,
}: {
  label: string;
  onClick: () => void;
  tone?: "danger";
  disabled?: boolean;
  /** Phone only: share the row's full width. */
  wide?: boolean;
  /** Phone only: outlined, for the second choice next to a main action. */
  quiet?: boolean;
  /** Phone only: shorter wording where the row already names the subject. */
  phoneLabel?: string;
}) {
  return (
    <button
      disabled={disabled}
      onClick={onClick}
      className={`h-12 lg:h-10 px-4 max-lg:px-3.5 rounded-xl text-[15px] lg:text-sm font-black whitespace-nowrap ${wide ? "max-lg:flex-1" : ""} ${quiet ? "max-lg:bg-white max-lg:text-[#191D23] max-lg:border max-lg:border-[#A9AFB7]" : ""} focus:outline-none focus:ring-4 disabled:opacity-50 ${tone === "danger" ? "border border-red-300 text-red-800 hover:bg-red-50 focus:ring-red-100" : "bg-slate-900 text-white hover:bg-slate-700 focus:ring-slate-300"}`}
    >
      {tone === "danger" ? (
        <X size={15} className="hidden lg:inline mr-1" />
      ) : (
        <Check size={15} className="hidden lg:inline mr-1" />
      )}
      {phoneLabel ? <><span className="lg:hidden" aria-hidden>{phoneLabel}</span><span className="sr-only lg:not-sr-only">{label}</span></> : label}
    </button>
  );
}
function ErrorMessage({ message }: { message: string }) {
  return (
    <div
      role="alert"
      className="mt-5 rounded-xl bg-red-100 text-red-900 px-4 py-3 font-semibold"
    >
      {message}
    </div>
  );
}
