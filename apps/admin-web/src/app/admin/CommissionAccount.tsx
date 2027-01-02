"use client";

import { useState } from "react";

type Account = { bankName: string; accountNumber: string; accountName: string };
export type SavedAccount = Account & { updatedAt: string; updatedByName: string | null };
type Api = <T>(path: string, options?: RequestInit) => Promise<T>;

const field = "mt-1 w-full h-12 lg:h-11 max-lg:text-base px-3 rounded-lg border border-[#C9CDD2] bg-white font-normal focus:outline-none focus:ring-2 focus:ring-[#191D23]";
const primary = "flex-1 h-12 lg:h-11 rounded-xl bg-[#191D23] text-white font-extrabold disabled:bg-[#C9CDD2] disabled:text-slate-600";
const secondary = "h-12 lg:h-11 px-4 rounded-xl border border-[#C9CDD2] font-bold";
const lagos = (value: string) => new Date(value).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

function Details({ account }: { account: Account }) {
  return (
    <dl className="max-w-md text-sm grid grid-cols-[auto_minmax(0,1fr)] gap-x-4 gap-y-1.5">
      <dt className="text-slate-600">Bank</dt><dd className="font-bold text-right break-words">{account.bankName}</dd>
      <dt className="text-slate-600">Account number</dt><dd className="font-bold text-right tabular-nums">{account.accountNumber}</dd>
      <dt className="text-slate-600">Account name</dt><dd className="font-bold text-right break-words">{account.accountName}</dd>
    </dl>
  );
}

/**
 * The account providers see for paying cash commission. Finance can read it; only a super admin can change it,
 * after checking the old and new details side by side.
 */
export function CommissionAccount({ account, canEdit, api, onSaved }: { account: SavedAccount | null; canEdit: boolean; api: Api; onSaved: () => Promise<void> }) {
  const [step, setStep] = useState<"view" | "edit" | "review">("view");
  const [form, setForm] = useState<Account>({ bankName: "", accountNumber: "", accountName: "" });
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string }>();

  const next: Account = { bankName: form.bankName.trim(), accountNumber: form.accountNumber.replace(/\s/g, ""), accountName: form.accountName.trim() };
  const numberOk = /^\d{10}$/.test(next.accountNumber);
  const unchanged = Boolean(account && account.bankName === next.bankName && account.accountNumber === next.accountNumber && account.accountName === next.accountName);
  const ready = next.bankName.length > 1 && next.accountName.length > 1 && numberOk && !unchanged;

  function edit() {
    setForm({ bankName: account?.bankName ?? "", accountNumber: account?.accountNumber ?? "", accountName: account?.accountName ?? "" });
    setMessage(undefined);
    setStep("edit");
  }

  async function save() {
    setSaving(true);
    setMessage(undefined);
    try {
      await api("/admin/commission-account", { method: "POST", body: JSON.stringify(next) });
      setStep("view");
      setMessage({ tone: "ok", text: "Saved. Responders now see this account." });
      await onSaved();
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "The account was not saved." });
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="bg-white border border-[#DADDD8] rounded-2xl overflow-hidden">
      <div className="px-4 py-3.5 lg:p-5 border-b border-[#DADDD8]">
        <h3 className="font-black">RoadAid bank account</h3>
        <p className="text-sm text-slate-600 mt-1">Responders see this account and pay their commission into it.</p>
      </div>
      <div className="p-4 lg:p-5 flex flex-col gap-4">
        {step === "view" ? (
          <>
            {account ? (
              <>
                <Details account={account} />
                <p className="text-xs text-slate-600">Changed {lagos(account.updatedAt)}{account.updatedByName ? ` by ${account.updatedByName}` : ""}</p>
              </>
            ) : <p className="text-sm">No account set. Responders are told to contact support.</p>}
            {canEdit ? <button type="button" onClick={edit} className="max-w-md h-12 lg:h-11 px-4 rounded-xl border border-[#191D23] font-bold">{account ? "Change account" : "Add account"}</button> : <p className="text-xs text-slate-600">Only a super admin can change this.</p>}
          </>
        ) : step === "edit" ? (
          <form className="max-w-md flex flex-col gap-4" onSubmit={(event) => { event.preventDefault(); if (ready) setStep("review"); }}>
            <label className="text-sm font-bold">Bank name<input autoFocus maxLength={80} className={field} value={form.bankName} onChange={(event) => setForm({ ...form, bankName: event.target.value })} /></label>
            <label className="text-sm font-bold">Account number
              <input inputMode="numeric" autoComplete="off" maxLength={14} aria-describedby="account-number-help" className={`${field} tabular-nums`} value={form.accountNumber} onChange={(event) => setForm({ ...form, accountNumber: event.target.value })} />
              <span id="account-number-help" className="block text-xs font-normal text-slate-600 mt-1">10 digits{next.accountNumber && !numberOk ? `, you have ${next.accountNumber.length}` : ""}</span>
            </label>
            <label className="text-sm font-bold">Account name<input maxLength={100} className={field} value={form.accountName} onChange={(event) => setForm({ ...form, accountName: event.target.value })} /><span className="block text-xs font-normal text-slate-600 mt-1">Exactly as the bank shows it</span></label>
            <div className="max-w-md flex gap-2">
              <button disabled={!ready} className={primary}>Review</button>
              <button type="button" onClick={() => setStep("view")} className={secondary}>Cancel</button>
            </div>
          </form>
        ) : (
          <>
            {account ? <div><p className="text-sm font-bold mb-2">Now</p><Details account={account} /></div> : null}
            <div className={account ? "border-t border-[#E3E5E1] pt-4" : undefined}><p className="text-sm font-bold mb-2">New</p><Details account={next} /></div>
            <p className="text-sm rounded-lg bg-[#FFF4DF] p-3">Check every digit. Responders will send money to this account as soon as you save.</p>
            <div className="max-w-md flex gap-2">
              <button type="button" disabled={saving} onClick={() => void save()} className={primary}>{saving ? "Saving…" : "Save account"}</button>
              <button type="button" disabled={saving} onClick={() => setStep("edit")} className={secondary}>Back</button>
            </div>
          </>
        )}
        {message ? <p role={message.tone === "error" ? "alert" : "status"} className={`text-sm font-semibold ${message.tone === "error" ? "text-red-800" : "text-green-800"}`}>{message.text}</p> : null}
      </div>
    </section>
  );
}
