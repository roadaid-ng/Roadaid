"use client";

import { useCallback, useEffect, useState } from "react";
import { Landmark } from "lucide-react";
import { CommissionAccount, type SavedAccount } from "./CommissionAccount";

type Owing = { providerId: string; fullName: string | null; businessName: string | null; phone: string; dueKobo: string; jobs: number; oldestAt: string; transferReference: string; blocked: boolean };
type Payment = { id: string; providerId: string; providerName: string; transferReference: string; amountKobo: string; bankReference: string; createdAt: string };
type Overview = { limitKobo: string; owing: Owing[]; payments: Payment[]; settlementAccount: SavedAccount | null };
type Api = <T>(path: string, options?: RequestInit) => Promise<T>;

const ZERO = BigInt(0);
const HUNDRED = BigInt(100);
const naira = (kobo: string | bigint) => {
  const value = BigInt(kobo);
  const whole = (value / HUNDRED).toLocaleString("en-NG");
  const part = value % HUNDRED;
  return `₦${whole}${part ? `.${part.toString().padStart(2, "0")}` : ""}`;
};
/** "12,500.50" → 1250050n. Parsed as text so no floating point touches money. */
function toKobo(input: string): bigint | null {
  const match = input.replace(/[₦,\s]/g, "").match(/^(\d{1,13})(?:\.(\d{1,2}))?$/);
  return match ? BigInt(match[1]) * HUNDRED + BigInt((match[2] ?? "").padEnd(2, "0")) : null;
}
const lagos = (value: string) => new Date(value).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

/**
 * Cash commission that providers pay back by bank transfer. Finance matches a transfer on the bank statement
 * to the provider's reference and records it here; the API spreads it over the oldest unpaid jobs and refuses
 * more than is owed or a bank reference already used.
 */
