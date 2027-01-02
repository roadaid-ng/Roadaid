import { ServiceType } from '@prisma/client';

type Breakdown = { variableKobo?: number | string; platformFeeKobo?: number | string; providerPayoutKobo?: number | string };

const toBigInt = (value: number | string | bigint | undefined) => BigInt(value ?? 0);

/**
 * RoadAid's commission is a percentage (basis points, from commission_settings) of the service fee.
 * For fuel the service fee is the delivery fee only: the fuel itself is passed through to the provider,
 * who bought it. Towing and lockout take the percentage of the whole locked price. Integer kobo, floored.
 */
export function commercialSplit(serviceType: ServiceType, priceKobo: bigint, breakdown: Breakdown = {}, commissionBps = 0) {
  if (breakdown.platformFeeKobo != null && breakdown.providerPayoutKobo != null) {
    return { platformFeeKobo: toBigInt(breakdown.platformFeeKobo), providerPayoutKobo: toBigInt(breakdown.providerPayoutKobo) };
  }
  const serviceFeeKobo = serviceType === ServiceType.FUEL ? priceKobo - toBigInt(breakdown.variableKobo) : priceKobo;
  const platformFeeKobo = (serviceFeeKobo * BigInt(commissionBps)) / 10_000n;
  return { platformFeeKobo, providerPayoutKobo: priceKobo - platformFeeKobo };
}

/** What the fuel itself cost: the customer pays it back to the responder, so it is not earnings. Zero for other services. */
export function fuelCostKobo(serviceType: ServiceType, priceBreakdown: unknown) {
  if (serviceType !== ServiceType.FUEL || !priceBreakdown || typeof priceBreakdown !== 'object') return 0n;
  return toBigInt((priceBreakdown as Breakdown).variableKobo);
}

/** The responder's own earnings: the price less the fuel they bought and RoadAid's commission. */
export function responderEarningKobo(serviceType: ServiceType, priceKobo: bigint, priceBreakdown: unknown, legacyCommissionBps: number) {
  return lockedCommercialSplit(serviceType, priceKobo, priceBreakdown, legacyCommissionBps).providerPayoutKobo - fuelCostKobo(serviceType, priceBreakdown);
}

export function lockedCommercialSplit(serviceType: ServiceType, priceKobo: bigint, priceBreakdown: unknown, legacyCommissionBps: number) {
  const breakdown = (priceBreakdown && typeof priceBreakdown === 'object' ? priceBreakdown : {}) as Breakdown;
  if (breakdown.platformFeeKobo != null && breakdown.providerPayoutKobo != null) return commercialSplit(serviceType, priceKobo, breakdown);
  const platformFeeKobo = priceKobo * BigInt(legacyCommissionBps) / 10_000n;
  return { platformFeeKobo, providerPayoutKobo: priceKobo - platformFeeKobo };
}
