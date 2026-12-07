export type Screen = "home" | "details" | "location" | "quote" | "history" | "notifications" | "support";
export type ApiRequest = <T>(path: string, options?: RequestInit, token?: string) => Promise<T>;
export type InboxNotification = { id: string; title: string; body: string; readAt?: string | null; createdAt: string; data?: { requestId?: string; type?: string } | null };
export type Quote = {
  priceKobo: number;
  breakdown: { baseKobo: number; variableKobo: number; perLitreKobo?: number };
};
export type Rate = { serviceType: string; baseKobo: number; perLitreKobo: number; perKmKobo: number; towingFreeKm: number };
export type PickupPoint = { lat: number; lng: number; address: string; note: string };
export type PickupState = "locating" | "resolved" | "error";
export type RoadRequest = {
  id: string;
  code: string;
  serviceType: string;
  status: string;
  providerId?: string | null;
  pickupAddress: string;
  pickupLat: number;
  pickupLng: number;
  priceKobo: number;
  paymentStatus: string;
  paymentMode: string;
  completedAt?: string | null;
  etaSeconds?: number | null;
  ratingCustomerToProvider?: number | null;
  disputeFlag?: boolean;
  provider?: { fullName?: string; phone: string; avatarUrl?: string | null; providerProfile?: { ratingAvg?: number | string; ratingCount: number; completedJobs: number; vehicleMake?: string | null; vehicleModel?: string | null; vehiclePlate?: string | null; onboardingStatus: string } } | null;
  pickupPin?: string | null;
  shareToken?: string | null;
  beneficiaryName?: string | null;
  beneficiaryPhone?: string | null;
  scheduledFor?: string | null;
  payments?: Array<{
    reference: string;
    gateway: string;
    status: string;
    paidAt?: string | null;
  }>;
  events?: Array<{ type: string; createdAt: string; payload?: Record<string, unknown> }>;
};
export type ProviderPosition = {
  requestId: string;
  providerId?: string;
  lat: number;
  lng: number;
  heading?: number;
  speed?: number;
  receivedAt: string;
};
