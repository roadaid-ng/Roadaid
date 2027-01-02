import type { OnboardingStatus, Role, ServiceType } from "@roadaid/shared";
import type { Session } from "../api/client";

export type Wallet = { balanceKobo: number; cashCommissionDueKobo: number; cashCommissionLimitKobo: number; cashCommissionRemainingKobo: number; commissionBlocked: boolean; transferReference: string; settlementAccount: { bankName: string; accountNumber: string; accountName: string } | null; cashCommissions: Array<{ requestId: string; code: string; amountKobo: number }>; entries: Array<{ id: string; requestId?: string | null; type: string; amountKobo: number; description: string; createdAt: string }> };
export type Payout = { id: string; amountKobo: number; status: string; requestedAt: string; paidReference?: string | null };
export type ProviderJobHistory = { id: string; code: string; serviceType: string; status: string; pickupAddress: string; priceKobo: number; commissionKobo: number; fuelCostKobo: number; earningKobo: number; paymentMode?: string; cancelledBy?: string | null; completedAt?: string | null; providerRatingToCustomer?: number | null; beneficiaryName?: string | null; customer?: { fullName?: string | null } };
export type InboxNotification = { id: string; title: string; body: string; readAt?: string | null; createdAt: string };
export type Step =
  "phone" | "otp" | "pin" | "pinCreate" | "profile" | "services" | "documents" | "review" | "status";
export type Service = {
  id: string;
  serviceType: ServiceType;
  status: string;
  rejectionReason?: string | null;
};
export type Document = {
  id: string;
  docType: string;
  status: string;
  note?: string | null;
};
export type Profile = {
  onboardingStatus: OnboardingStatus;
  availability?: string;
  businessName?: string;
  address?: string;
  vehicleMake?: string;
  vehicleModel?: string;
  vehiclePlate?: string;
  rejectionReason?: string | null;
  services: Service[];
  documents: Document[];
  bankAccounts?: BankAccount[];
};
export type BankAccount = { bankName: string; accountNumber: string; accountName: string; updatedAt?: string };
export type ProfileForm = { fullName: string; address: string; vehicleMake: string; vehicleModel: string; vehiclePlate: string };
export type AuthSession = Session & { isNewUser: boolean; deviceKey?: string; user: { role: Role; hasPin?: boolean; fullName?: string | null } };
export type AccountIntent = "CUSTOMER" | "PROVIDER";
export type AppMode = "CUSTOMER" | "PROVIDER";
export type TrackingState = "OFF" | "IDLE" | "ACTIVE";
export type Offer = {
  id: string;
  expiresAt: string;
  serverNow?: string;
  localDeadlineMs?: number;
  etaSecondsAtOffer?: number;
  distanceMAtOffer?: number | null;
  request: {
    code: string;
    serviceType: string;
    pickupAddress: string;
    priceKobo: number;
    commissionBps: number;
    commissionKobo: number;
    fuelCostKobo: number;
    earningKobo: number;
    paymentMode: string;
    distanceKm?: number | null;
    pickupLat?: number | null;
    pickupLng?: number | null;
    details: unknown;
  };
};
export type Job = {
  id: string;
  code: string;
  serviceType: string;
  status: string;
  pickupAddress: string;
  pickupLat?: number;
  pickupLng?: number;
  customer?: { fullName?: string; phone: string };
  beneficiaryName?: string | null;
  beneficiaryPhone?: string | null;
  paymentMode?: string;
  paymentStatus?: string;
  priceKobo?: number;
  details?: unknown;
  pickupNote?: string | null;
};
export type MapPoint = { latitude: number; longitude: number; accuracy?: number | null; recordedAt?: string };
/** The container's busy/error wrapper for user actions. */
export type Act = (fn: () => Promise<void>) => Promise<void>;
