import { useEffect, useState } from "react";
import { AppState, Linking } from "react-native";
import { request } from "../api/client";
import type { Act, InboxNotification, Payout, ProviderJobHistory, Wallet } from "./types";

const EMPTY_BANK = { bankName: "", accountNumber: "", accountName: "" };

/** Wallet, cash commission, payouts, bank account, job history and notifications for an approved provider. */
export function useProviderAccount({ token, approved, isProvider, showAccount, jobStatus, act, setError }: {
  token?: string;
  approved: boolean;
  isProvider: boolean;
  showAccount: boolean;
  jobStatus?: string;
  act: Act;
  setError: (message: string) => void;
}) {
  const [wallet, setWallet] = useState<Wallet>();
  const [payouts, setPayouts] = useState<Payout[]>([]);
  const [bank, setBank] = useState(EMPTY_BANK);
  const [payoutNaira, setPayoutNaira] = useState("");
  const [pendingCommissionReference, setPendingCommissionReference] = useState<string>();
  const [providerJobs, setProviderJobs] = useState<ProviderJobHistory[]>([]);
  const [providerNotifications, setProviderNotifications] = useState<InboxNotification[]>([]);
  useEffect(() => {
    if (!token || !approved) return;
    void Promise.all([request<Wallet>("/provider/wallet", {}, token), request<Payout[]>("/provider/payouts", {}, token)])
      .then(([nextWallet, nextPayouts]) => { setWallet(nextWallet); setPayouts(nextPayouts); })
      .catch(() => undefined);
  }, [token, approved, jobStatus]);
  useEffect(() => {
    if (!token || !showAccount || !isProvider) return;
    void Promise.all([
      request<ProviderJobHistory[]>("/provider/jobs", {}, token),
      request<InboxNotification[]>("/notifications", {}, token),
    ]).then(([jobs, notifications]) => { setProviderJobs(jobs); setProviderNotifications(notifications); }).catch(() => undefined);
  }, [showAccount, token, isProvider]);
  useEffect(() => {
    if (!token || !pendingCommissionReference) return;
    let active = true;
    const verify = async () => {
      if (AppState.currentState !== "active") return;
      const payment = await request<{ status: string }>(`/payments/${encodeURIComponent(pendingCommissionReference)}/status`, {}, token).catch(() => undefined);
      if (active && payment?.status === "PAID") {
        setWallet(await request<Wallet>("/provider/wallet", {}, token));
        setPendingCommissionReference(undefined);
      }
    };
    void verify();
    const timer = setInterval(() => void verify(), 2500);
    const subscription = AppState.addEventListener("change", (state) => { if (state === "active") void verify(); });
    return () => { active = false; clearInterval(timer); subscription.remove(); };
  }, [pendingCommissionReference, token]);

  async function refreshWallet() {
    setWallet(await request<Wallet>("/provider/wallet", {}, token));
  }
  async function saveBank() {
    if (!token) return;
    await act(async () => { await request("/provider/bank-account", { method: "PUT", body: JSON.stringify(bank) }, token); });
  }
  async function requestPayout() {
    if (!token) return;
    if (!/^\d+$/.test(payoutNaira)) return setError("Enter a whole-naira payout amount greater than zero.");
    const amountKobo = BigInt(payoutNaira) * 100n;
    if (amountKobo <= 0n) return setError("Enter a whole-naira payout amount greater than zero.");
    await act(async () => { await request("/provider/payouts", { method: "POST", body: JSON.stringify({ amountKobo: amountKobo.toString() }) }, token); setPayouts(await request<Payout[]>("/provider/payouts", {}, token)); setPayoutNaira(""); });
  }
  async function settleCommission(requestId: string) {
    if (!token) return;
    await act(async () => {
      const initialized = await request<{ reference: string; authorizationUrl: string }>("/payments/commission/initialize", { method: "POST", body: JSON.stringify({ requestId }) }, token);
      setPendingCommissionReference(initialized.reference);
      await Linking.openURL(initialized.authorizationUrl);
    });
  }
  async function rateCustomer(requestId: string, rating: number) {
    if (!token) return;
    await act(async () => {
      await request(`/provider/jobs/${requestId}/rating`, { method: "POST", body: JSON.stringify({ rating }) }, token);
      setProviderJobs(await request<ProviderJobHistory[]>("/provider/jobs", {}, token));
    });
  }
  async function markAllNotificationsRead() {
    await act(async () => { await request("/notifications/read-all", { method: "POST" }, token); setProviderNotifications((items) => items.map((item) => ({ ...item, readAt: item.readAt ?? new Date().toISOString() }))); });
  }
  async function readNotification(item: InboxNotification) {
    await act(async () => { await request(`/notifications/${item.id}/read`, { method: "POST" }, token); setProviderNotifications((items) => items.map((current) => current.id === item.id ? { ...current, readAt: new Date().toISOString() } : current)); });
  }
  /** Forget everything tied to the signed-out account. */
  function reset() {
    setWallet(undefined);
    setPayouts([]);
    setBank(EMPTY_BANK);
    setPayoutNaira("");
    setPendingCommissionReference(undefined);
    setProviderJobs([]);
    setProviderNotifications([]);
  }

  return {
    wallet, payouts, bank, setBank, payoutNaira, setPayoutNaira, pendingCommissionReference, providerJobs, providerNotifications,
    refreshWallet, saveBank, requestPayout, settleCommission, rateCustomer, markAllNotificationsRead, readNotification, reset,
  };
}
