"use client";

import { useState } from "react";
import { Check, ChevronRight, ExternalLink, FileText, MapPin, Phone, Search, Truck } from "lucide-react";

export type ReviewCheck = "LOCATION" | "EQUIPMENT" | "PHONE";
type CheckRecord = { by: string; byName?: string | null; at: string };
export type ToggleCheck = (providerId: string, check: ReviewCheck, done: boolean) => Promise<void>;
export type ReviewDocument = { id: string; docType: string; status: string; note?: string | null; mimeType?: string; signedUrl?: string; createdAt?: string };
export type ReviewService = { id: string; serviceType: string; status: string; rejectionReason?: string | null; details?: Record<string, unknown> | null };
export type ReviewProvider = {
  userId: string;
  onboardingStatus: string;
  businessName?: string | null;
  address?: string | null;
  vehicleMake?: string | null;
  vehicleModel?: string | null;
  vehiclePlate?: string | null;
  equipmentNotes?: string | null;
  rejectionReason?: string | null;
  createdAt?: string;
  updatedAt?: string;
  reviewChecks?: Partial<Record<ReviewCheck, CheckRecord>> | null;
  user?: { fullName?: string | null; phone: string };
  services: ReviewService[];
  documents?: ReviewDocument[];
  operationalStats?: { completedJobs: number; providerCancellations: number; commissionDueKobo: number; commissionLimitKobo: number; commissionBlocked: boolean; walletBalanceKobo: number };
};

const SERVICE_LABELS: Record<string, string> = { FUEL: "Fuel delivery", TOWING: "Towing", LOCKOUT: "Vehicle lockout" };
const DOCUMENT_LABELS: Record<string, string> = { NATIONAL_ID: "National ID", DRIVERS_LICENCE: "Driver's licence", VEHICLE_PAPERS: "Vehicle papers", EQUIPMENT_PHOTO: "Photo of equipment", PROFILE_PHOTO: "Profile photo", OTHER: "Other document" };
const CHECKS: Array<{ id: ReviewCheck; label: string; hint: string }> = [
  { id: "LOCATION", label: "Base location confirmed", hint: "The address is real and inside the Abuja service area." },
  { id: "EQUIPMENT", label: "Gear and vehicle inspected", hint: "Seen in person or on a video call, and it matches the photos." },
  { id: "PHONE", label: "Spoke to the applicant by phone", hint: "They answered on the number they registered with." },
];

const name = (provider: ReviewProvider) => provider.user?.fullName || provider.businessName || "Unnamed responder";
const serviceOf = (provider: ReviewProvider) => provider.services.map((service) => SERVICE_LABELS[service.serviceType] ?? service.serviceType).join(", ") || "No service chosen";
const when = (iso?: string) => (iso ? new Date(iso).toLocaleString("en-NG", { timeZone: "Africa/Lagos", day: "numeric", month: "short", hour: "numeric", minute: "2-digit" }) : "");
const naira = (kobo: number) => `₦${Math.trunc(kobo / 100).toLocaleString("en-NG")}`;

function statusLabel(provider: ReviewProvider) {
  if (provider.onboardingStatus === "SUBMITTED") return provider.documents?.some((doc) => doc.status === "REJECTED") ? { text: "Waiting for new document", tone: "warn" } : { text: "Waiting for review", tone: "warn" };
  if (provider.onboardingStatus === "APPROVED") return { text: "Approved", tone: "good" };
  if (provider.onboardingStatus === "REJECTED") return { text: "Not approved", tone: "bad" };
  if (provider.onboardingStatus === "SUSPENDED") return { text: "Suspended", tone: "bad" };
  return { text: "Still signing up", tone: "neutral" };
}

function Pill({ provider }: { provider: ReviewProvider }) {
  const { text, tone } = statusLabel(provider);
  const style = tone === "good" ? "bg-emerald-50 text-emerald-800" : tone === "bad" ? "bg-red-50 text-red-800" : tone === "warn" ? "bg-amber-50 text-amber-900" : "bg-slate-100 text-slate-700";
  return <span className={`text-xs font-bold px-2.5 py-1 rounded-full whitespace-nowrap ${style}`}>{text}</span>;
}

type Filter = "WAITING" | "APPROVED" | "ALL";