export function CommissionTransfers({ api, canEditAccount }: { api: Api; canEditAccount: boolean }) {
  const [overview, setOverview] = useState<Overview>();
  const [selected, setSelected] = useState<Owing>();
  const [amount, setAmount] = useState("");
  const [bankReference, setBankReference] = useState("");
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string }>();

  const load = useCallback(async () => setOverview(await api<Overview>("/admin/commissions")), [api]);
  useEffect(() => { void load().catch((error: Error) => setMessage({ tone: "error", text: error.message })); }, [load]);

  function choose(row: Owing) {
    setSelected(row);
    setAmount(naira(row.dueKobo).slice(1));
    setBankReference("");
    setMessage(undefined);
    // On a phone the form takes the place of the list, so start at its top.
    if (window.matchMedia("(max-width: 1023px)").matches) window.scrollTo({ top: 0, behavior: "instant" });
  }

  const amountKobo = toKobo(amount);
  const dueKobo = selected ? BigInt(selected.dueKobo) : ZERO;
  const amountError = !amount ? "" : amountKobo === null || amountKobo <= ZERO ? "Enter an amount in naira, e.g. 12,500" : amountKobo > dueKobo ? `More than the ${naira(dueKobo)} owed. Record ${naira(dueKobo)} and refund the extra ${naira(amountKobo - dueKobo)}.` : "";

  async function record(event: React.FormEvent) {
    event.preventDefault();
    if (!selected || amountKobo === null || amountError || !bankReference.trim()) return;
    const name = selected.businessName || selected.fullName || selected.phone;
    if (!window.confirm(`Record ${naira(amountKobo)} received from ${name} (bank reference ${bankReference.trim()})? Check it is on RoadAid’s bank statement first.`)) return;
    setSaving(true);
    setMessage(undefined);
    try {
      const result = await api<{ remainingDueKobo: string; unblocked: boolean }>(`/admin/providers/${selected.providerId}/commission-payments`, { method: "POST", body: JSON.stringify({ amountKobo: amountKobo.toString(), bankReference: bankReference.trim() }) });
      setMessage({ tone: "ok", text: `Recorded. ${name} now owes ${naira(result.remainingDueKobo)}${result.unblocked ? " and can go online again" : ""}.` });
      setSelected(undefined);
      setAmount("");
      setBankReference("");
      await load();
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "The payment was not recorded." });
    } finally {
      setSaving(false);
    }
  }

  const totalDue = overview?.owing.reduce((sum, row) => sum + BigInt(row.dueKobo), ZERO) ?? ZERO;

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-4 lg:gap-6">
      <section className={`${selected ? "max-lg:hidden" : "max-lg:order-2"} min-w-0 bg-white border border-[#DADDD8] rounded-2xl overflow-hidden`}>
        <div className="px-4 py-3.5 lg:p-5 border-b border-[#DADDD8] flex items-start gap-3">
          <Landmark size={19} className="hidden lg:block text-[#191D23] mt-1 shrink-0" aria-hidden />
          <div>
            <h3 className="font-black">Cash commission owed</h3>
            <p className="text-sm text-slate-500 mt-1">Responders transfer to RoadAid’s account with their reference in the narration. Offers pause at {overview ? naira(overview.limitKobo) : "…"} owed. <span className="hidden lg:inline">Total owed: </span><span className="hidden lg:inline font-bold text-[#191D23] tabular-nums">{naira(totalDue)}</span></p>
          </div>
        </div>
        <p className="lg:hidden px-4 py-3.5 bg-[#FFF4DF] flex items-baseline justify-between gap-3">Total owed <span className="text-2xl font-extrabold tabular-nums">{naira(totalDue)}</span></p>
        <ul className="lg:hidden divide-y divide-[#E3E5E1]">
          {overview?.owing.map((row) => (
            <li key={row.providerId} className="px-4 py-3.5">
              <div className="flex items-start justify-between gap-3"><p className="font-extrabold min-w-0">{row.businessName || row.fullName || "Unnamed responder"}</p><p className="text-lg leading-6 font-extrabold tabular-nums">{naira(row.dueKobo)}</p></div>
              <p className="mt-1 text-sm text-slate-600 tabular-nums">{row.phone}</p>
              <p className="text-sm text-slate-600"><span className="font-mono font-bold text-[#191D23]">{row.transferReference}</span> · {row.jobs} {row.jobs === 1 ? "job" : "jobs"} since {new Date(row.oldestAt).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short" })}</p>
              {row.blocked ? <p className="mt-2 inline-block rounded-full bg-red-100 text-red-800 text-xs font-bold px-2.5 py-1">Offers paused</p> : null}
              <button type="button" onClick={() => choose(row)} aria-label={`Record transfer from ${row.businessName || row.fullName || row.phone}`} className={`mt-3 w-full h-12 rounded-xl border font-bold ${row.blocked ? "border-[#191D23] bg-[#191D23] text-white" : "border-[#A9AFB7] bg-white"}`}>Record transfer</button>
            </li>
          ))}
        </ul>
        <div className="lg:overflow-x-auto">
          <table className="hidden lg:table w-full text-sm">
            <thead className="bg-[#EEF0EC] text-left text-slate-600"><tr><th className="p-4">Responder</th><th className="p-4">Reference</th><th className="p-4 text-right">Owed</th><th className="p-4 text-right">Jobs</th><th className="p-4">Since</th><th className="p-4"><span className="sr-only">Record</span></th></tr></thead>
            <tbody className="divide-y divide-[#E3E5E1]">
              {overview?.owing.map((row) => (
                <tr key={row.providerId} className={selected?.providerId === row.providerId ? "bg-[#F6F7F5]" : undefined}>
                  <td className="p-4"><p className="font-black">{row.businessName || row.fullName || "Unnamed responder"}</p><p className="text-xs text-slate-500 tabular-nums">{row.phone}</p></td>
                  <td className="p-4 font-mono font-bold">{row.transferReference}</td>
                  <td className="p-4 text-right tabular-nums font-bold">{naira(row.dueKobo)}{row.blocked ? <span className="block text-xs font-bold text-red-800">Offers paused</span> : null}</td>
                  <td className="p-4 text-right tabular-nums">{row.jobs}</td>
                  <td className="p-4 text-slate-500 whitespace-nowrap">{new Date(row.oldestAt).toLocaleDateString("en-NG", { timeZone: "Africa/Lagos" })}</td>
                  <td className="p-4 text-right"><button type="button" onClick={() => choose(row)} className="h-9 px-3 rounded-lg border border-[#191D23] font-bold hover:bg-[#191D23] hover:text-white">Record transfer</button></td>
                </tr>
              ))}
            </tbody>
          </table>
          {overview && !overview.owing.length ? <p className="p-5 text-sm text-slate-600">No responder owes cash commission.</p> : null}
        </div>
      </section>

      <div className="max-lg:contents lg:flex flex-col gap-6">
        <section className={`${selected || message ? "max-lg:order-1" : "max-lg:hidden"} bg-white border border-[#DADDD8] rounded-2xl overflow-hidden`}>
          <h3 className="px-4 py-3.5 lg:p-5 border-b border-[#DADDD8] font-black">Record a transfer</h3>
          {selected ? (
            <form onSubmit={(event) => void record(event)} className="p-4 lg:p-5 flex flex-col gap-4">
              <p className="text-sm">{selected.businessName || selected.fullName || selected.phone} · <span className="font-mono font-bold">{selected.transferReference}</span><br /><span className="text-slate-600">Owes {naira(selected.dueKobo)} across {selected.jobs} {selected.jobs === 1 ? "job" : "jobs"}</span></p>
              <label className="text-sm font-bold">Amount received (₦)
                <input value={amount} onChange={(event) => setAmount(event.target.value)} inputMode="decimal" aria-invalid={Boolean(amountError)} className="mt-1 w-full h-12 lg:h-11 max-lg:text-base px-3 rounded-lg border border-[#C9CDD2] font-normal tabular-nums focus:outline-none focus:ring-2 focus:ring-[#191D23]" />
                {amountError ? <span role="alert" className="block text-xs font-semibold text-red-800 mt-1">{amountError}</span> : <span className="block text-xs font-normal text-slate-500 mt-1">Paid oldest jobs first. Part-payments are fine.</span>}
              </label>
              <label className="text-sm font-bold">Bank transaction reference
                <input value={bankReference} onChange={(event) => setBankReference(event.target.value)} maxLength={100} placeholder="From the bank statement" className="mt-1 w-full h-12 lg:h-11 max-lg:text-base px-3 rounded-lg border border-[#C9CDD2] font-normal focus:outline-none focus:ring-2 focus:ring-[#191D23]" />
              </label>
              <div className="flex gap-2">
                <button disabled={saving || !amountKobo || Boolean(amountError) || !bankReference.trim()} className="flex-1 h-12 lg:h-11 rounded-xl bg-[#191D23] text-white font-extrabold disabled:bg-[#C9CDD2] disabled:text-slate-600">{saving ? "Recording…" : "Record payment"}</button>
                <button type="button" onClick={() => setSelected(undefined)} className="h-12 lg:h-11 px-4 rounded-xl border border-[#C9CDD2] font-bold">Cancel</button>
              </div>
            </form>
          ) : <p className="hidden lg:block p-5 text-sm text-slate-600">Choose “Record transfer” next to a responder once the money is on RoadAid’s bank statement.</p>}
          {message ? <p role={message.tone === "error" ? "alert" : "status"} className={`px-4 lg:px-5 max-lg:pt-4 pb-4 lg:pb-5 text-sm font-semibold ${message.tone === "error" ? "text-red-800" : "text-green-800"}`}>{message.text}</p> : null}
        </section>

        {overview ? <div className={selected ? "max-lg:hidden" : "max-lg:order-3"}><CommissionAccount account={overview.settlementAccount} canEdit={canEditAccount} api={api} onSaved={load} /></div> : null}

        <section className={`${selected ? "max-lg:hidden" : "max-lg:order-4"} bg-white border border-[#DADDD8] rounded-2xl overflow-hidden`}>
          <h3 className="px-4 py-3.5 lg:p-5 border-b border-[#DADDD8] font-black">Recent transfers</h3>
          <div className="divide-y divide-[#E3E5E1] lg:max-h-[420px] lg:overflow-y-auto">
            {overview?.payments.length ? overview.payments.map((payment) => (
              <div key={payment.id} className="px-4 py-3.5 lg:p-5 flex items-start justify-between gap-3">
                <div className="min-w-0"><p className="font-bold truncate">{payment.providerName}</p><p className="text-xs text-slate-500 mt-1 truncate">{payment.transferReference} · bank ref {payment.bankReference}</p><p className="text-xs text-slate-500 tabular-nums">{lagos(payment.createdAt)}</p></div>
                <p className="font-black tabular-nums shrink-0">{naira(payment.amountKobo)}</p>
              </div>
            )) : <p className="p-5 text-sm text-slate-600">Transfers you record appear here.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
