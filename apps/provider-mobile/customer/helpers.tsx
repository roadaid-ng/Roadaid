import React from "react";
import { ServiceType } from "@roadaid/shared";
import { showDialog } from "../Dialog";
import ServiceIcon from "../ServiceIcon";
import type { ProviderPosition, RoadRequest } from "./types";

// Within this distance the responder marker covers the pickup, so the pickup pin is hidden: Android draws
// markers in no fixed order and the pin would otherwise sit on top of the vehicle.
export const PICKUP_REACHED_M = 30;

const ASSIGNED_STATUSES = ["ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS"];
/** Statuses of a request the customer is still waiting on. The server allows only one at a time. */
export const ACTIVE_STATUSES = ["REQUESTED", "SEARCHING", "ASSIGNED", "EN_ROUTE", "ARRIVED", "IN_PROGRESS", "ESCALATED"];
export const newRequestKey = () => `request-${Date.now()}-${Math.random().toString(36).slice(2, 12)}`;

/**
 * Only treat a position as the responder's live location while a responder is assigned and the
 * point came from that responder. After a provider returns a job, their last point must not be
 * presented as the new responder's live location.
 */
export function currentResponderPosition(request: RoadRequest, position?: ProviderPosition) {
  if (!position || !ASSIGNED_STATUSES.includes(request.status) || !request.providerId) return undefined;
  if (position.providerId && position.providerId !== request.providerId) return undefined;
  return position;
}

/** Seconds since the responder's last location reached RoadAid, or null without one. */
export const positionAgeSeconds = (position?: ProviderPosition) =>
  position ? Math.max(0, Math.floor((Date.now() - Date.parse(position.receivedAt)) / 1000)) : null;

const SERVICE_LABELS: Record<string, string> = { FUEL: "Fuel delivery", TOWING: "Towing", LOCKOUT: "Lockout assistance" };
const STATUS_LABELS: Record<string, string> = {
  REQUESTED: "Scheduled", SEARCHING: "Finding a responder", ESCALATED: "No responder available", ASSIGNED: "Responder assigned",
  EN_ROUTE: "Responder on the way", ARRIVED: "Responder arrived", IN_PROGRESS: "Service in progress", COMPLETED: "Completed", CANCELLED: "Cancelled",
};
export const PAYMENT_LABELS: Record<string, string> = { NONE: "Not paid yet", PENDING: "Payment pending", PAID: "Paid", FAILED: "Payment failed", REFUNDED: "Refunded" };
export const serviceLabel = (value: string) => SERVICE_LABELS[value] ?? value;
export const statusLabel = (value: string) => STATUS_LABELS[value] ?? value.charAt(0) + value.slice(1).toLowerCase().replaceAll("_", " ");

/** Whole naira from integer kobo. */
export const money = (kobo: number) =>
  `₦${Math.trunc(kobo / 100).toLocaleString("en-NG")}`;

export function confirmSignOut(onSignOut: () => void) {
  showDialog("Sign out of RoadAid?", "You can sign back in on this phone with your PIN.", [
    { text: "Cancel", style: "cancel" },
    { text: "Sign out", style: "destructive", onPress: onSignOut },
  ]);
}

export function servicePresentation(serviceType: string) {
  if (serviceType === ServiceType.FUEL)
    return {
      role: "Your fuel responder",
      icon: <ServiceIcon service={ServiceType.FUEL} />,
    };
  if (serviceType === ServiceType.TOWING)
    return {
      role: "Your tow operator",
      icon: <ServiceIcon service={ServiceType.TOWING} />,
    };
  return {
    role: "Your roadside technician",
    icon: <ServiceIcon service={ServiceType.LOCKOUT} />,
  };
}