export function ProviderReview({
  providers,
  selected,
  busy,
  onOpen,
  onPost,
  onToggleCheck,
  canDeleteAccounts = false,
}: {
  providers: ReviewProvider[];
  selected?: ReviewProvider;
  busy: boolean;
  onOpen: (id: string) => void;
  onPost: (path: string, body?: object) => Promise<void>;
  onToggleCheck: ToggleCheck;
  canDeleteAccounts?: boolean;
}) {
  const [filter, setFilter] = useState<Filter>("WAITING");
  const [query, setQuery] = useState("");
  const waiting = providers.filter((provider) => provider.onboardingStatus === "SUBMITTED");
  const shown = providers
    .filter((provider) => (filter === "WAITING" ? provider.onboardingStatus === "SUBMITTED" : filter === "APPROVED" ? provider.onboardingStatus === "APPROVED" : true))
    .filter((provider) => {
      const q = query.trim().toLowerCase();
      return !q || [provider.user?.fullName, provider.user?.phone, provider.businessName, provider.vehiclePlate].some((value) => value?.toLowerCase().includes(q));
    });

  return (
    <div className="flex flex-wrap gap-6 items-start">
      <section className={`${selected ? "max-lg:hidden" : ""} flex-[1_1_260px] max-w-full lg:max-w-[320px] min-w-0`} aria-label="Responder applications">
        <div className="grid grid-cols-3 gap-1 p-1 bg-[#E6E8E3] rounded-xl text-sm font-bold" role="tablist">
          {([["WAITING", `Waiting · ${waiting.length}`], ["APPROVED", "Approved"], ["ALL", "All"]] as const).map(([id, label]) => (
            <button key={id} role="tab" aria-selected={filter === id} onClick={() => setFilter(id)} className={`min-h-11 lg:min-h-10 rounded-lg focus:outline-none focus:ring-2 focus:ring-[#191D23] ${filter === id ? "bg-white shadow-sm" : "text-slate-600"}`}>
              {label}
            </button>
          ))}
        </div>
        <label className="relative block mt-3">
          <span className="sr-only">Search responders</span>
          <Search size={16} className="absolute left-3 top-4 lg:top-3.5 text-slate-500" aria-hidden />
          <input value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Name, phone or plate" className="w-full h-12 lg:h-11 max-lg:text-base pl-9 pr-3 rounded-xl border border-[#C9CDD2] bg-white focus:outline-none focus:ring-2 focus:ring-[#191D23]" />
        </label>
        <div className="mt-3 flex flex-col lg:gap-1 max-lg:bg-white max-lg:border border-[#DADDD8] max-lg:rounded-2xl max-lg:divide-y divide-[#E3E5E1] max-lg:overflow-hidden">
          {shown.length ? (
            shown.map((provider) => (
              <button key={provider.userId} onClick={() => onOpen(provider.userId)} aria-current={selected?.userId === provider.userId ? "true" : undefined} className={`text-left px-4 py-3.5 lg:p-3 max-lg:flex items-center gap-3 lg:rounded-xl lg:border focus:outline-none focus:ring-2 max-lg:focus:ring-inset focus:ring-[#191D23] ${selected?.userId === provider.userId ? "bg-white border-[#191D23]" : "border-transparent hover:bg-white"}`}>
                <span className="block flex-1 min-w-0">
                <span className="flex items-center justify-between gap-2">
                  <span className="font-bold truncate">{name(provider)}</span>
                  {filter === "ALL" ? <Pill provider={provider} /> : null}
                </span>
                <span className="block text-sm text-slate-600 mt-0.5 truncate">
                  {serviceOf(provider)} · {provider.user?.phone}
                </span>
                </span>
                <ChevronRight size={20} className="lg:hidden shrink-0 text-slate-600" aria-hidden />
              </button>
            ))
          ) : (
            <p className="p-6 text-center text-sm text-slate-600">{filter === "WAITING" ? "Nobody is waiting for review." : "No responders match."}</p>
          )}
        </div>
      </section>
      <section className={`${selected ? "" : "max-lg:hidden"} flex-[999_1_560px] min-w-0`}>
        {selected ? <ProviderFile key={selected.userId} provider={selected} busy={busy} onPost={onPost} onToggleCheck={onToggleCheck} canDeleteAccounts={canDeleteAccounts} /> : (
          <div className="bg-white border border-[#DADDD8] rounded-2xl p-10 text-center">
            <p className="font-bold text-lg">Pick an application</p>
            <p className="text-slate-600 mt-1">Check the documents, the base location and the gear, then make one decision.</p>
          </div>
        )}
      </section>
    </div>
  );
}

function ProviderFile({ provider, busy, onPost, onToggleCheck, canDeleteAccounts }: { provider: ReviewProvider; busy: boolean; onPost: (path: string, body?: object) => Promise<void>; onToggleCheck: ToggleCheck; canDeleteAccounts: boolean }) {
  const [asking, setAsking] = useState<string>();
  const [reason, setReason] = useState("");
  const [decision, setDecision] = useState<"reject" | "suspend">();
  const [decisionReason, setDecisionReason] = useState("");
  const checks = provider.reviewChecks ?? {};
  // Each tick shows at once and saves on its own; other boxes stay usable while it saves.
  const [saving, setSaving] = useState<Partial<Record<ReviewCheck, boolean>>>({});
  const isDone = (check: ReviewCheck) => saving[check] ?? Boolean(checks[check]);
  const anySaving = Object.keys(saving).length > 0;
  async function toggle(check: ReviewCheck) {
    if (saving[check] !== undefined) return;
    const done = !checks[check];
    setSaving((current) => ({ ...current, [check]: done }));
    try {
      await onToggleCheck(provider.userId, check, done);
    } finally {
      setSaving((current) => {
        const next = { ...current };
        delete next[check];
        return next;
      });
    }
  }
  const documents = provider.documents ?? [];
  const waitingDocs = documents.filter((doc) => doc.status === "REJECTED");
  const hasId = documents.some((doc) => doc.docType === "NATIONAL_ID" || doc.docType === "DRIVERS_LICENCE");
  const documentsOk = hasId && !waitingDocs.length;
  const manualDone = CHECKS.every((check) => isDone(check.id));
  const submitted = provider.onboardingStatus === "SUBMITTED";
  const canApprove = submitted && documentsOk && manualDone && !busy && !anySaving;
  const service = provider.services[0];
  const id = provider.userId;

  async function sendDocumentRequest(documentId: string) {
    if (reason.trim().length < 3) return;
    await onPost(`/admin/documents/${documentId}/reject`, { note: reason.trim() });
    setAsking(undefined);
    setReason("");
  }

  async function confirmDecision() {
    if (!decision || decisionReason.trim().length < 3) return;
    await onPost(`/admin/providers/${id}/${decision}`, { reason: decisionReason.trim() });
    setDecision(undefined);
    setDecisionReason("");
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="lg:hidden flex flex-wrap items-center gap-x-3 gap-y-1"><Pill provider={provider} />{provider.createdAt ? <span className="text-sm text-slate-600">Signed up {when(provider.createdAt)}</span> : null}</div>
      <div className="lg:hidden flex gap-2">
        <a href={`tel:${provider.user?.phone}`} className="flex-1 min-h-12 rounded-xl border border-[#A9AFB7] bg-white flex items-center justify-center gap-2 font-bold"><Phone size={18} aria-hidden />Call</a>
        {provider.address ? <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(provider.address)}`} target="_blank" rel="noreferrer" className="flex-1 min-h-12 rounded-xl border border-[#A9AFB7] bg-white flex items-center justify-center gap-2 font-bold"><MapPin size={18} aria-hidden />Check on map</a> : null}
      </div>
      <div className="hidden lg:flex flex-wrap items-center gap-4">
        <div className="w-14 h-14 rounded-full bg-[#D9DCD6] grid place-items-center font-extrabold text-lg" aria-hidden>{name(provider).slice(0, 1)}</div>
        <div className="flex-[1_1_240px] min-w-0">
          <h2 className="text-2xl font-extrabold tracking-tight">{name(provider)}</h2>
          <p className="text-slate-600 mt-0.5">
            {serviceOf(provider)} · <a href={`tel:${provider.user?.phone}`} className="underline underline-offset-2 tabular-nums">{provider.user?.phone}</a>
            {provider.createdAt ? ` · signed up ${when(provider.createdAt)}` : ""}
          </p>
        </div>
        <Pill provider={provider} />
      </div>
      {provider.rejectionReason && provider.onboardingStatus !== "APPROVED" ? <p className="text-sm bg-red-50 text-red-900 rounded-xl px-4 py-3">Reason given: {provider.rejectionReason}</p> : null}

      <div className="flex flex-wrap gap-4 items-start">
        <div className="flex-[1_1_380px] min-w-0 flex flex-col gap-4">
          <Card title="1. Documents">
            {documents.length ? documents.map((doc) => (
              <div key={doc.id} className={`flex flex-wrap items-center gap-3 px-4 py-3 border-t border-[#E3E5E1] first:border-t-0 ${doc.status === "REJECTED" ? "bg-red-50/60" : ""}`}>
                <DocumentThumb doc={doc} />
                <div className="flex-[1_1_120px] lg:flex-[1_1_160px] min-w-0">
                  <p className="font-bold">{DOCUMENT_LABELS[doc.docType] ?? doc.docType}</p>
                  <p className="text-sm text-slate-600">{doc.status === "APPROVED" ? "Accepted" : doc.status === "REJECTED" ? "New upload requested" : "Uploaded"}{doc.createdAt ? ` · ${when(doc.createdAt)}` : ""}</p>
                </div>
                {doc.signedUrl ? <a href={doc.signedUrl} target="_blank" rel="noreferrer" className="min-h-12 lg:min-h-10 px-3.5 lg:px-3 inline-flex items-center gap-1.5 max-lg:border border-[#A9AFB7] rounded-xl lg:rounded-lg text-sm font-bold hover:bg-black/5">Open <ExternalLink size={14} aria-hidden /></a> : null}
                {doc.status === "REJECTED" ? (
                  <button disabled={busy} onClick={() => void onPost(`/admin/documents/${doc.id}/reopen`)} className="min-h-12 lg:min-h-10 max-lg:ml-14 px-3 rounded-lg text-sm font-bold underline underline-offset-2 disabled:opacity-50">Withdraw request</button>
                ) : (
                  <button disabled={busy} onClick={() => { setAsking(doc.id); setReason(""); }} className="min-h-12 lg:min-h-10 max-lg:ml-14 px-3 rounded-lg text-sm font-bold underline underline-offset-2 disabled:opacity-50">Ask for new upload</button>
                )}
                {doc.status === "REJECTED" && doc.note ? <p className="basis-full text-sm text-red-900">Sent to the responder: “{doc.note}”</p> : null}
                {asking === doc.id ? (
                  <form className="basis-full flex flex-wrap gap-2" onSubmit={(event) => { event.preventDefault(); void sendDocumentRequest(doc.id); }}>
                    <label className="flex-[1_1_240px]">
                      <span className="sr-only">What is wrong with this document?</span>
                      <input autoFocus value={reason} onChange={(event) => setReason(event.target.value)} placeholder="What is wrong? e.g. The photo is blurry" className="w-full h-12 lg:h-11 max-lg:text-base px-3 rounded-lg border border-[#C9CDD2] bg-white focus:outline-none focus:ring-2 focus:ring-[#191D23]" />
                    </label>
                    <button disabled={busy || reason.trim().length < 3} className="h-11 px-4 rounded-lg bg-[#191D23] text-white font-bold disabled:opacity-40">Send to responder</button>
                    <button type="button" onClick={() => setAsking(undefined)} className="h-11 px-3 rounded-lg font-bold hover:bg-black/5">Cancel</button>
                    <p className="basis-full text-xs text-slate-600">The responder gets this as a push notification and can upload a new copy in the app.</p>
                  </form>
                ) : null}
              </div>
            )) : <p className="px-4 py-6 text-slate-600">No documents uploaded yet.</p>}
          </Card>

          <Card title="2. Service and gear">
            <dl className="px-4 py-3 grid sm:grid-cols-2 gap-x-6 gap-y-3 text-sm">
              <Item label="Service" value={service ? SERVICE_LABELS[service.serviceType] ?? service.serviceType : "None chosen"} />
              <Item label="Service vehicle" value={[provider.vehicleMake, provider.vehicleModel].filter(Boolean).join(" ") || "Not given"} extra={provider.vehiclePlate ? <span className="font-mono bg-[#EEF0EC] px-1.5 py-0.5 rounded ml-1">{provider.vehiclePlate}</span> : null} />
              {service?.details ? Object.entries(service.details).map(([key, value]) => <Item key={key} label={detailLabel(key)} value={Array.isArray(value) ? value.filter((item) => item !== "DIESEL").join(", ").toLowerCase() : String(value)} />) : null}
              {provider.equipmentNotes ? <div className="sm:col-span-2"><Item label="Equipment notes" value={provider.equipmentNotes} /></div> : null}
            </dl>
          </Card>

          <Card title="3. Base location">
            <div className="px-4 py-3 flex flex-wrap items-center gap-3">
              <MapPin size={18} aria-hidden className="shrink-0" />
              <p className="flex-[1_1_200px]">{provider.address || "No address given"}</p>
              {provider.address ? <a href={`https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(provider.address)}`} target="_blank" rel="noreferrer" className="hidden lg:inline-flex min-h-10 px-3 items-center gap-1.5 rounded-lg text-sm font-bold hover:bg-black/5">Check on Google Maps <ExternalLink size={14} aria-hidden /></a> : null}
            </div>
          </Card>

          {provider.operationalStats && provider.onboardingStatus === "APPROVED" ? (
            <Card title="Work so far">
              <div className="grid grid-cols-2 md:grid-cols-4 divide-x divide-[#E3E5E1] text-sm">
                <Stat label="Jobs done" value={provider.operationalStats.completedJobs} />
                <Stat label="Cancelled by responder" value={provider.operationalStats.providerCancellations} />
                <Stat label="Commission due" value={naira(provider.operationalStats.commissionDueKobo)} />
                <Stat label="Wallet" value={naira(provider.operationalStats.walletBalanceKobo)} />
              </div>
            </Card>
          ) : null}
        </div>

        <aside className="flex-[1_1_300px] min-w-0 bg-white border border-[#DADDD8] rounded-2xl px-4 pb-4 lg:sticky lg:top-4" aria-label="Decision">
          {submitted ? (
            <>
              <h3 className="py-3 text-lg font-extrabold">Your checks</h3>
              <CheckRow done={documentsOk} label="Documents are clear and valid" note={!hasId ? "No ID document uploaded" : waitingDocs.length ? `${waitingDocs.length} new upload${waitingDocs.length > 1 ? "s" : ""} requested` : "Use “Ask for new upload” if one is wrong"} />
              {CHECKS.map((check) => {
                const record = checks[check.id];
                const pending = saving[check.id] !== undefined;
                return (
                  <CheckRow
                    key={check.id}
                    done={isDone(check.id)}
                    label={check.label}
                    note={pending ? "Saving…" : record ? `${record.byName ?? "An admin"} · ${when(record.at)}` : check.hint}
                    onToggle={() => void toggle(check.id)}
                  />
                );
              })}
              <p className="mt-3 text-sm text-slate-600">Approving turns on their service. The responder gets a push notification with your decision.</p>
              <button disabled={!canApprove} onClick={() => void onPost(`/admin/providers/${id}/approve`)} className="mt-3 w-full h-12 rounded-xl bg-[#191D23] text-white font-extrabold disabled:bg-[#C9CDD2] disabled:text-slate-600 focus:outline-none focus:ring-4 focus:ring-[#191D23]/20">
                Approve responder
              </button>
              {!canApprove ? <p className="text-xs text-slate-600 text-center mt-1.5">Available once every check is ticked</p> : null}
              {decision !== "reject" ? <button disabled={busy} onClick={() => setDecision("reject")} className="mt-2 w-full h-11 rounded-xl border border-red-300 text-red-800 font-bold hover:bg-red-50 disabled:opacity-50">Reject</button> : null}
            </>
          ) : provider.onboardingStatus === "APPROVED" ? (
            <>
              <h3 className="py-3 text-lg font-extrabold">Approved</h3>
              <p className="text-sm text-slate-600">Suspend to stop them getting jobs. They are taken offline straight away.</p>
              {decision !== "suspend" ? <button disabled={busy} onClick={() => setDecision("suspend")} className="mt-3 w-full h-11 rounded-xl border border-red-300 text-red-800 font-bold hover:bg-red-50 disabled:opacity-50">Suspend responder</button> : null}
            </>
          ) : provider.onboardingStatus === "SUSPENDED" ? (
            <>
              <h3 className="py-3 text-lg font-extrabold">Suspended</h3>
              <button disabled={busy} onClick={() => void onPost(`/admin/providers/${id}/reinstate`)} className="mt-1 w-full h-12 rounded-xl bg-[#191D23] text-white font-extrabold disabled:opacity-50">Reinstate responder</button>
            </>
          ) : (
            <>
              <h3 className="py-3 text-lg font-extrabold">{provider.onboardingStatus === "REJECTED" ? "Not approved" : "Not submitted yet"}</h3>
              <p className="text-sm text-slate-600">{provider.onboardingStatus === "REJECTED" ? "If they fix the problem and submit again, the application comes back to the waiting list." : "The responder is still filling in the app. It appears in the waiting list once they submit."}</p>
            </>
          )}
          {decision ? (
            <form className="mt-3 flex flex-col gap-2" onSubmit={(event) => { event.preventDefault(); void confirmDecision(); }}>
              <label className="text-sm font-bold">
                {decision === "reject" ? "Why are you rejecting this application?" : "Why are you suspending this responder?"}
                <textarea autoFocus value={decisionReason} onChange={(event) => setDecisionReason(event.target.value)} rows={3} className="mt-1 w-full p-3 rounded-lg border border-[#C9CDD2] font-normal focus:outline-none focus:ring-2 focus:ring-[#191D23]" />
              </label>
              <div className="flex gap-2">
                <button disabled={busy || decisionReason.trim().length < 3} className="flex-1 h-11 rounded-xl bg-red-700 text-white font-bold disabled:opacity-40">{decision === "reject" ? "Reject application" : "Suspend"}</button>
                <button type="button" onClick={() => setDecision(undefined)} className="h-11 px-4 rounded-xl font-bold hover:bg-black/5">Cancel</button>
              </div>
            </form>
          ) : null}
          {canDeleteAccounts ? (
            <button disabled={busy} onClick={() => { if (window.confirm(`Delete ${name(provider)}'s account on their request? Their name, phone number, documents, bank details and location history are erased; job and payment records stay without their details. This cannot be undone.`)) void onPost(`/admin/users/${id}/delete-account`); }} className="mt-4 w-full min-h-10 text-sm font-bold text-red-800 underline underline-offset-2 disabled:opacity-50">Delete account on request</button>
          ) : null}
        </aside>
      </div>
    </div>
  );
}

