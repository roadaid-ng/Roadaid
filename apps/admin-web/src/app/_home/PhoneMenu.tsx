"use client";

import { useEffect, useRef, useState } from "react";
import { Menu, X } from "lucide-react";

const LINKS = [
  ["#services", "Services"],
  ["#how-it-works", "How it works"],
  ["#providers", "For responders"],
  ["#support", "Support"],
];

const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#e99b21]";

/** The page links on small screens, where the header has no room to show them. */
export function PhoneMenu() {
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    if (!open) return;
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false); };
    const onKey = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  return (
    <div ref={root} className="md:hidden">
      <button ref={button} type="button" aria-expanded={open} aria-controls="phone-menu" onClick={() => setOpen(!open)} className={`flex min-h-11 items-center gap-2 rounded-xl bg-[#e7e9e6] px-4 text-[15px] font-extrabold ${focusRing}`}>
        {open ? "Close" : "Menu"}{open ? <X size={20} aria-hidden="true" /> : <Menu size={20} aria-hidden="true" />}
      </button>
      <div id="phone-menu" hidden={!open} className="absolute inset-x-3 top-[68px] z-30 rounded-[20px] bg-white p-3 shadow-[0_18px_60px_rgba(0,0,0,0.18)]">
        {LINKS.map(([href, name]) => (
          <a key={href} href={href} onClick={() => setOpen(false)} className={`flex min-h-12 items-center rounded-xl px-4 text-[17px] font-bold hover:bg-[#f5f6f4] ${focusRing}`}>{name}</a>
        ))}
        <a href="#get-app" onClick={() => setOpen(false)} className={`mt-2 flex min-h-12 items-center justify-center rounded-xl bg-[#202225] px-4 text-[17px] font-extrabold text-white ${focusRing}`}>Get RoadAid</a>
      </div>
    </div>
  );
}
