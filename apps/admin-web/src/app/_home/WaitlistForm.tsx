"use client";

import { useState } from "react";
import Link from "next/link";
import { CircleCheck, MessageCircle } from "lucide-react";
import { WAITLIST_CITIES, waitlistSignupSchema } from "@roadaid/shared";

const API = (() => {
  const base = (process.env.NEXT_PUBLIC_API_URL ?? "http://localhost:3000").replace(/\/+$/, "");
  return base.endsWith("/v1") ? base : `${base}/v1`;
})();

/** "Not in Abuja?" waitlist: a WhatsApp number and a city, stored by the API for Operations (client, 11 Dec 2026). */
export function WaitlistForm() {
  const [phone, setPhone] = useState("");
  const [city, setCity] = useState("");
  const [website, setWebsite] = useState("");
  const [error, setError] = useState("");
  const [sending, setSending] = useState(false);
  const [joinedCity, setJoinedCity] = useState<string>();

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    setError("");
    const parsed = waitlistSignupSchema.safeParse({ phone, city, website: website || undefined });
    if (!parsed.success) {
      const field = parsed.error.issues[0]?.path[0];
      return setError(field === "city" ? "Choose your city." : "Enter a Nigerian mobile number, like 0803 123 4567.");
    }
    setSending(true);
    try {
      const response = await fetch(`${API}/public/waitlist`, { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ phone, city, website: website || undefined }) });
      if (response.status === 429) throw new Error("Too many sign-ups from this connection. Please try again later.");
      if (!response.ok) throw new Error("We couldn't add you just now. Please try again.");
      setJoinedCity(parsed.data.city);
    } catch (caught) {
      setError(caught instanceof Error && caught.message !== "Failed to fetch" ? caught.message : "We couldn't add you just now. Please try again.");
    } finally {
      setSending(false);
    }
  }

  return (
    <div className="mx-auto mt-10 max-w-[880px] rounded-[24px] bg-white p-6 text-left shadow-[0_24px_60px_rgba(84,52,0,0.18)] sm:p-9">
      <h3 className="text-[clamp(24px,3.2vw,32px)] font-black leading-[1.05] tracking-[-0.035em]">Not in Abuja? Be first to know when we arrive.</h3>
      <p className="mt-2.5 leading-6 text-[#626669]">Leave your WhatsApp number and city. We’ll message you when RoadAid launches there.</p>
      {joinedCity ? (
        <p role="status" className="mt-5 flex items-start gap-3 rounded-2xl bg-[#e8f6ec] p-4 font-bold text-[#126b34]"><CircleCheck size={22} className="shrink-0" aria-hidden="true" />You’re on the list. We’ll message you on WhatsApp when RoadAid arrives in {joinedCity === "Other" ? "your city" : joinedCity}.</p>
      ) : (
        <form onSubmit={(event) => void submit(event)} noValidate className="mt-6 grid gap-3.5 md:grid-cols-[1.25fr_1fr_auto] md:items-end">
          <div>
            <label htmlFor="waitlist-phone" className="mb-1.5 block text-[13px] font-extrabold">WhatsApp number</label>
            <div className="relative">
              <MessageCircle size={20} className="absolute left-3.5 top-1/2 -translate-y-1/2 text-[#1c9c4f]" aria-hidden="true" />
              <input id="waitlist-phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="0803 123 4567" value={phone} onChange={(event) => setPhone(event.target.value)} aria-invalid={Boolean(error) && !phone} aria-describedby="waitlist-error" className="min-h-[54px] w-full rounded-xl border-[1.5px] border-[#cfd3cc] bg-[#fafaf8] pl-11 pr-3.5 text-base focus:border-[#202225] focus:outline focus:outline-[3px] focus:outline-offset-1 focus:outline-[#e99b21]" />
            </div>
          </div>
          <div>
            <label htmlFor="waitlist-city" className="mb-1.5 block text-[13px] font-extrabold">City</label>
            <select id="waitlist-city" value={city} onChange={(event) => setCity(event.target.value)} className="min-h-[54px] w-full rounded-xl border-[1.5px] border-[#cfd3cc] bg-[#fafaf8] px-3.5 text-base focus:border-[#202225] focus:outline focus:outline-[3px] focus:outline-offset-1 focus:outline-[#e99b21]">
              <option value="" disabled>Choose your city</option>
              {WAITLIST_CITIES.map((name) => <option key={name} value={name}>{name}</option>)}
            </select>
          </div>
          {/* Hidden from people and screen readers; bots that fill every field are dropped by the API. */}
          <div className="absolute -left-[9999px] h-px w-px overflow-hidden" aria-hidden="true">
            <label htmlFor="waitlist-website">Website</label>
            <input id="waitlist-website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} />
          </div>
          <button type="submit" disabled={sending} className="min-h-[54px] whitespace-nowrap rounded-xl bg-[#202225] px-7 text-base font-black text-white disabled:opacity-60">{sending ? "Adding you…" : "Notify me"}</button>
          <p id="waitlist-error" role="alert" className="text-sm font-bold text-[#b42318] md:col-span-3 empty:hidden">{error}</p>
        </form>
      )}
      <p className="mt-3.5 text-[13px] leading-5 text-[#74787b]">We only use this number to tell you when RoadAid reaches your city. See our <Link href="/privacy" className="underline">privacy policy</Link>.</p>
    </div>
  );
}