function detailLabel(key: string) {
  const labels: Record<string, string> = { containerCapacityLitres: "Container size (litres)", fuelTypes: "Fuel types", truckType: "Truck type", maxVehicleWeightKg: "Heaviest vehicle (kg)", plate: "Truck plate", toolsDescription: "Tools" };
  return labels[key] ?? key;
}

function Card({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="bg-white border border-[#DADDD8] rounded-2xl overflow-hidden">
      <h3 className="px-4 py-3 text-lg font-extrabold border-b border-[#E3E5E1]">{title}</h3>
      {children}
    </section>
  );
}

function Item({ label, value, extra }: { label: string; value: string; extra?: React.ReactNode }) {
  return (
    <div>
      <dt className="text-slate-600">{label}</dt>
      <dd className="font-semibold mt-0.5">{value}{extra}</dd>
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string | number }) {
  return <div className="px-4 py-3"><p className="text-slate-600">{label}</p><p className="font-extrabold tabular-nums mt-0.5">{value}</p></div>;
}

function DocumentThumb({ doc }: { doc: ReviewDocument }) {
  if (doc.signedUrl && doc.mimeType?.startsWith("image/")) {
    // eslint-disable-next-line @next/next/no-img-element -- short-lived signed URL on another host
    return <img src={doc.signedUrl} alt="" className="w-14 h-11 rounded-md object-cover bg-[#D9DCD6] shrink-0" />;
  }
  return <span className="w-14 h-11 rounded-md bg-[#EEF0EC] grid place-items-center shrink-0" aria-hidden>{doc.docType === "EQUIPMENT_PHOTO" ? <Truck size={18} /> : <FileText size={18} />}</span>;
}

