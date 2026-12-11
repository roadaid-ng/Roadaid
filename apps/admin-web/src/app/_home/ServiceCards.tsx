"use client";

import { useRef, useState } from "react";
import { ArrowRight, Clock, Fuel, KeyRound, Truck, X } from "lucide-react";
import { SERVICE_GUIDES, ServiceType } from "@roadaid/shared";

const CARDS = [
  { service: ServiceType.FUEL, detail: "Emergency fuel delivered to your location so you can keep moving.", Icon: Fuel, tone: "bg-[#fff0d0]" },
  { service: ServiceType.TOWING, detail: "A verified tow operator matched to your vehicle and destination.", Icon: Truck, tone: "bg-[#dff5e9]" },
  { service: ServiceType.LOCKOUT, detail: "Locked your keys inside your vehicle? We’re here to help you get back in.", Icon: KeyRound, tone: "bg-[#eee8fa]" },
];

/** The three service cards, each with "Learn more" opening that service's guide (client copy in packages/shared). */
export function ServiceCards() {
  const dialog = useRef<HTMLDialogElement>(null);
  const [open, setOpen] = useState<ServiceType>(ServiceType.FUEL);
  const card = CARDS.find((item) => item.service === open) ?? CARDS[0];
  const guide = SERVICE_GUIDES[open];
  const close = () => dialog.current?.close();

  return (
    <>
      <div className="mt-14 grid gap-5 md:grid-cols-3">
        {CARDS.map(({ service, detail, Icon, tone }) => (
          <article key={service} className="flex min-h-[300px] flex-col rounded-[24px] bg-white p-7 shadow-[0_1px_0_rgba(0,0,0,0.05)] sm:p-8">
            <span className={`grid h-14 w-14 place-items-center rounded-2xl ${tone}`}><Icon size={26} aria-hidden="true" /></span>
            <div className="mt-auto pt-14"><h3 className="text-2xl font-black tracking-[-0.035em]">{SERVICE_GUIDES[service].name}</h3><p className="mt-3 leading-7 text-[#686c6f]">{detail}</p></div>
            <button type="button" aria-haspopup="dialog" onClick={() => { setOpen(service); dialog.current?.showModal(); }} className="mt-5 inline-flex min-h-11 items-center gap-2 self-start rounded-xl border-[1.5px] border-[#202225] px-[18px] text-[15px] font-extrabold transition-colors hover:bg-[#202225] hover:text-white focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e99b21]">
              Learn more<span className="sr-only"> about {SERVICE_GUIDES[service].name.toLowerCase()}</span> <ArrowRight size={18} aria-hidden="true" />
            </button>
          </article>
        ))}
      </div>

      <dialog ref={dialog} aria-labelledby="service-guide-title" onClick={(event) => { if (event.target === dialog.current) close(); }} className="m-0 h-full max-h-none w-full max-w-none bg-transparent p-0 backdrop:bg-[rgba(15,17,20,0.55)]">
        <div className="fixed inset-x-0 bottom-0 max-h-[88vh] overflow-y-auto rounded-t-[24px] bg-white px-[22px] pb-6 pt-3 text-[#202225] shadow-[0_-20px_60px_rgba(0,0,0,0.25)] sm:bottom-auto sm:left-1/2 sm:right-auto sm:top-1/2 sm:max-h-[min(86vh,820px)] sm:w-[min(640px,calc(100%-48px))] sm:-translate-x-1/2 sm:-translate-y-1/2 sm:rounded-[28px] sm:p-9">
          <div className="mx-auto mb-4 h-[5px] w-11 rounded-full bg-[#d5d8d2] sm:hidden" aria-hidden="true" />
          <div className="flex items-center gap-3.5">
            <span className="grid h-[52px] w-[52px] shrink-0 place-items-center rounded-[14px] bg-[#202225] text-[#f4ae3e]"><card.Icon size={26} aria-hidden="true" /></span>
            <h3 id="service-guide-title" className="flex-1 text-[28px] font-black tracking-[-0.035em]">{guide.name}</h3>
            <button type="button" onClick={close} aria-label="Close" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-[#eff0ed] hover:bg-[#e3e5e1]"><X size={20} aria-hidden="true" /></button>
          </div>
          <p className="mt-[18px] inline-flex items-center gap-2 rounded-full bg-[#fff0d0] px-3.5 py-2 text-sm font-extrabold text-[#5a3a00]"><Clock size={16} aria-hidden="true" /> Average arrival: {guide.averageArrival}</p>
          <h4 className="mb-2.5 mt-6 text-xs font-black uppercase tracking-[0.12em] text-[#5f6468]">How it works</h4>
          <ol className="grid gap-3">
            {guide.steps.map((step, index) => (
              <li key={step} className="flex gap-3 leading-6"><span className="grid h-[26px] w-[26px] shrink-0 place-items-center rounded-full bg-[#202225] text-[13px] font-black text-[#f4ae3e]" aria-hidden="true">{index + 1}</span>{step}</li>
            ))}
          </ol>
          <dl className="mt-6 grid border-t border-[#e3e5e1] sm:grid-cols-2 sm:gap-x-7">
            <div className="sm:col-span-2"><dt className="mb-1.5 mt-5 text-xs font-black uppercase tracking-[0.12em] text-[#5f6468]">Cost</dt><dd className="leading-6">{guide.cost}</dd></div>
            <div><dt className="mb-1.5 mt-5 text-xs font-black uppercase tracking-[0.12em] text-[#5f6468]">Have ready</dt><dd className="leading-6">{guide.haveReady}</dd></div>
            <div><dt className="mb-1.5 mt-5 text-xs font-black uppercase tracking-[0.12em] text-[#5f6468]">Good to know</dt><dd className="leading-6">{guide.goodToKnow}</dd></div>
          </dl>
          <div className="mt-7 flex flex-col gap-2.5 sm:flex-row">
            <a href="#get-app" onClick={close} className="inline-flex min-h-[52px] items-center justify-center gap-2 rounded-xl bg-[#e99b21] px-6 font-black">Get the RoadAid app <ArrowRight size={18} aria-hidden="true" /></a>
            <button type="button" onClick={close} className="inline-flex min-h-[52px] items-center justify-center rounded-xl bg-[#eff0ed] px-6 font-extrabold hover:bg-[#e3e5e1]">Close</button>
          </div>
        </div>
      </dialog>
    </>
  );
}
