"use client";

import { useState } from "react";

export type PriceRule = {
  id: string;
  serviceType: string;
  baseKobo: number;
  perKmKobo: number;
  perLitreKobo: number;
  minKobo: number;
  towingFreeKm: number;
  active: boolean;
};

export type CommissionSetting = { id: string; serviceType: string; commissionBps: number };

export type PricingSave = {
  rule?: Omit<PriceRule, "id" | "serviceType">;
  commissionBps?: number;
};

const SERVICE_LABELS: Record<string, string> = { FUEL: "Fuel delivery", TOWING: "Towing", LOCKOUT: "Vehicle lockout" };

const naira = (kobo: number) => (kobo / 100).toString();
const nairaLabel = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG", { maximumFractionDigits: 2 })}`;

/** Parses a naira amount typed by an admin into integer kobo, or undefined when it is not a valid amount. */
function toKobo(value: string) {
  const trimmed = value.replace(/[₦,\s]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(trimmed)) return undefined;
  const [whole, fraction = ""] = trimmed.split(".");
  return Number(whole) * 100 + Number(fraction.padEnd(2, "0"));
}

function commissionText(serviceType: string, bps: number) {
  const percent = `${bps / 100}%`;
  return serviceType === "FUEL" ? `RoadAid takes ${percent} of the delivery fee; the fuel cost goes to the responder.` : `RoadAid takes ${percent} of the price.`;
}

