import Image from "next/image";
import Link from "next/link";
import { ArrowRight, Check, ChevronDown, MapPin, MessageCircle, Phone, ShieldCheck } from "lucide-react";
import { COMPANY_LEGAL_NAME, COMPANY_RC_NUMBER, SUPPORT_PHONE_DISPLAY, SUPPORT_PHONE_E164, SUPPORT_WHATSAPP_URL } from "@roadaid/shared";
import { AppShowcase } from "./_home/AppShowcase";
import { PhoneMenu } from "./_home/PhoneMenu";
import { ServiceCards } from "./_home/ServiceCards";
import { SocialLinks } from "./_home/SocialLinks";
import { WaitlistForm } from "./_home/WaitlistForm";

const steps = [
  ["Tell us what happened", "Choose fuel delivery, towing or lockout help and confirm your location."],
  ["Get connected to a responder", "RoadAid sends your request to eligible responders one at a time until a responder accepts."],
  ["Follow help to you", "See who is coming, follow the arrival status and stay updated through completion."],
];

export default function PublicHomePage() {
  return (
    <main className="overflow-hidden bg-[#f5f6f4] text-[#202225]">
      <header className="relative bg-[#f5f6f4]">
        <nav className="mx-auto flex h-[72px] max-w-[1240px] items-center justify-between px-5 sm:px-8" aria-label="Primary navigation">
          <Link href="/" className="flex items-center gap-2.5 rounded-lg focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-[#e99b21]" aria-label="RoadAid home">
            <Image src="/roadaid-mark.svg" alt="" width={38} height={38} priority />
            <span className="text-xl font-black tracking-[-0.04em]">RoadAid</span>
          </Link>
          <div className="hidden items-center gap-8 text-sm font-bold md:flex">
            <a href="#services" className="hover:text-[#a76500]">Services</a>
            <a href="#how-it-works" className="hover:text-[#a76500]">How it works</a>
            <a href="#providers" className="hover:text-[#a76500]">For responders</a>
            <span className="h-5 w-px bg-black/15" aria-hidden="true" />
            <span className="inline-flex items-center gap-2 text-[#555b60]"><MapPin size={16} /> Abuja</span>
            <a href="#get-app" className="rounded-lg bg-[#202225] px-5 py-3 text-white transition-transform hover:-translate-y-0.5">Get RoadAid</a>
          </div>
          <PhoneMenu />
        </nav>
      </header>

      <section className="bg-[#f5f6f4] px-5 pb-7 pt-14 text-center sm:px-8 sm:pt-16 lg:pt-14" aria-labelledby="hero-title">
        <p className="mb-6 text-xs font-black uppercase tracking-[0.22em] text-[#a76500]">BUILT FOR CERTAINTY</p>
        <h1 id="hero-title" className="mx-auto max-w-[1240px] text-[clamp(3.4rem,6.6vw,6rem)] font-black leading-[0.9] tracking-[-0.055em] text-balance">Roadside help, without the uncertainty.</h1>
        <p className="mx-auto mt-8 max-w-2xl text-lg leading-8 text-[#5e6266] sm:text-xl">Verified fuel delivery, towing and vehicle lockout assistance across Abuja. Request help, know who is coming and follow every step.</p>
        <div className="mt-9 flex flex-col items-center justify-center gap-3 sm:flex-row">
          <a href="#get-app" className="inline-flex min-h-14 w-full items-center justify-center gap-2 rounded-xl bg-[#e99b21] px-8 text-base font-black text-[#202225] transition-transform hover:-translate-y-0.5 sm:w-auto">Get RoadAid <ArrowRight size={19} aria-hidden="true" /></a>
          <a href="#providers" className="inline-flex min-h-14 w-full items-center justify-center rounded-xl bg-[#e7e9e6] px-8 text-base font-black transition-colors hover:bg-[#dfe1de] sm:w-auto">Earn with RoadAid</a>
        </div>
        <a href="#services" className="mt-9 inline-flex items-center gap-2 text-sm font-bold text-[#74787b] hover:text-[#202225]">Explore roadside support <ChevronDown size={17} aria-hidden="true" /></a>
      </section>

      <section className="mx-auto max-w-[1440px] px-3 pb-20 sm:px-6 lg:pb-28" aria-label="Emergency fuel assistance on an Abuja road">
        <div className="relative min-h-[390px] overflow-hidden rounded-[24px] sm:min-h-[560px] lg:min-h-[700px] lg:rounded-[32px]">
          <Image src="/roadaid-emergency-fuel.jpg" alt="A roadside assistance responder delivering emergency fuel to a stranded motorist on an Abuja road at dusk" fill priority sizes="(max-width: 1440px) 100vw, 1440px" className="object-cover object-[58%_50%] sm:object-[54%_50%] lg:object-center" />
          <div className="absolute inset-x-4 bottom-4 flex max-w-sm items-center gap-4 rounded-2xl bg-white/95 p-4 shadow-[0_18px_60px_rgba(0,0,0,0.18)] backdrop-blur sm:bottom-7 sm:left-7 sm:p-5">
            <span className="grid h-12 w-12 shrink-0 place-items-center rounded-full bg-[#e99b21]"><ShieldCheck size={24} /></span>
            <div><p className="text-xs font-black uppercase tracking-[0.14em] text-[#777b7e]">Verified assistance</p><p className="mt-1 font-black">Know who is coming to help.</p></div>
          </div>
        </div>
      </section>

      <section id="services" className="mx-auto max-w-[1240px] px-5 py-20 sm:px-8 lg:py-28">
        <div className="text-center">
          <p className="text-sm font-black text-[#a76500]">Our services</p>
          <h2 className="mx-auto mt-4 max-w-3xl text-4xl font-black leading-[0.98] tracking-[-0.045em] sm:text-6xl">Three ways to get moving again.</h2>
          <p className="mx-auto mt-6 max-w-2xl text-lg leading-8 text-[#626669]">One app for the roadside problems that should never leave you guessing what happens next.</p>
        </div>
        <ServiceCards />
      </section>

      <section id="how-it-works" className="bg-white">
        <div className="mx-auto max-w-[1240px] px-5 py-24 sm:px-8 lg:py-32">
          <div className="grid gap-6 lg:grid-cols-2 lg:items-end lg:gap-16">
            <div>
              <p className="text-sm font-black text-[#a76500]">How it works</p>
              <h2 className="mt-4 max-w-xl text-5xl font-black leading-[0.95] tracking-[-0.04em] sm:text-6xl">From stranded to supported.</h2>
            </div>
            <p className="max-w-md text-lg leading-8 text-[#626669]">RoadAid keeps the journey visible while sequential dispatch protects every responder and every request.</p>
          </div>
          {/* Picture and steps share one row and one height: the steps spread to the picture's top and bottom. */}
          <div className="mt-12 grid gap-10 lg:mt-16 lg:grid-cols-2 lg:items-stretch lg:gap-16">
            <AppShowcase />
            <ol className="flex flex-col divide-y divide-[#dfe1de] border-y border-[#dfe1de]">
              {steps.map(([title, copy], index) => (
                <li key={title} className="grid flex-1 content-center gap-4 py-8 sm:grid-cols-[56px_1fr]">
                  <span className="text-sm font-black tabular-nums text-[#a76500]">0{index + 1}</span>
                  <div><h3 className="text-2xl font-black tracking-[-0.035em]">{title}</h3><p className="mt-3 max-w-xl leading-7 text-[#686c6f]">{copy}</p></div>
                </li>
              ))}
            </ol>
          </div>
        </div>
      </section>

      <section id="providers" className="mx-auto max-w-[1440px] px-3 py-20 sm:px-6 lg:py-28">
        <div className="grid overflow-hidden rounded-[28px] bg-[#202225] text-white lg:grid-cols-[1.08fr_0.92fr]">
          <div className="p-8 sm:p-12 lg:p-16"><p className="text-sm font-black text-[#f4ae3e]">Earn with RoadAid</p><h2 className="mt-5 max-w-2xl text-5xl font-black leading-[0.94] tracking-[-0.05em] sm:text-6xl">Put your roadside expertise to work.</h2><p className="mt-7 max-w-xl text-lg leading-8 text-white/65">Fuel dispatch riders, tow operators and lockout technicians can register, submit their documents and go online after approval.</p><a href="#get-app" className="mt-9 inline-flex min-h-14 items-center gap-2 rounded-xl bg-[#e99b21] px-7 font-black text-[#202225] transition-transform hover:-translate-y-0.5">Register as a responder <ArrowRight size={18} /></a></div>
          <div className="bg-[#2c2f32] p-8 sm:p-12 lg:p-16">
            {["Choose one service specialty", "Complete identity and vehicle verification", "Receive one active job at a time", "Track earnings and the commission you owe"].map((item) => <p key={item} className="flex items-center gap-4 border-b border-white/15 py-6 font-bold"><span className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-[#f4ae3e] text-[#202225]"><Check size={17} /></span>{item}</p>)}
          </div>
        </div>
      </section>

      <section id="get-app" className="bg-[#e99b21]">
        <div className="mx-auto max-w-[1240px] px-5 py-24 text-center sm:px-8 lg:py-32"><Image src="/roadaid-mark.svg" alt="" width={64} height={64} className="mx-auto" /><h2 className="mx-auto mt-7 max-w-3xl text-5xl font-black leading-[0.94] tracking-[-0.05em] sm:text-7xl">Keep certainty within reach.</h2><p className="mx-auto mt-7 max-w-2xl text-lg leading-8">Get the RoadAid app on Google Play and the App Store. The same app supports customers and verified responders.</p><p className="mt-9 flex flex-wrap items-center justify-center gap-x-3.5 gap-y-2 font-black"><span className="inline-flex items-center gap-2"><MapPin size={18} aria-hidden="true" /> Serving Abuja</span><span className="inline-flex items-center gap-2 rounded-full bg-[#202225]/10 px-3 py-1.5 font-extrabold"><span className="h-2 w-2 rounded-full bg-[#202225]" aria-hidden="true" />More cities coming soon.</span></p><WaitlistForm /></div>
      </section>

      <footer className="bg-[#202225] text-white">
        <div className="mx-auto flex max-w-[1240px] flex-col gap-8 px-5 py-10 sm:px-8 md:flex-row md:items-center md:justify-between"><div className="flex items-center gap-3"><Image src="/roadaid-mark.svg" alt="" width={38} height={38} /><div><p className="font-black">RoadAid</p><p className="text-xs font-bold tracking-[0.14em] text-white/50">BUILT FOR CERTAINTY</p></div></div><div className="flex flex-wrap gap-x-7 gap-y-3 text-sm font-bold text-white/65"><a href="#services" className="hover:text-white">Services</a><a href="#providers" className="hover:text-white">Responders</a><span>Abuja, Nigeria</span></div></div>
        <div id="support" className="mx-auto max-w-[1240px] border-t border-white/10 px-5 py-8 sm:px-8"><h2 className="font-black">Support</h2><p className="mt-2 text-sm text-white/65">Questions about a request, a payment or your account? Reach RoadAid support.</p><div className="mt-4 flex flex-wrap gap-x-7 gap-y-3 text-sm font-bold"><a href={SUPPORT_WHATSAPP_URL} className="inline-flex items-center gap-2 hover:text-[#F4AE3E]"><MessageCircle size={16} aria-hidden="true" /> WhatsApp {SUPPORT_PHONE_DISPLAY}</a><a href={`tel:${SUPPORT_PHONE_E164}`} className="inline-flex items-center gap-2 hover:text-[#F4AE3E]"><Phone size={16} aria-hidden="true" /> Call {SUPPORT_PHONE_DISPLAY}</a><Link href="/privacy" className="hover:text-[#F4AE3E]">Privacy policy</Link><Link href="/delete-account" className="hover:text-[#F4AE3E]">Delete your account</Link></div><SocialLinks /><p className="mt-8 text-xs text-white/65">© 2026 {COMPANY_LEGAL_NAME}. Registered in Nigeria, RC {COMPANY_RC_NUMBER}.</p></div>
      </footer>
    </main>
  );
}