function CheckRow({ done, label, note, onToggle }: { done: boolean; label: string; note: string; onToggle?: () => void }) {
  const box = (
    <span className={`mt-0.5 w-6 h-6 rounded-md grid place-items-center shrink-0 ${done ? "bg-[#191D23] text-white" : "border-2 border-slate-500"}`} aria-hidden>
      {done ? <Check size={15} strokeWidth={3} /> : null}
    </span>
  );
  const body = (
    <span className="text-left">
      <span className="block font-semibold">{label}</span>
      <span className="block text-sm text-slate-600 mt-0.5">{note}</span>
    </span>
  );
  if (!onToggle) return <div className="flex gap-3 py-3 border-t border-[#E3E5E1]">{box}{body}</div>;
  // The hover and focus shapes reach 12px past the text on each side (-mx-3 px-3), so the checkbox never
  // touches their edge while the rows stay lined up with the heading. The divider sits outside the shape.
  return (
    <div className="border-t border-[#E3E5E1] py-1">
      <button role="checkbox" aria-checked={done} onClick={onToggle} className="-mx-3 w-[calc(100%+1.5rem)] flex gap-3 px-3 py-2.5 rounded-xl hover:bg-[#F4F5F2] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#191D23]">
        {box}
        {body}
      </button>
    </div>
  );
}

