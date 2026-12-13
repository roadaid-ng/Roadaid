"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, MessageCircle } from "lucide-react";
import { WAITLIST_CITIES } from "@roadaid/shared";

type Entry = { id: string; phone: string; city: string; createdAt: string };
type WaitlistData = { total: number; counts: Array<{ city: string; count: number }>; entries: Entry[] };
type Api = <T>(path: string, options?: RequestInit) => Promise<T>;

const lagos = (value: string) => new Date(value).toLocaleString("en-NG", { timeZone: "Africa/Lagos", dateStyle: "medium", timeStyle: "short" });

/**
 * People who asked on roadaid.ng to hear when RoadAid reaches their city. Operations messages them on WhatsApp by
 * hand when a city opens; nothing is sent automatically. Delete removes a number on request and is audited.
 */
export function Waitlist({ api }: { api: Api }) {
  const [data, setData] = useState<WaitlistData>();
  const [city, setCity] = useState("");
  const [message, setMessage] = useState<string>();

  const load = useCallback(async () => {
    setData(await api<WaitlistData>(`/admin/waitlist${city ? `?city=${encodeURIComponent(city)}` : ""}`));
  }, [api, city]);
  useEffect(() => { void load().catch((error: Error) => setMessage(error.message)); }, [load]);

  async function remove(entry: Entry) {
    if (!window.confirm(`Remove ${entry.phone} (${entry.city}) from the waitlist? This cannot be undone.`)) return;
    try {
      await api(`/admin/waitlist/${entry.id}/delete`, { method: "POST" });
      // Removing a city's last number also removes its filter button, so go back to every city.
      if (city && data?.entries.length === 1) setCity("");
      else await load();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : "The entry was not removed.");
    }
  }

  function exportCsv() {
    const rows = [["joined_lagos_time", "whatsapp", "city"], ...(data?.entries ?? []).map((entry) => [lagos(entry.createdAt), entry.phone, entry.city])];
    const csv = rows.map((row) => row.map((cell) => `"${cell.replace(/"/g, '""')}"`).join(",")).join("\n");
    const url = URL.createObjectURL(new Blob([csv], { type: "text/csv" }));
    const anchor = document.createElement("a");
    anchor.href = url;
    anchor.download = `roadaid-waitlist${city ? `-${city.toLowerCase().replace(/\s+/g, "-")}` : ""}.csv`;
    anchor.click();
    URL.revokeObjectURL(url);
  }

  return (
    <section className="lg:bg-white lg:border border-[#DADDD8] lg:rounded-2xl lg:overflow-hidden">
      <div className="lg:p-5 lg:border-b border-[#DADDD8] flex flex-wrap gap-4 items-start justify-between">
        <div>
          <h2 className="hidden lg:block text-2xl font-black">Waitlist</h2>
          <p className="text-[15px] lg:text-sm text-slate-600 lg:mt-1">People outside Abuja who asked on roadaid.ng to hear when RoadAid reaches their city. {data ? `${data.total.toLocaleString("en-NG")} in total.` : ""}</p>
        </div>
        <div className="hidden lg:flex gap-2 items-center">
          <label className="sr-only" htmlFor="waitlist-city">City</label>
          <select id="waitlist-city" value={city} onChange={(event) => setCity(event.target.value)} className="min-h-11 rounded-lg border border-[#DADDD8] px-3 text-sm font-bold">
            <option value="">All cities</option>
            {WAITLIST_CITIES.map((name) => <option key={name} value={name}>{name}</option>)}
          </select>
          <button type="button" onClick={exportCsv} disabled={!data?.entries.length} className="min-h-11 inline-flex items-center gap-2 rounded-lg bg-[#191D23] px-4 text-sm font-black text-white disabled:opacity-40"><Download size={16} /> Export CSV</button>
        </div>
      </div>
      {message ? <p role="alert" className="lg:px-5 pt-4 text-sm font-bold text-red-700">{message}</p> : null}
      <div className="py-3.5 lg:p-5 flex flex-wrap gap-2 lg:border-b border-[#DADDD8]">
        {data?.total ? <button type="button" aria-pressed={!city} onClick={() => setCity("")} className={`lg:hidden rounded-full min-h-11 px-3.5 text-[15px] font-bold border ${city ? "border-[#A9AFB7] bg-white" : "border-[#191D23] bg-[#191D23] text-white"}`}>All {data.total.toLocaleString("en-NG")}</button> : null}
        {(data?.counts ?? []).filter((row) => row.count > 0).map((row) => (
          <button key={row.city} type="button" aria-pressed={row.city === city} onClick={() => setCity(row.city === city ? "" : row.city)} className={`rounded-full max-lg:min-h-11 px-3.5 lg:px-3 lg:py-1.5 text-[15px] lg:text-sm font-bold max-lg:border ${row.city === city ? "border-[#191D23] bg-[#191D23] text-white" : "border-[#A9AFB7] bg-white lg:bg-[#FFF0D0] lg:text-[#3d2a00]"}`}>{row.city} {row.count.toLocaleString("en-NG")}</button>
        ))}
        {data && !data.total ? <p className="text-sm text-slate-500">Nobody has joined the waitlist yet.</p> : null}
      </div>
      {data?.entries.length ? (
        <>
          <ul className="lg:hidden bg-white border border-[#DADDD8] rounded-2xl divide-y divide-[#E3E5E1]">
            {data.entries.map((entry) => (
              <li key={entry.id} className="pl-4 pr-1 pt-0.5 pb-3 flex items-center gap-2">
                <div className="flex-1 min-w-0">
                  <a className="min-h-11 flex items-center gap-2 font-bold tabular-nums underline underline-offset-2" href={`https://wa.me/${entry.phone.replace("+", "")}`} target="_blank" rel="noreferrer" aria-label={`Message ${entry.phone} on WhatsApp`}><MessageCircle size={18} aria-hidden="true" />{entry.phone}</a>
                  <p className="text-sm text-slate-600">{entry.city} · {lagos(entry.createdAt)}</p>
                </div>
                <button type="button" onClick={() => void remove(entry)} aria-label={`Delete ${entry.phone}`} className="min-h-12 px-3 font-bold text-red-800 underline underline-offset-2">Delete</button>
              </li>
            ))}
          </ul>
          <button type="button" onClick={exportCsv} className="lg:hidden mt-3.5 w-full min-h-12 inline-flex items-center justify-center gap-2 rounded-xl border border-[#A9AFB7] bg-white font-bold"><Download size={18} aria-hidden="true" /> Export CSV</button>
        </>
      ) : null}
      <div className="hidden lg:block overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="bg-[#EEF0EC] text-left text-slate-600"><tr><th className="p-4">Joined</th><th className="p-4">WhatsApp</th><th className="p-4">City</th><th className="p-4"><span className="sr-only">Actions</span></th></tr></thead>
          <tbody className="divide-y divide-[#E3E5E1]">
            {(data?.entries ?? []).map((entry) => (
              <tr key={entry.id}>
                <td className="p-4 text-slate-600 whitespace-nowrap">{lagos(entry.createdAt)}</td>
                <td className="p-4 tabular-nums font-bold"><a className="inline-flex items-center gap-2 hover:underline" href={`https://wa.me/${entry.phone.replace("+", "")}`} target="_blank" rel="noreferrer"><MessageCircle size={15} aria-hidden="true" />{entry.phone}</a></td>
                <td className="p-4">{entry.city}</td>
                <td className="p-4 text-right"><button type="button" onClick={() => void remove(entry)} className="font-bold text-red-700 hover:underline">Delete</button></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      {data && data.entries.length >= 1000 ? <p className="py-3 lg:p-4 text-xs text-slate-600">Showing the newest 1,000. Filter by city to see the rest.</p> : null}
    </section>
  );
}
