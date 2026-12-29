import { ServiceType } from './enums';

export const APP_NAME = 'RoadAid';
export const APP_TAGLINE = 'BUILT FOR CERTAINTY';
/** Registered company behind RoadAid, exactly as on its CAC certificate (24 Aug 2026). */
export const COMPANY_LEGAL_NAME = 'ROADAID LTD';
export const COMPANY_RC_NUMBER = '9797976';
export const APP_TIMEZONE = 'Africa/Lagos';
/** Public pages the app links to and the store listings point at (served by apps/admin-web). */
export const PRIVACY_POLICY_URL = 'https://roadaid.ng/privacy';
export const ACCOUNT_DELETION_URL = 'https://roadaid.ng/delete-account';
/** RoadAid support line (client, 11 Dec 2026): WhatsApp chat and phone calls. 0813 888 8371. */
export const SUPPORT_PHONE_E164 = '+2348138888371';
export const SUPPORT_PHONE_DISPLAY = '0813 888 8371';
export const SUPPORT_WHATSAPP_URL = 'https://wa.me/2348138888371';

// Default Pricing in Kobo (NGN minor units: 100 kobo = ₦1)
export const DEFAULT_PRICING = {
  [ServiceType.FUEL]: {
    baseKobo: 280000, // ₦2,800 delivery
    perLitreKobo: 131000, // pump price ₦1,310/litre (7 Dec 2026)
    perKmKobo: 0,
    minKobo: 280000, // ₦2,800
    towingFreeKm: 0,
  },
  [ServiceType.TOWING]: {
    baseKobo: 2200000, // ₦22,000 including first 5 km
    perLitreKobo: 0,
    perKmKobo: 70000, // ₦700/km thereafter
    minKobo: 2200000,
    towingFreeKm: 5,
  },
  [ServiceType.LOCKOUT]: {
    baseKobo: 1200000, // ₦12,000
    perLitreKobo: 0,
    perKmKobo: 0,
    minKobo: 1200000,
    towingFreeKm: 0,
  },
} as const;

// Default Dispatch Settings
export const DEFAULT_DISPATCH_SETTINGS = {
  [ServiceType.FUEL]: {
    offerTimeoutSeconds: 30,
    searchRadiusKm: 15,
    maxOffers: 5,
    candidateShortlistSize: 5,
    staleLocationSeconds: 90,
    maxSearchDurationSeconds: 600,
  },
  [ServiceType.TOWING]: {
    offerTimeoutSeconds: 45,
    searchRadiusKm: 15,
    maxOffers: 5,
    candidateShortlistSize: 5,
    staleLocationSeconds: 90,
    maxSearchDurationSeconds: 600,
  },
  [ServiceType.LOCKOUT]: {
    offerTimeoutSeconds: 30,
    searchRadiusKm: 15,
    maxOffers: 5,
    candidateShortlistSize: 5,
    staleLocationSeconds: 90,
    maxSearchDurationSeconds: 600,
  },
} as const;

// Most fuel one delivery can carry (client limit, 7 Dec 2026).
export const MAX_FUEL_LITRES = 15;
// Smallest fuel order (client, 11 Dec 2026).
export const MIN_FUEL_LITRES = 5;

// Default Commission (Basis Points: 1500 bps = 15%)
export const DEFAULT_COMMISSION_BPS = 1500;

// Abuja Coordinates (Reference Center)
export const ABUJA_CENTER = {
  latitude: 9.0765,
  longitude: 7.3986,
} as const;

// Fixed pilot boundary for the Abuja metropolitan service area. This remains a
// single-region product constant rather than configurable multi-city state.
export const ABUJA_SERVICE_AREA = {
  south: 8.88,
  west: 7.2,
  north: 9.25,
  east: 7.62,
} as const;

export const ABUJA_SERVICE_AREA_ERROR =
  'RoadAid currently serves locations within Abuja only. Choose a location within the Abuja service area.';

export function isWithinAbujaServiceArea(point: { lat: number; lng: number }) {
  return (
    Number.isFinite(point.lat) &&
    Number.isFinite(point.lng) &&
    point.lat >= ABUJA_SERVICE_AREA.south &&
    point.lat <= ABUJA_SERVICE_AREA.north &&
    point.lng >= ABUJA_SERVICE_AREA.west &&
    point.lng <= ABUJA_SERVICE_AREA.east
  );
}

/** "Learn more" copy for each service, shown on the website and in the app (client text, 11 Dec 2026). */
export type ServiceGuide = {
  name: string;
  averageArrival: string;
  steps: readonly string[];
  cost: string;
  haveReady: string;
  goodToKnow: string;
};

export const SERVICE_GUIDES: Record<ServiceType, ServiceGuide> = {
  [ServiceType.FUEL]: {
    name: 'Fuel delivery',
    averageArrival: '10-25 min',
    steps: [
      'Request and share your location',
      'Choose petrol or diesel and the amount',
      'Get matched with a verified operator and track them live',
      'Fuel is delivered to your vehicle, then you pay',
    ],
    cost: 'Delivery fee from ₦2,800 plus the fuel at pump price.',
    haveReady: 'Your location, vehicle type, and fuel type.',
    goodToKnow: 'Minimum order is 5 litres. Fuel is dispensed in front of you.',
  },
  [ServiceType.TOWING]: {
    name: 'Towing',
    averageArrival: '10-25 min',
    steps: [
      'Request and enter your pickup spot and destination',
      'Get matched with a verified tow operator suited to your vehicle',
      'See your price upfront and track the operator live',
      'Your vehicle is secured and delivered to your destination',
    ],
    cost: 'Starts from ₦22,000 based on distance. You see the full price before you confirm.',
    haveReady: 'Your location, destination, vehicle make and model, and a short description of the issue.',
    goodToKnow: 'Tell us if your car is in a basement, is stuck, or has a locked steering wheel so we send the right truck.',
  },
  [ServiceType.LOCKOUT]: {
    name: 'Vehicle lockout',
    averageArrival: '10-25 min',
    steps: [
      'Request and share your location',
      'Get matched with a verified technician and track them live',
      'The technician opens your vehicle without damaging it',
      "Confirm you're back in, then pay",
    ],
    cost: 'Flat fee from ₦12,000',
    haveReady: 'Your location, vehicle make and model, and proof of ownership (the technician may ask for it).',
    goodToKnow: 'Works for most vehicle types. Tell us if your keys are in the ignition or trunk.',
  },
};

/**
 * Cities offered on the website waitlist ("Not in Abuja?"), client, 11 Dec 2026. A fixed list: the waitlist
 * only records interest; RoadAid itself still serves Abuja only.
 */
export const WAITLIST_CITIES = [
  'Lagos',
  'Port Harcourt',
  'Kano',
  'Ibadan',
  'Enugu',
  'Benin City',
  'Kaduna',
  'Jos',
  'Ilorin',
  'Abeokuta',
  'Owerri',
  'Warri',
  'Calabar',
  'Uyo',
  'Onitsha',
  'Aba',
  'Asaba',
  'Other',
] as const;
export type WaitlistCity = (typeof WAITLIST_CITIES)[number];
