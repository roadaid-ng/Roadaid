import Image from "next/image";
import { Bell, ChevronRight, Crosshair, History, MapPin, Phone, Star } from "lucide-react";
import { DEFAULT_PRICING, ServiceType } from "@roadaid/shared";
import s from "./AppShowcase.module.css";
import { ServiceIcon } from "./ServiceIcon";

const naira = (kobo: number) => `₦${(kobo / 100).toLocaleString("en-NG")}`;
const fuel = DEFAULT_PRICING[ServiceType.FUEL];
const towing = DEFAULT_PRICING[ServiceType.TOWING];
const lockout = DEFAULT_PRICING[ServiceType.LOCKOUT];
// Same wording as the app's "What do you need?" list (customer/HomeScreen.tsx priceLine).
const SERVICES = [
  { name: "Fuel delivery", price: `${naira(fuel.perLitreKobo)}/L + ${naira(fuel.baseKobo)} delivery`, service: ServiceType.FUEL },
  { name: "Towing", price: `${naira(towing.baseKobo)} incl. ${towing.towingFreeKm} km, then ${naira(towing.perKmKobo)}/km`, service: ServiceType.TOWING },
  { name: "Vehicle lockout", price: `${naira(lockout.baseKobo)} fixed price`, service: ServiceType.LOCKOUT },
];

function StatusBar() {
  return (
    <>
      <div className={s.island} />
      <div className={s.status}>
        <span>9:41</span>
        <span className={s.bars}><i style={{ height: ".45em" }} /><i style={{ height: ".65em" }} /><i style={{ height: ".85em" }} /><i style={{ height: "1.05em" }} />&nbsp;<span className={s.battery} /></span>
      </div>
    </>
  );
}

function MapArt({ route }: { route?: boolean }) {
  return (
    <svg viewBox="0 0 390 420" preserveAspectRatio="xMidYMid slice">
      <rect width="390" height="420" fill="#e9ede4" />
      <path d="M-20 300 C60 260 120 330 210 280 S330 200 420 230 L420 420 L-20 420Z" fill="#d6ead0" />
      <circle cx="300" cy="120" r="42" fill="#d6ead0" />
      <g stroke="#fff" strokeWidth="9" fill="none" strokeLinecap="round">
        <path d="M-10 90 L400 150" /><path d="M60 -10 L130 430" /><path d="M230 -10 L190 430" /><path d="M-10 250 L400 330" /><path d="M300 -10 C280 120 340 240 400 260" />
      </g>
      <g stroke="#fff" strokeWidth="4" fill="none">
        <path d="M-10 190 L400 210" /><path d="M160 -10 L150 430" /><path d="M20 360 L380 60" /><path d="M330 300 L300 430" />
      </g>
      <path d="M-10 60 C120 140 140 230 120 430" stroke="#9cc3ea" strokeWidth="5" fill="none" />
      {route ? (
        <>
          <path d="M118 268 C150 230 185 210 214 180 S250 120 292 104" stroke="#191D23" strokeWidth="7" fill="none" strokeLinecap="round" />
          <circle cx="118" cy="268" r="11" fill="#F4AE3E" stroke="#191D23" strokeWidth="4" />
          <g transform="translate(278 88)"><rect width="28" height="28" rx="8" fill="#191D23" /><path d="M8 18h12M9 18v-5l2-4h6l2 4v5" stroke="#F4AE3E" strokeWidth="2.4" fill="none" strokeLinecap="round" /></g>
        </>
      ) : (
        <><circle cx="196" cy="208" r="34" fill="rgba(244,174,62,.22)" /><circle cx="196" cy="208" r="10" fill="#191D23" stroke="#fff" strokeWidth="4" /></>
      )}
    </svg>
  );
}

function HomeScreenPhone() {
  return (
    <div className={`${s.phone} ${s.dark}`}><div className={s.screen}>
      <div className={s.wall} /><StatusBar />
      <div className={s.appIcon}><span className={s.appTile}><Image src="/roadaid-mark.svg" alt="" width={60} height={60} /></span><span>RoadAid</span></div>
      <div className={s.homeSearch}>Search</div><div className={s.homebar} />
    </div></div>
  );
}

