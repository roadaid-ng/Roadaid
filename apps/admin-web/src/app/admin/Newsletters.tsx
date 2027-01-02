"use client";

import { useCallback, useEffect, useState } from "react";
import { Bell, Send } from "lucide-react";

type Audience = "CUSTOMERS" | "PROVIDERS" | "EVERYONE";
type Overview = { audience: Record<Audience, number>; nextAllowedAt: string | null; minGapDays: number };
type Newsletter = { id: string; title: string; body: string; audience: Audience; status: string; recipientCount: number; createdAt: string; completedAt?: string | null };
type Api = <T>(path: string, options?: RequestInit) => Promise<T>;

const AUDIENCES: Array<{ id: Audience; label: string }> = [
  { id: "CUSTOMERS", label: "Customers" },
  { id: "PROVIDERS", label: "Responders" },
  { id: "EVERYONE", label: "Everyone" },
];
const TITLE_MAX = 65;
const BODY_MAX = 240;
const lagos = (value: string) => new Date(value).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

/** How the push looks on a phone's lock screen. Sits above Send on a phone, beside the form on a computer. */
function Preview({ title, body, className }: { title: string; body: string; className: string }) {
  return (
    <section aria-label="Lock screen preview" className={`bg-[#191D23] rounded-2xl p-4 ${className}`}>
      <p className="text-xs font-bold text-slate-300 mb-3">How it looks on their phone</p>
      <div className="bg-white/95 rounded-xl p-3 flex gap-3">
        <span className="w-9 h-9 rounded-lg bg-[#191D23] text-[#F4AE3E] grid place-items-center shrink-0"><Bell size={18} aria-hidden /></span>
        <div className="min-w-0">
          <p className="text-xs text-slate-500">RoadAid · now</p>
          <p className="font-bold text-[#191D23] break-words">{title.trim() || "Your title"}</p>
          <p className="text-sm text-[#191D23] break-words line-clamp-4">{body.trim() || "Your message appears here, as on the phone’s lock screen."}</p>
        </div>
      </div>
    </section>
  );
}

/**
 * Push newsletters to people who turned on "RoadAid news and offers". The API enforces the opt-in, the
 * audience and one send per week; this screen shows the reach and a lock-screen preview before sending.
 */
