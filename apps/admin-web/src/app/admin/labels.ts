/** Readable names for the API's codes. The codes stay as they are in the API and database. */
const LABELS: Record<string, string> = {
  // Services
  FUEL: "Fuel delivery", TOWING: "Towing", LOCKOUT: "Lockout",
  // Requests
  REQUESTED: "Scheduled", SEARCHING: "Finding a responder", ESCALATED: "No responder available", ASSIGNED: "Accepted",
  EN_ROUTE: "On the way", ARRIVED: "Arrived", IN_PROGRESS: "In progress", COMPLETED: "Completed", CANCELLED: "Cancelled",
  // Providers
  ONLINE: "Online", OFFLINE: "Offline", RESERVED: "Has an offer", BUSY: "On a job", UNAVAILABLE: "Unavailable",
  // Roles and actors
  CUSTOMER: "Customer", PROVIDER: "Responder", ADMIN: "Admin", SYSTEM: "RoadAid", SUPER_ADMIN: "Super admin", OPERATIONS: "Operations", FINANCE: "Finance",
  // Request timeline
  CREATED: "Request created", OFFER_SENT: "Offer sent", OFFER_ACCEPTED: "Offer accepted", OFFER_DECLINED: "Offer declined", OFFER_EXPIRED: "Offer expired",
  STATUS_CHANGED: "Status changed", ADMIN_ACTION: "Admin action", PAYMENT_UPDATE: "Payment update", DISPUTE: "Dispute", SEARCH_AGAIN: "Customer searched again",
  // Reports
  providers: "Responders", revenue: "Customer payments",
  // Payments and payouts
  NONE: "Not paid", PENDING: "Pending", PAID: "Paid", FAILED: "Failed", REFUNDED: "Refunded",
};

/** "IN_PROGRESS" → "In progress"; known codes get their own wording. */
export function label(value?: string | null) {
  if (!value) return "";
  if (LABELS[value]) return LABELS[value];
  const words = value.toLowerCase().replaceAll("_", " ");
  return words.charAt(0).toUpperCase() + words.slice(1);
}
