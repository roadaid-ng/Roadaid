import { OnboardingStatus } from "@roadaid/shared";
import type { Job, Offer, Profile, ProviderJobHistory } from "./types";

export const SERVICE_NAMES: Record<string, string> = { FUEL: "Fuel delivery", TOWING: "Vehicle towing", LOCKOUT: "Vehicle lockout" };
export const readable = (value: string) => value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");
/** Whole naira from integer kobo, formatted as NGN currency. */
export const money = (kobo: number) => new Intl.NumberFormat("en-NG", { style: "currency", currency: "NGN", maximumFractionDigits: 0 }).format(Math.trunc(kobo / 100));
const JOB_STATUS_LABELS: Record<string, string> = {
  ASSIGNED: "Accepted", EN_ROUTE: "Driving to pickup", ARRIVED: "At the pickup", IN_PROGRESS: "Service in progress", COMPLETED: "Completed", CANCELLED: "Cancelled",
};
/** The provider's view of a job status ("EN_ROUTE" → "Driving to pickup"). */
export const jobStatusLabel = (value?: string) => (value ? JOB_STATUS_LABELS[value] ?? readable(value) : "Updating…");
export const isOnline = (availability?: string) => ["ONLINE", "RESERVED", "BUSY"].includes(availability || "");

export function normalizeJob(value: unknown): Job | null {
  if (!value || typeof value !== "object") return null;
  const candidate = value as Partial<Job> & { request?: Partial<Job> };
  const source = candidate.request && typeof candidate.request === "object"
    ? { ...candidate.request, id: candidate.request.id ?? candidate.id }
    : candidate;
  if (!source.id) return null;
  return {
    id: source.id,
    code: source.code ?? "",
    serviceType: source.serviceType ?? "",
    status: source.status ?? "",
    pickupAddress: source.pickupAddress ?? "",
    pickupLat: source.pickupLat,
    pickupLng: source.pickupLng,
    customer: source.customer,
    beneficiaryName: source.beneficiaryName,
    beneficiaryPhone: source.beneficiaryPhone,
    paymentMode: source.paymentMode,
    paymentStatus: source.paymentStatus,
    priceKobo: source.priceKobo,
  };
}

export function normalizeOffers(values: Offer[]) {
  const receivedAt = Date.now();
  return values.map((offer) => {
    const serverNow = offer.serverNow ? Date.parse(offer.serverNow) : receivedAt;
    const remainingMs = Math.max(0, Date.parse(offer.expiresAt) - serverNow);
    return { ...offer, localDeadlineMs: receivedAt + remainingMs };
  });
}

export function jobEndedMessage(ended: ProviderJobHistory) {
  if (ended.status === "CANCELLED") {
    const by = ended.cancelledBy === "CUSTOMER" ? " by the customer" : ended.cancelledBy === "ADMIN" ? " by RoadAid Operations" : "";
    return `${ended.code} was cancelled${by}. You can stop driving to the pickup.`;
  }
  if (ended.status === "COMPLETED") return `${ended.code} is complete · ${money(ended.priceKobo)} ${ended.paymentMode === "CASH" ? "collected in cash" : "recorded"}. Your earnings are in Account & earnings.`;
  return "";
}

/** Keeps the +234 prefix, drops a local leading 0 (0803… → +234803…) and caps at 10 digits. */
export function normalizeNigerianPhone(value: string) {
  const digits = value.replace(/\D/g, "").replace(/^234/, "").replace(/^0/, "");
  return `+234${digits.slice(0, 10)}`;
}

export function onboardingMessage(profile?: Profile) {
  if (profile?.rejectionReason) return profile.rejectionReason;
  if (profile?.onboardingStatus === OnboardingStatus.APPROVED) {
    return "Your provider account is approved. Complete the location check to go online and receive matching offers.";
  }
  if (profile?.onboardingStatus === OnboardingStatus.REJECTED) {
    return "Your application needs changes before it can be approved. Review the requested updates below.";
  }
  return "RoadAid Operations is reviewing your application.";
}

/** Plain names for the documents a provider uploads. */
export const DOCUMENT_NAMES: Record<string, string> = {
  NATIONAL_ID: "National ID",
  DRIVERS_LICENCE: "Driver’s licence",
  VEHICLE_PAPERS: "Vehicle papers",
  EQUIPMENT_PHOTO: "Photo of your equipment",
  PROFILE_PHOTO: "Profile photo",
  OTHER: "Document",
};