export function Newsletters({ api }: { api: Api }) {
  const [overview, setOverview] = useState<Overview>();
  const [history, setHistory] = useState<Newsletter[]>([]);
  const [audience, setAudience] = useState<Audience>("CUSTOMERS");
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState<{ tone: "error" | "ok"; text: string }>();

  const load = useCallback(async () => {
    const [nextOverview, nextHistory] = await Promise.all([api<Overview>("/admin/newsletters/overview"), api<Newsletter[]>("/admin/newsletters")]);
    setOverview(nextOverview);
    setHistory(nextHistory);
  }, [api]);

  useEffect(() => { void load().catch((error: Error) => setMessage({ tone: "error", text: error.message })); }, [load]);
  // While a send is still going out, refresh its status every few seconds.
  useEffect(() => {
    if (!history.some((item) => item.status === "SENDING")) return;
    const timer = window.setInterval(() => void load().catch(() => undefined), 4000);
    return () => window.clearInterval(timer);
  }, [history, load]);

  const reach = overview?.audience[audience] ?? 0;
  const blockedUntil = overview?.nextAllowedAt && new Date(overview.nextAllowedAt) > new Date() ? overview.nextAllowedAt : null;
  const titleOk = title.trim().length >= 3 && title.trim().length <= TITLE_MAX;
  const bodyOk = body.trim().length >= 10 && body.trim().length <= BODY_MAX;

  async function send(event: React.FormEvent) {
    event.preventDefault();
    setMessage(undefined);
    if (!titleOk || !bodyOk) return setMessage({ tone: "error", text: "Add a title of 3–65 characters and a message of 10–240 characters." });
    if (!reach) return setMessage({ tone: "error", text: "Nobody in this audience has turned on news and offers yet." });
    const label = AUDIENCES.find((item) => item.id === audience)?.label.toLowerCase();
    if (!window.confirm(`Send “${title.trim()}” to ${reach.toLocaleString("en-NG")} ${label}? It cannot be recalled, and the next newsletter can go out in ${overview?.minGapDays ?? 7} days.`)) return;
    setSending(true);
    try {
      await api("/admin/newsletters", { method: "POST", body: JSON.stringify({ title: title.trim(), body: body.trim(), audience }) });
      setTitle("");
      setBody("");
      setMessage({ tone: "ok", text: "Sending now. It also appears in each person’s in-app inbox." });
      await load();
    } catch (error) {
      setMessage({ tone: "error", text: error instanceof Error ? error.message : "The newsletter was not sent." });
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="grid xl:grid-cols-[minmax(0,1fr)_380px] gap-4 lg:gap-6">
      <section className="bg-white border border-[#DADDD8] rounded-2xl overflow-hidden">
        <div className="px-4 py-3.5 lg:p-5 border-b border-[#DADDD8]">
          <h2 className="hidden lg:block text-2xl font-black">Newsletter</h2>
          <p className="text-sm text-slate-600 lg:mt-1">A push notification to people who turned on “RoadAid news and offers” in the app. One send every {overview?.minGapDays ?? 7} days.</p>
        </div>
        <form onSubmit={(event) => void send(event)} className="p-4 lg:p-5 flex flex-col gap-4">
          <fieldset>
            <legend className="text-sm font-bold">Send to</legend>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {AUDIENCES.map((item) => (
                <label key={item.id} className={`cursor-pointer rounded-xl border px-1.5 py-3 sm:p-3 max-sm:text-center focus-within:ring-2 focus-within:ring-[#191D23] ${audience === item.id ? "border-[#191D23] bg-[#F6F7F5]" : "border-[#DADDD8]"}`}>
                  <input type="radio" name="audience" value={item.id} checked={audience === item.id} onChange={() => setAudience(item.id)} className="sr-only" />
                  <span className="block font-bold">{item.label}</span>
                  <span className="block text-[13px] sm:text-sm text-slate-600 tabular-nums">{overview ? `${overview.audience[item.id].toLocaleString("en-NG")} opted in` : "…"}</span>
                </label>
              ))}
            </div>
          </fieldset>
          <label className="text-sm font-bold">
            Title
            <input value={title} onChange={(event) => setTitle(event.target.value)} maxLength={TITLE_MAX} placeholder="Towing now covers Kubwa" className="mt-1 w-full h-12 lg:h-11 max-lg:text-base px-3 rounded-lg border border-[#C9CDD2] font-normal focus:outline-none focus:ring-2 focus:ring-[#191D23]" />
            <span className="block text-xs font-normal text-slate-500 mt-1 text-right tabular-nums">{title.length}/{TITLE_MAX}</span>
          </label>
          <label className="text-sm font-bold">
            Message
            <textarea value={body} onChange={(event) => setBody(event.target.value)} maxLength={BODY_MAX} rows={4} placeholder="Stuck outside Kubwa? RoadAid towing now reaches you there too. Open the app to request help." className="mt-1 w-full max-lg:text-base p-3 rounded-lg border border-[#C9CDD2] font-normal focus:outline-none focus:ring-2 focus:ring-[#191D23]" />
            <span className="block text-xs font-normal text-slate-500 mt-1 text-right tabular-nums">{body.length}/{BODY_MAX}</span>
          </label>
          <Preview title={title} body={body} className="lg:hidden" />
          {message ? <p role={message.tone === "error" ? "alert" : "status"} className={`text-sm font-semibold ${message.tone === "error" ? "text-red-800" : "text-green-800"}`}>{message.text}</p> : null}
          {blockedUntil ? <p className="text-sm text-slate-700 bg-[#FFF4DF] rounded-lg p-3">The next newsletter can go out on {lagos(blockedUntil)}.</p> : null}
          <button disabled={sending || Boolean(blockedUntil)} className="h-12 rounded-xl bg-[#191D23] text-white font-extrabold inline-flex items-center justify-center gap-2 disabled:bg-[#C9CDD2] disabled:text-slate-600">
            <Send size={17} aria-hidden /> {sending ? "Sending…" : `Send to ${reach.toLocaleString("en-NG")} ${reach === 1 ? "person" : "people"}`}
          </button>
        </form>
      </section>

      <div className="flex flex-col gap-6">
        <Preview title={title} body={body} className="hidden lg:block" />

        <section className="bg-white border border-[#DADDD8] rounded-2xl overflow-hidden">
          <h3 className="px-4 py-3.5 lg:p-5 border-b border-[#DADDD8] font-black">Sent</h3>
          <div className="divide-y divide-[#E3E5E1]">
            {history.length ? history.map((item) => (
              <div key={item.id} className="px-4 py-3.5 lg:p-5">
                <div className="flex items-start justify-between gap-3">
                  <p className="font-bold">{item.title}</p>
                  <span className={`text-xs font-bold rounded-full px-2 py-0.5 shrink-0 ${item.status === "SENT" ? "bg-green-100 text-green-900" : item.status === "FAILED" ? "bg-red-100 text-red-900" : "bg-[#FFF4DF] text-[#6B4A0F]"}`}>{item.status === "SENT" ? "Sent" : item.status === "FAILED" ? "Failed" : "Sending"}</span>
                </div>
                <p className="text-sm mt-1">{item.body}</p>
                <p className="text-xs text-slate-500 mt-2 tabular-nums">{lagos(item.createdAt)} · {AUDIENCES.find((a) => a.id === item.audience)?.label} · {item.recipientCount.toLocaleString("en-NG")} people</p>
              </div>
            )) : <p className="p-5 text-sm text-slate-600">Newsletters you send appear here.</p>}
          </div>
        </section>
      </div>
    </div>
  );
}
