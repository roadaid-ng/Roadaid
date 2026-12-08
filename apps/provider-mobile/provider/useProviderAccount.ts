import { useEffect, useState } from "react";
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

  async function refreshWallet() {
    setWallet(await request<Wallet>("/provider/wallet", {}, token));
  }
  /** Resolves true once the bank account is saved, so the screen can close its form. */
  async function saveBank() {
    if (!token) return false;
    let saved = false;
    await act(async () => { await request("/provider/bank-account", { method: "PUT", body: JSON.stringify(bank) }, token); saved = true; });
    return saved;
  }
  /** Pull to refresh on the account page: wallet, payouts, jobs and notifications. */
  async function refreshAll() {
    if (!token) return;
    const [nextWallet, nextPayouts, jobs, notifications] = await Promise.all([
      request<Wallet>("/provider/wallet", {}, token),
      request<Payout[]>("/provider/payouts", {}, token),
      request<ProviderJobHistory[]>("/provider/jobs", {}, token),
      request<InboxNotification[]>("/notifications", {}, token),
    ]).catch(() => [undefined, undefined, undefined, undefined] as const);
    if (nextWallet) setWallet(nextWallet);
    if (nextPayouts) setPayouts(nextPayouts);
    if (jobs) setProviderJobs(jobs);
    if (notifications) setProviderNotifications(notifications);
  }
  /** Resolves true once the payout request is sent. */
  async function requestPayout() {
    if (!token) return false;
    if (!/^\d+$/.test(payoutNaira)) { setError("Enter a whole-naira payout amount greater than zero."); return false; }
    const amountKobo = BigInt(payoutNaira) * 100n;
    if (amountKobo <= 0n) { setError("Enter a whole-naira payout amount greater than zero."); return false; }
    let sent = false;
    await act(async () => { await request("/provider/payouts", { method: "POST", body: JSON.stringify({ amountKobo: amountKobo.toString() }) }, token); setPayouts(await request<Payout[]>("/provider/payouts", {}, token)); setPayoutNaira(""); sent = true; });
    return sent;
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
    setProviderJobs([]);
    setProviderNotifications([]);
  }

  return {
    wallet, payouts, bank, setBank, payoutNaira, setPayoutNaira, providerJobs, providerNotifications,
    refreshWallet, refreshAll, saveBank, requestPayout, rateCustomer, markAllNotificationsRead, readNotification, reset,
  };
}