function ServicesPhone() {
  return (
    <div className={s.phone}><div className={s.screen}>
      <div className={s.map}><MapArt /></div><StatusBar />
      <div className={s.brand}><Image src="/roadaid-mark.svg" alt="" width={60} height={60} /><div><b>RoadAid</b><small>BUILT FOR CERTAINTY</small></div></div>
      <div className={s.round} style={{ top: "5.25em", right: "1.2em" }}><Bell className={s.ic} /></div>
      <div className={s.round} style={{ right: "1.2em", bottom: "29.4em" }}><Crosshair className={s.ic} /></div>
      <div className={s.sheet}>
        <div className={s.grab} />
        <div className={s.pickup}><MapPin className={s.ic} /><div className={s.grow}><small>Pickup</small><b>Plot 1338 Ahmadu Bello Way, Garki</b></div><u>Change</u></div>
        <div className={s.need}>What do you need?</div>
        {SERVICES.map(({ name, price, service }) => (
          <div key={name} className={s.row}><span className={s.tile}><ServiceIcon service={service} color="#fff" className={s.ic} /></span><div className={s.grow}><b>{name}</b><span>{price}</span></div><ChevronRight className={s.chev} /></div>
        ))}
        <div className={s.actions}><div><History className={s.ic} />Activity</div><div><Phone className={s.ic} />Help</div></div>
      </div>
      <div className={s.homebar} />
    </div></div>
  );
}

function TripPhone() {
  return (
    <div className={s.phone}><div className={s.screen}>
      <div className={`${s.map} ${s.mapTop}`}><MapArt route /></div><StatusBar />
      <div className={`${s.brand} ${s.brandWide}`}><Image src="/roadaid-mark.svg" alt="" width={60} height={60} /><div><b>RoadAid</b><small>LOCKOUT ASSISTANCE</small></div></div>
      <div className={s.round} style={{ top: "5.25em", right: "1.2em" }}><History className={s.ic} /></div>
      <div className={s.trip}>
        <div className={s.tripTop}><div className={s.grow}><h4>Your responder is on the way</h4><div className={s.addr}>Plot 1338 Ahmadu Bello Way, Garki, Abuja</div></div><div className={s.eta}><b>8</b><small>MIN</small></div></div>
        <div className={s.steps}>{["Accepted", "On the way", "Arrived", "In service"].map((step, index) => <div key={step} className={index < 2 ? s.on : undefined}><i /><span>{step}</span></div>)}</div>
        <div className={s.live}><i />Responder location is live</div>
        <div className={s.responder}><span className={s.avatar}><ServiceIcon service={ServiceType.LOCKOUT} className={s.ic} /></span><div className={s.grow}><b>Verified RoadAid technician</b><span><Star className={`${s.ic} ${s.star}`} /> 5.0 · 1 verified job</span></div><span className={s.call}><Phone className={s.ic} /></span></div>
        <div className={s.pin}><small>Pickup PIN · give this to the responder</small><b><span>4</span><span>3</span><span>0</span><span>8</span></b></div>
      </div>
      <div className={s.homebar} />
    </div></div>
  );
}

/** The RoadAid app on three phones (two on narrow screens), replacing the "How it works" photo (client, 11 Dec 2026). */
export function AppShowcase() {
  return (
    <figure className={s.wrap}>
      <div className={s.stage} role="img" aria-label="The RoadAid app on phones: the app icon on a home screen, the “What do you need?” list with fuel delivery, towing and vehicle lockout prices, and a responder on the way with an 8 minute arrival time and a pickup PIN.">
        <div className={`${s.slot} ${s.slotA}`} aria-hidden="true"><HomeScreenPhone /></div>
        <div className={`${s.slot} ${s.slotB}`} aria-hidden="true"><ServicesPhone /></div>
        <div className={`${s.slot} ${s.slotC}`} aria-hidden="true"><TripPhone /></div>
      </div>
    </figure>
  );
}
