"use client";

import { useEffect, useRef } from "react";
import Image from "next/image";
import { ChevronLeft, LogOut, Menu, X } from "lucide-react";

export type PhoneMenuItem = { id: string; label: string; badge?: number; startsGroup?: boolean };

const barButton = "min-h-12 px-3 rounded-xl flex items-center gap-2 font-bold bg-white/10 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4AE3E]";

function Count({ value }: { value: number }) {
  return <span className="min-w-6 h-6 px-1.5 rounded-full grid place-items-center text-[13px] font-extrabold tabular-nums bg-[#F4AE3E] text-[#191D23]">{value}</span>;
}

function Live({ connected }: { connected: boolean }) {
  return (
    <span className="flex items-center gap-1.5 text-[13px] leading-[18px] text-slate-300">
      <span className={`w-2 h-2 rounded-full ${connected ? "bg-emerald-400" : "bg-amber-400"}`} aria-hidden />
      {connected ? "Live" : "Reconnecting…"}
    </span>
  );
}

/**
 * Header below 1024 px: the current section and one Menu button carrying the number of items that need attention.
 * When a request or provider is open it shows that record's name and a back arrow instead.
 */
export function PhoneHeader({ title, items, activeId, role, connected, detail, onSelect, onSignOut }: {
  title: string;
  items: PhoneMenuItem[];
  activeId: string;
  role: string;
  connected: boolean;
  detail?: { title: string; subtitle: string; onBack: () => void };
  onSelect: (id: string) => void;
  onSignOut: () => void;
}) {
  const menu = useRef<HTMLDialogElement>(null);
  const attention = items.reduce((sum, item) => sum + (item.badge ?? 0), 0);

  // Turning a tablet sideways can switch to the computer layout; do not leave an invisible menu blocking the page.
  useEffect(() => {
    const wide = window.matchMedia("(min-width: 1024px)");
    const close = () => { if (wide.matches) menu.current?.close(); };
    wide.addEventListener("change", close);
    return () => wide.removeEventListener("change", close);
  }, []);

  return (
    <header className="lg:hidden sticky top-0 z-30 bg-[#191D23] text-white">
      {detail ? (
        <div className="flex items-center gap-1 py-2.5 pl-1 pr-4">
          <button type="button" onClick={detail.onBack} aria-label="Back to the list" className="w-12 h-12 grid place-items-center rounded-xl shrink-0 focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4AE3E]"><ChevronLeft size={24} aria-hidden /></button>
          <div className="min-w-0">
            <p className="text-lg leading-[22px] font-extrabold truncate">{detail.title}</p>
            <p className="text-[13px] leading-[18px] text-slate-300 truncate">{detail.subtitle}</p>
          </div>
        </div>
      ) : (
        <div className="flex items-center gap-3 py-2.5 pl-4 pr-2">
          <Image src="/roadaid-mark.svg" alt="" width={36} height={36} className="w-9 h-9 shrink-0" />
          <div className="flex-1 min-w-0">
            <h1 className="text-lg leading-[22px] font-extrabold truncate">{title}</h1>
            <Live connected={connected} />
          </div>
          <button type="button" onClick={() => menu.current?.showModal()} aria-haspopup="dialog" aria-label={attention ? `Open menu, ${attention} ${attention === 1 ? "item needs" : "items need"} attention` : "Open menu"} className={barButton}>
            {attention ? <Count value={attention} /> : null}Menu<Menu size={22} aria-hidden />
          </button>
        </div>
      )}

      <dialog ref={menu} aria-label="Menu" className="lg:hidden m-0 p-0 w-full h-full max-w-none max-h-none bg-[#191D23] text-white">
        <div className="min-h-full flex flex-col">
          <div className="flex items-center gap-3 py-2.5 pl-4 pr-2">
            <Image src="/roadaid-mark.svg" alt="" width={36} height={36} className="w-9 h-9 shrink-0" />
            <div className="flex-1 min-w-0">
              <p className="text-lg leading-[22px] font-extrabold">Menu</p>
              <Live connected={connected} />
            </div>
            <button type="button" onClick={() => menu.current?.close()} className={barButton}>Close<X size={22} aria-hidden /></button>
          </div>
          <nav aria-label="Sections" className="flex-1 p-2">
            {items.map((item) => (
              <div key={item.id} className={item.startsGroup ? "mt-2 pt-2 border-t border-white/15" : undefined}>
                <button type="button" onClick={() => { menu.current?.close(); onSelect(item.id); }} aria-current={item.id === activeId ? "page" : undefined} className={`w-full min-h-12 px-3 rounded-xl flex items-center justify-between gap-3 text-left text-[17px] focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4AE3E] ${item.id === activeId ? "bg-white/15 font-extrabold" : "font-semibold"}`}>
                  {item.label}
                  {item.badge ? <Count value={item.badge} /> : null}
                </button>
              </div>
            ))}
          </nav>
          <div className="border-t border-white/15 pl-5 pr-2 pt-3 pb-5 flex items-center justify-between gap-3">
            <p className="font-bold">{role}</p>
            <button type="button" onClick={() => { menu.current?.close(); onSignOut(); }} className="min-h-12 px-3 rounded-xl flex items-center gap-2 font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#F4AE3E]"><LogOut size={20} aria-hidden />Sign out</button>
          </div>
        </div>
      </dialog>
    </header>
  );
}

/** Switches between parts of a long section below 1024 px; computers show every part at once. */
export function PhoneTabs<T extends string>({ label, tabs, value, onChange }: { label: string; tabs: ReadonlyArray<{ id: T; label: string }>; value: T; onChange: (id: T) => void }) {
  return (
    <div role="group" aria-label={label} className="lg:hidden mb-3 p-1 grid gap-1 rounded-[14px] bg-[#E2E5DF]" style={{ gridTemplateColumns: `repeat(${tabs.length}, minmax(0, 1fr))` }}>
      {tabs.map((tab) => (
        <button key={tab.id} type="button" aria-pressed={value === tab.id} onClick={() => onChange(tab.id)} className={`min-h-11 rounded-[10px] font-bold focus:outline-none focus-visible:ring-2 focus-visible:ring-[#191D23] ${tabs.length > 3 ? "text-[13px]" : "text-sm"} ${value === tab.id ? "bg-white shadow-sm" : "text-slate-700"}`}>{tab.label}</button>
      ))}
    </div>
  );
}
