import React from "react";
import { Text } from "react-native";
import { Button, Field, mutedText, Notice, SecondaryButton, Summary } from "../ui";
import { money, readable } from "./helpers";
import { pageStyles as p } from "./PageShell";
import type { Payout, Wallet } from "./types";

type Bank = { bankName: string; accountNumber: string; accountName: string };

const lagosDay = (date: Date) => new Intl.DateTimeFormat("en-CA", { timeZone: "Africa/Lagos" }).format(date);

/** Wallet balance, cash commission, today's earnings, bank account and payout requests. */
export function EarningsPanel({ wallet, payouts, bank, onBank, payoutNaira, onPayoutNaira, pendingCommissionReference, busy, onSettleCommission, onSaveBank, onRequestPayout }: {
  wallet?: Wallet;
  payouts: Payout[];
  bank: Bank; onBank: (value: Bank) => void;
  payoutNaira: string; onPayoutNaira: (value: string) => void;
  pendingCommissionReference?: string;
  busy: boolean;
  onSettleCommission: (requestId: string) => void;
  onSaveBank: () => void;
  onRequestPayout: () => void;
}) {
  const todayKey = lagosDay(new Date());
  const todaysCredits = wallet?.entries.filter((entry) =>
    entry.amountKobo > 0 && lagosDay(new Date(entry.createdAt)) === todayKey,
  ) ?? [];
  const todayEarningsKobo = todaysCredits.reduce((total, entry) => total + entry.amountKobo, 0);
  return (
    <>
      <Text style={p.section}>EARNINGS & PAYOUTS</Text>
      <Summary label="Available balance" value={money(wallet?.balanceKobo ?? 0)} />
      <Summary label="Cash commission due" value={money(wallet?.cashCommissionDueKobo ?? 0)} />
      <Summary label="Commission limit" value={money(wallet?.cashCommissionLimitKobo ?? 0)} />
      {wallet?.commissionBlocked ? <Notice title="Repayment required" body="You have reached your cash commission limit and cannot go online or receive offers until you repay enough commission." warning /> : wallet?.cashCommissionDueKobo ? <Notice title={`${money(wallet.cashCommissionRemainingKobo)} allowance remaining`} body="Repay cash commission before reaching the limit to keep receiving offers." /> : null}
      <Summary label="Today’s completed payments" value={String(todaysCredits.length)} />
      <Summary label="Today’s earnings" value={money(todayEarningsKobo)} />
      {pendingCommissionReference ? <Notice title="Confirming commission payment" body="We are verifying your Paystack payment. Do not submit it again." /> : null}
      {wallet?.cashCommissions.map((commission) => <SecondaryButton key={commission.requestId} label={`Pay ${money(commission.amountKobo)} for ${commission.code}`} onPress={() => onSettleCommission(commission.requestId)} disabled={busy || Boolean(pendingCommissionReference)} />)}
      {wallet?.entries.length ? wallet.entries.slice(0, 5).map((entry) => <Summary key={entry.id} label={entry.description} value={`${entry.amountKobo < 0 ? "−" : "+"}${money(Math.abs(entry.amountKobo))}`} />) : <Notice title="No earnings yet" body="Completed paid jobs will appear here automatically." />}
      <Field label="Bank name" value={bank.bankName} onChangeText={(bankName) => onBank({ ...bank, bankName })} maxLength={100} />
      <Field label="10-digit account number" value={bank.accountNumber} onChangeText={(accountNumber) => onBank({ ...bank, accountNumber: accountNumber.replace(/\D/g, "").slice(0, 10) })} keyboardType="number-pad" />
      <Field label="Account name" value={bank.accountName} onChangeText={(accountName) => onBank({ ...bank, accountName })} maxLength={255} />
      <Button label="Save bank account" onPress={onSaveBank} busy={busy} disabled={!bank.bankName.trim() || bank.accountNumber.length !== 10 || !bank.accountName.trim()} />
      <Field label="Payout amount (whole naira)" value={payoutNaira} onChangeText={(value) => onPayoutNaira(value.replace(/\D/g, ""))} keyboardType="number-pad" />
      <Button label="Request payout" onPress={onRequestPayout} busy={busy} disabled={!payoutNaira || Boolean(payouts.find((payout) => payout.status === "REQUESTED"))} />
      {payouts.length ? payouts.slice(0, 5).map((payout) => <Summary key={payout.id} label={`${new Date(payout.requestedAt).toLocaleDateString("en-NG")} · ${readable(payout.status)}`} value={money(payout.amountKobo)} />) : <Text style={mutedText.muted}>No payout requests yet.</Text>}
    </>
  );
}