export function PricingEditor({ rule, commission, onSave }: { rule: PriceRule; commission?: CommissionSetting; onSave: (change: PricingSave) => Promise<void> }) {
  const [editing, setEditing] = useState(false);
  const [base, setBase] = useState(naira(rule.baseKobo));
  const [variable, setVariable] = useState(naira(rule.serviceType === "FUEL" ? rule.perLitreKobo : rule.perKmKobo));
  const [freeKm, setFreeKm] = useState(String(rule.towingFreeKm));
  const [percent, setPercent] = useState(commission ? String(commission.commissionBps / 100) : "");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);

  const hasVariable = rule.serviceType === "FUEL" || rule.serviceType === "TOWING";
  const baseLabel = rule.serviceType === "FUEL" ? "Delivery fee (₦)" : rule.serviceType === "TOWING" ? "Call-out price (₦)" : "Service price (₦)";
  const variableLabel = rule.serviceType === "FUEL" ? "Fuel price per litre (₦)" : "Price per extra km (₦)";

  function reset() {
    setBase(naira(rule.baseKobo));
    setVariable(naira(rule.serviceType === "FUEL" ? rule.perLitreKobo : rule.perKmKobo));
    setFreeKm(String(rule.towingFreeKm));
    setPercent(commission ? String(commission.commissionBps / 100) : "");
    setError("");
    setEditing(false);
  }

  async function save() {
    const baseKobo = toKobo(base);
    const variableKobo = hasVariable ? toKobo(variable) : 0;
    const km = Number(freeKm);
    if (baseKobo === undefined || baseKobo <= 0) return setError("Enter the price in naira, for example 22000.");
    if (variableKobo === undefined) return setError(`Enter the ${rule.serviceType === "FUEL" ? "price per litre" : "price per km"} in naira.`);
    if (rule.serviceType === "TOWING" && (!Number.isFinite(km) || km < 0)) return setError("Enter the included kilometres as a number, for example 5.");
    const bps = commission ? Math.round(Number(percent) * 100) : undefined;
    if (commission && (!Number.isInteger(bps) || (bps as number) < 0 || (bps as number) > 5000)) return setError("Commission must be between 0% and 50%.");

    const nextRule = {
      baseKobo,
      perLitreKobo: rule.serviceType === "FUEL" ? variableKobo : rule.perLitreKobo,
      perKmKobo: rule.serviceType === "TOWING" ? variableKobo : rule.perKmKobo,
      // The minimum follows the base price so a lower base is never overridden by an old minimum.
      minKobo: baseKobo,
      towingFreeKm: rule.serviceType === "TOWING" ? km : rule.towingFreeKm,
      active: rule.active,
    };
    const ruleChanged = nextRule.baseKobo !== rule.baseKobo || nextRule.perLitreKobo !== rule.perLitreKobo || nextRule.perKmKobo !== rule.perKmKobo || nextRule.minKobo !== rule.minKobo || nextRule.towingFreeKm !== rule.towingFreeKm;
    const commissionChanged = commission !== undefined && bps !== commission.commissionBps;
    if (!ruleChanged && !commissionChanged) return reset();
    setSaving(true);
    setError("");
    try {
      await onSave({ rule: ruleChanged ? nextRule : undefined, commissionBps: commissionChanged ? bps : undefined });
      setEditing(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save pricing.");
    } finally {
      setSaving(false);
    }
  }

  const summary =
    rule.serviceType === "FUEL"
      ? `${nairaLabel(rule.baseKobo)} delivery + ${nairaLabel(rule.perLitreKobo)} per litre`
      : rule.serviceType === "TOWING"
        ? `${nairaLabel(rule.baseKobo)} including ${rule.towingFreeKm} km, then ${nairaLabel(rule.perKmKobo)} per km`
        : `${nairaLabel(rule.baseKobo)} fixed price`;

  if (!editing) {
    return (
      <div className="px-4 py-3.5 lg:p-5 flex items-center justify-between gap-3 lg:gap-5">
        <div className="min-w-0">
          <p className="font-black">{SERVICE_LABELS[rule.serviceType] ?? rule.serviceType}</p>
          <p className="text-sm text-slate-700 mt-1 lg:mt-2 tabular-nums">{summary}</p>
          {commission ? <p className="text-xs text-slate-500 mt-1">{commissionText(rule.serviceType, commission.commissionBps)}</p> : null}
        </div>
        <button onClick={() => setEditing(true)} className="h-12 lg:h-10 px-3.5 lg:px-4 shrink-0 rounded-xl text-[15px] lg:text-sm font-black max-lg:border border-[#A9AFB7] lg:bg-slate-900 lg:text-white lg:hover:bg-slate-700 focus:outline-none focus:ring-4 focus:ring-slate-300">
          Edit price
        </button>
      </div>
    );
  }

  const field = "mt-1 w-full h-12 lg:h-11 max-lg:text-base px-3 rounded-xl border border-[#c8c1b4] bg-white tabular-nums focus:outline-none focus:ring-2 focus:ring-amber-400";
  return (
    <form
      className="p-4 lg:p-5"
      onSubmit={(event) => {
        event.preventDefault();
        void save();
      }}
    >
      <p className="font-black">{SERVICE_LABELS[rule.serviceType] ?? rule.serviceType}</p>
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3 mt-3">
        <label className="text-sm font-bold text-slate-700">
          {baseLabel}
          <input className={field} inputMode="decimal" value={base} onChange={(event) => setBase(event.target.value)} />
        </label>
        {hasVariable ? (
          <label className="text-sm font-bold text-slate-700">
            {variableLabel}
            <input className={field} inputMode="decimal" value={variable} onChange={(event) => setVariable(event.target.value)} />
          </label>
        ) : null}
        {rule.serviceType === "TOWING" ? (
          <label className="text-sm font-bold text-slate-700">
            Kilometres included
            <input className={field} inputMode="decimal" value={freeKm} onChange={(event) => setFreeKm(event.target.value)} />
          </label>
        ) : null}
        {commission ? (
          <label className="text-sm font-bold text-slate-700">
            RoadAid commission (%)
            <input className={field} inputMode="decimal" value={percent} onChange={(event) => setPercent(event.target.value)} />
          </label>
        ) : null}
      </div>
      <p className="text-xs text-slate-500 mt-2">New prices apply to new requests. Requests already made keep the price the customer saw.</p>
      {error ? <p role="alert" className="text-sm text-red-700 font-bold mt-2">{error}</p> : null}
      <div className="flex gap-2 mt-4">
        <button type="submit" disabled={saving} className="max-lg:flex-1 h-12 lg:h-10 px-4 rounded-xl text-sm font-black bg-slate-900 text-white hover:bg-slate-700 disabled:opacity-50 focus:outline-none focus:ring-4 focus:ring-slate-300">
          {saving ? "Saving…" : "Save price"}
        </button>
        <button type="button" onClick={reset} disabled={saving} className="h-12 lg:h-10 px-4 rounded-xl text-sm font-black border border-[#c8c1b4] hover:bg-black/5">
          Cancel
        </button>
      </div>
    </form>
  );
}
