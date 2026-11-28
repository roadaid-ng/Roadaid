import { ServiceType } from './enums';

export const APP_NAME = 'RoadAid';
export const APP_TAGLINE = 'BUILT FOR CERTAINTY';
export const APP_TIMEZONE = 'Africa/Lagos';

// Default Pricing in Kobo (NGN minor units: 100 kobo = ₦1)
export const DEFAULT_PRICING = {
  [ServiceType.FUEL]: {
    baseKobo: 600000, // ₦6,000 delivery
    perLitreKobo: 135000, // initial pump-price placeholder: ₦1,350/litre
    perKmKobo: 0,
    minKobo: 600000, // ₦6,000
    towingFreeKm: 0,
  },
  [ServiceType.TOWING]: {
    baseKobo: 2750000, // ₦27,500 including first 5 km
    perLitreKobo: 0,
    perKmKobo: 150000, // ₦1,500/km thereafter
    minKobo: 2750000,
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
