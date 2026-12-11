"use client";

import { useRef, useState } from "react";
import { ArrowRight, Clock, X } from "lucide-react";
import { SERVICE_GUIDES, ServiceType } from "@roadaid/shared";
import { ServiceIcon } from "./ServiceIcon";

const CARDS = [
  { service: ServiceType.FUEL, detail: "Emergency fuel delivered to your location so you can keep moving." },
  { service: ServiceType.TOWING, detail: "A verified tow operator matched to your vehicle and destination." },
  { service: ServiceType.LOCKOUT, detail: "Locked your keys inside your vehicle? We’re here to help you get back in." },
];

const label = "text-xs font-black uppercase tracking-[0.12em] text-[#5f6468]";

/** The three service cards, each with "Learn more" opening that service's guide (client copy in packages/shared). */
export function ServiceCards() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<ServiceType>(ServiceType.FUEL);
  const guide = SERVICE_GUIDES[open];
  const close = () => dialog.current?.close();

  return (
    <>
      <div className="mt-14 grid gap-5 md:grid-cols-3">
        {CARDS.map(({ service, detail }) => (
          <article key={service} className="flex min-h-[300px] flex-col rounded-[24px] bg-white p-7 shadow-[0_1px_0_rgba(0,0,0,0.05)] sm:p-8">
            <span className="grid h-16 w-16 place-items-center rounded-2xl bg-[#191D23]"><ServiceIcon service={service} size={36} color="#fff" /></span>
            <div className="mt-auto pt-14"><h3 className="text-2xl font-black tracking-[-0.035em]">{SERVICE_GUIDES[service].name}</h3><p className="mt-3 leading-7 text-[#686c6f]">{detail}</p></div>
            <button type="button" aria-haspopup="dialog" onClick={() => { setOpen(service); dialog.current?.showModal(); }} className="mt-5 inline-flex min-h-11 items-center gap-2 self-start rounded-xl border-[1.5px] border-[#202225] px-[18px] text-[15px] font-extrabold transition-colors hover:bg-[#202225] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e99b21]">
              Learn more<span className="sr-only"> about {SERVICE_GUIDES[service].name.toLowerCase()}</span> <ArrowRight size={18} aria-hidden="true" />
            </button>
          </article>
        ))}
      </div>

      {/* Header and buttons stay put; only the middle scrolls, inside the rounded panel. Bottom sheet on phones. */}
      <dialog ref={dialog} aria-labelledby="service-guide-title" onClick={(event) => { if (event.target === dialog.current) close(); }} className="m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-[rgba(15,17,20,0.55)]">
        <div className="fixed inset-x-0 bottom-0 flex max-h-[92dvh] flex-col overflow-hidden rounded-t-[24px] bg-white text-[#202225] shadow-[0_-20px_60px_rgba(0,0,0,0.25)] md:bottom-auto md:left-1/2 md:right-auto md:top-1/2 md:max-h-[min(88dvh,720px)] md:w-[min(880px,calc(100%-48px))] md:-translate-x-1/2 md:-translate-y-1/2 md:rounded-[28px]">
          <header className="flex shrink-0 items-start gap-4 border-b border-[#e3e5e1] px-5 pb-5 pt-5 md:px-8 md:pt-7">
            <span className="grid h-14 w-14 shrink-0 place-items-center rounded-2xl bg-[#191D23]"><ServiceIcon service={open} size={32} color="#fff" /></span>
            <div className="min-w-0 flex-1">
              <h3 id="service-guide-title" className="text-[26px] font-black leading-tight tracking-[-0.035em] md:text-[30px]">{guide.name}</h3>
              <p className="mt-1.5 inline-flex items-center gap-1.5 text-sm font-extrabold text-[#8a5a00]"><Clock size={15} aria-hidden="true" /> Average arrival: {guide.averageArrival}</p>
            </div>
            <button type="button" onClick={close} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#eff0ed] hover:bg-[#e3e5e1] focus-visible:outline focus-visible:outline-2 focus-visible:outline-[#e99b21]"><X size={20} aria-hidden="true" /></button>
          </header>

          <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain px-5 py-6 md:px-8 md:py-7">
            <div className="grid gap-7 md:grid-cols-[1.05fr_1fr] md:gap-9">
              <section aria-labelledby="service-guide-steps">
                <h4 id="service-guide-steps" className={label}>How it works</h4>
                <ol className="mt-4 grid gap-4">
                  {guide.steps.map((step, index) => (
                    <li key={step} className="flex gap-3.5 leading-6">
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full bg-[#191D23] text-[13px] font-black text-[#f4ae3e]" aria-hidden="true">{index + 1}</span>
                      <span className="pt-0.5">{step}</span>
                    </li>
                  ))}
                </ol>
              </section>
              <dl className="divide-y divide-[#e3e5e1] rounded-2xl bg-[#f5f6f4] px-5">
                {([["Cost", guide.cost], ["Have ready", guide.haveReady], ["Good to know", guide.goodToKnow]] as const).map(([term, value]) => (
                  <div key={term} className="py-4"><dt className={label}>{term}</dt><dd className="mt-1.5 leading-6">{value}</dd></div>
                ))}
              </dl>
            </div>
          </div>

          <footer className="flex shrink-0 flex-col-reverse gap-2.5 border-t border-[#e3e5e1] px-5 py-4 md:flex-row md:justify-end md:px-8">
            <button type="button" onClick={close} className="hidden min-h-12 items-center justify-center rounded-xl bg-[#eff0ed] px-6 font-extrabold hover:bg-[#e3e5e1] md:inline-flex">Close</button>
            <a href="#get-app" onClick={close} className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#e99b21] px-6 font-black hover:bg-[#f0a733]">Get the RoadAid app <ArrowRight size={18} aria-hidden="true" /></a>
          </footer>
        </div>
      </dialog>
    </>
  );
}
