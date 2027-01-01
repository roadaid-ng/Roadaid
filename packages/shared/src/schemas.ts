import { z } from 'zod';
import { ServiceType, VehicleType, LockType, FuelType, ProviderAvailability } from './enums';
import { ABUJA_SERVICE_AREA_ERROR, isWithinAbujaServiceArea, MAX_FUEL_LITRES, MIN_FUEL_LITRES, WAITLIST_CITIES } from './constants';

// Phone schema: E.164 format (+234...)
export const phoneSchema = z
  .string()
  .trim()
  .regex(/^\+[1-9]\d{7,14}$/, 'Phone number must be valid E.164 format (e.g. +2348012345678)');

/**
 * Sign-in codes go by SMS, so only to Nigerian mobile numbers (+234 then 70x, 80x, 81x, 90x, 91x): every RoadAid
 * user is in Abuja, and codes sent abroad are the costliest SMS abuse. Other phone fields keep the general format.
 */
export const nigerianMobileSchema = z
  .string()
  .trim()
  .regex(/^\+234[789][01]\d{8}$/, 'Enter a Nigerian mobile number (e.g. +2348012345678)');

/**
 * Turns how people type a Nigerian mobile (0803 123 4567, 234803..., +234 803-123-4567) into +234XXXXXXXXXX.
 * Anything else is returned trimmed, for the schema to refuse.
 */
export function normalizeNigerianMobile(value: string): string {
  const compact = value.trim().replace(/[\s().-]/g, '');
  if (/^0\d{10}$/.test(compact)) return `+234${compact.slice(1)}`;
  if (/^234\d{10}$/.test(compact)) return `+${compact}`;
  if (/^\+2340\d{10}$/.test(compact)) return `+234${compact.slice(5)}`;
  return compact;
}

/** Website waitlist for cities RoadAid does not serve yet. `website` is a hidden field only bots fill in. */
export const waitlistSignupSchema = z.object({
  phone: z.string().max(40).transform(normalizeNigerianMobile).pipe(nigerianMobileSchema),
  city: z.enum(WAITLIST_CITIES, { errorMap: () => ({ message: 'Choose your city' }) }),
  website: z.string().max(200).optional(),
});
export type WaitlistSignupDto = z.infer<typeof waitlistSignupSchema>;

/** A random ID the app creates once per install, so sign-in codes can also be counted per phone. */
export const installIdSchema = z.string().trim().regex(/^[A-Za-z0-9-]{16,64}$/, 'Invalid device');

export const requestOtpSchema = z.object({
  phone: nigerianMobileSchema,
  deviceId: installIdSchema.optional(),
});

export const verifyOtpSchema = z.object({
  phone: phoneSchema,
  code: z.string().trim().length(6, 'OTP must be 6 digits'),
});

/** Six digits that are not all the same and not a straight run (123456, 654321). */
export const pinSchema = z
  .string()
  .regex(/^\d{6}$/, 'PIN must be 6 digits')
  .refine((pin) => !/^(\d)\1{5}$/.test(pin) && pin !== '123456' && pin !== '654321' && pin !== '012345', 'Choose a PIN that is harder to guess');

export const setPinSchema = z.object({ pin: pinSchema }).strict();

export const pinLoginSchema = z
  .object({
    phone: phoneSchema,
    pin: z.string().regex(/^\d{6}$/, 'PIN must be 6 digits'),
    deviceKey: z.string().min(32).max(128),
  })
  .strict();

export const adminLoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8, 'Password must be at least 8 characters'),
});

export const updateProfileSchema = z.object({
  fullName: z.string().trim().min(2, 'Name must be at least 2 characters').max(100),
  email: z.string().email().optional(),
});

export const customerVehicleSchema = z.object({
  make: z.string().trim().min(1, 'Make is required'),
  model: z.string().trim().min(1, 'Model is required'),
  color: z.string().trim().min(1, 'Color is required'),
  plateNumber: z.string().trim().min(1, 'Plate number is required'),
  vehicleType: z.nativeEnum(VehicleType),
  isDefault: z.boolean().default(false),
});

export const coordinatesSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
});

export const abujaCoordinatesSchema = coordinatesSchema.refine(
  isWithinAbujaServiceArea,
  ABUJA_SERVICE_AREA_ERROR,
);

const abujaAddressedCoordinatesSchema = coordinatesSchema.extend({
  address: z.string().min(1, 'Address is required'),
}).refine(isWithinAbujaServiceArea, ABUJA_SERVICE_AREA_ERROR);

export const fuelDetailsSchema = z.object({
  fuelType: z.nativeEnum(FuelType),
  litres: z.number().int().min(MIN_FUEL_LITRES, `The smallest fuel order is ${MIN_FUEL_LITRES} litres.`).max(MAX_FUEL_LITRES, `We can deliver at most ${MAX_FUEL_LITRES} litres per request.`),
});

export const towingDetailsSchema = z.object({
  destination: abujaAddressedCoordinatesSchema,
  vehicleCondition: z.string().trim().min(1, 'Vehicle condition description is required'),
});

export const lockoutDetailsSchema = z.object({
  lockType: z.nativeEnum(LockType),
  notes: z.string().trim().optional(),
});

export const quoteRequestSchema = z.object({
  serviceType: z.nativeEnum(ServiceType),
  pickup: abujaCoordinatesSchema,
  details: z.union([fuelDetailsSchema, towingDetailsSchema, lockoutDetailsSchema]),
}).superRefine((value, ctx) => {
  const valid = value.serviceType === ServiceType.FUEL
    ? fuelDetailsSchema.safeParse(value.details).success
    : value.serviceType === ServiceType.TOWING
      ? towingDetailsSchema.safeParse(value.details).success
      : lockoutDetailsSchema.safeParse(value.details).success;
  if (!valid) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['details'], message: `Details do not match ${value.serviceType}` });
});

export const createServiceRequestSchema = z.object({
  serviceType: z.nativeEnum(ServiceType),
  paymentMethod: z.enum(['ONLINE', 'CASH']).default('CASH'),
  beneficiary: z.object({ name: z.string().trim().min(2).max(120), phone: phoneSchema }).optional(),
  scheduledFor: z.string().datetime().optional(),
  pickup: coordinatesSchema.extend({
    address: z.string().min(1, 'Pickup address is required'),
    note: z.string().optional(),
  }).refine(isWithinAbujaServiceArea, ABUJA_SERVICE_AREA_ERROR),
  vehicleId: z.string().uuid().optional(),
  details: z.union([fuelDetailsSchema, towingDetailsSchema, lockoutDetailsSchema]),
  quotePriceKobo: z.number().int().nonnegative().optional(),
}).superRefine((value, ctx) => {
  const valid = value.serviceType === ServiceType.FUEL
    ? fuelDetailsSchema.safeParse(value.details).success
    : value.serviceType === ServiceType.TOWING
      ? towingDetailsSchema.safeParse(value.details).success
      : lockoutDetailsSchema.safeParse(value.details).success;
  if (!valid) ctx.addIssue({ code: z.ZodIssueCode.custom, path: ['details'], message: `Details do not match ${value.serviceType}` });
});

export const pricingRuleSchema = z.object({
  baseKobo: z.number().int().nonnegative(),
  perKmKobo: z.number().int().nonnegative(),
  perLitreKobo: z.number().int().nonnegative(),
  minKobo: z.number().int().nonnegative(),
  towingFreeKm: z.number().nonnegative(),
  active: z.boolean(),
});

export const dispatchSettingsSchema = z.object({
  offerTimeoutSeconds: z.number().int().min(10).max(300),
  searchRadiusKm: z.number().positive().max(100),
  maxOffers: z.number().int().min(1).max(20),
  candidateShortlistSize: z.number().int().min(1).max(20),
  staleLocationSeconds: z.number().int().min(30).max(900),
  maxSearchDurationSeconds: z.number().int().min(60).max(3600),
});

/** RoadAid's own account, which providers pay cash commission into. Set by a super admin. */
export const commissionBankAccountSchema = z
  .object({
    bankName: z.string().trim().min(2, 'Enter the bank name').max(80),
    accountNumber: z.string().trim().regex(/^\d{10}$/, 'The account number must be 10 digits'),
    accountName: z.string().trim().min(2, 'Enter the account name').max(100),
  })
  .strict();

/** An iPhone reports heading and speed as -1 when it does not know them, such as while standing still. */
const unknownWhenNegative = (value?: number) => (value != null && value < 0 ? undefined : value);

export const locationUpdateSchema = z.object({
  lat: z.number().min(-90).max(90),
  lng: z.number().min(-180).max(180),
  accuracy: z.number().nonnegative(),
  heading: z.number().max(360).optional().transform(unknownWhenNegative),
  speed: z.number().optional().transform(unknownWhenNegative),
  recordedAt: z.string().datetime(),
  /** The phone's clock when it sent the update, so the server can correct a phone whose clock is wrong. */
  sentAt: z.string().datetime().optional(),
});

export const locationBatchSchema = z.object({
  points: z.array(locationUpdateSchema).min(1).max(200),
  sentAt: z.string().datetime().optional(),
});

export const providerAvailabilitySchema = z.object({
  state: z.enum([
    ProviderAvailability.ONLINE,
    ProviderAvailability.OFFLINE,
    ProviderAvailability.UNAVAILABLE,
  ]),
});

export const cancelRequestSchema = z.object({
  reason: z.string().trim().min(1, 'Cancellation reason is required'),
});

export const disputeRequestSchema = z.object({
  reason: z.string().trim().min(1, 'Dispute reason is required'),
});

export const rateProviderSchema = z.object({
  rating: z.number().int().min(1).max(5),
  review: z.string().trim().optional(),
});

export const initializePaymentSchema = z.object({
  requestId: z.string().uuid(),
});

export const payoutRequestSchema = z.object({
  amountKobo: z.number().int().positive('Amount must be positive'),
});

export const bankAccountSchema = z.object({
  bankName: z.string().trim().min(1, 'Bank name is required'),
  accountNumber: z.string().trim().length(10, 'Account number must be 10 digits'),
  accountName: z.string().trim().min(1, 'Account name is required'),
});

export const deviceTokenSchema = z.object({
  platform: z.enum(['ANDROID', 'IOS']),
  token: z.string().trim().min(1),
  app: z.enum(['CUSTOMER', 'PROVIDER']),
});

export type RequestOtpDto = z.infer<typeof requestOtpSchema>;
export type VerifyOtpDto = z.infer<typeof verifyOtpSchema>;
export type SetPinDto = z.infer<typeof setPinSchema>;
export type PinLoginDto = z.infer<typeof pinLoginSchema>;
export type AdminLoginDto = z.infer<typeof adminLoginSchema>;
export type UpdateProfileDto = z.infer<typeof updateProfileSchema>;
export type CustomerVehicleDto = z.infer<typeof customerVehicleSchema>;
export type FuelDetailsDto = z.infer<typeof fuelDetailsSchema>;
export type TowingDetailsDto = z.infer<typeof towingDetailsSchema>;
export type LockoutDetailsDto = z.infer<typeof lockoutDetailsSchema>;
export type QuoteRequestDto = z.infer<typeof quoteRequestSchema>;
export type CreateServiceRequestDto = z.infer<typeof createServiceRequestSchema>;
export type PricingRuleDto = z.infer<typeof pricingRuleSchema>;
export type DispatchSettingsDto = z.infer<typeof dispatchSettingsSchema>;
export type CommissionBankAccountDto = z.infer<typeof commissionBankAccountSchema>;
export type LocationUpdateDto = z.infer<typeof locationUpdateSchema>;
export type LocationBatchDto = z.infer<typeof locationBatchSchema>;
export type ProviderAvailabilityDto = z.infer<typeof providerAvailabilitySchema>;
export type CancelRequestDto = z.infer<typeof cancelRequestSchema>;
export type DisputeRequestDto = z.infer<typeof disputeRequestSchema>;
export type RateProviderDto = z.infer<typeof rateProviderSchema>;
export type InitializePaymentDto = z.infer<typeof initializePaymentSchema>;
export type PayoutRequestDto = z.infer<typeof payoutRequestSchema>;
export type BankAccountDto = z.infer<typeof bankAccountSchema>;
export type DeviceTokenDto = z.infer<typeof deviceTokenSchema>;

/** Opt in or out of RoadAid news and offers by push. */
export const notificationPreferencesSchema = z.object({ marketing: z.boolean() }).strict();
export type NotificationPreferencesDto = z.infer<typeof notificationPreferencesSchema>;

export const NEWSLETTER_AUDIENCES = ['CUSTOMERS', 'PROVIDERS', 'EVERYONE'] as const;
/** A push newsletter from Operations: short enough to read on a lock screen. */
export const newsletterSchema = z.object({
  title: z.string().trim().min(3).max(65),
  body: z.string().trim().min(10).max(240),
  audience: z.enum(NEWSLETTER_AUDIENCES),
}).strict();
export type NewsletterDto = z.infer<typeof newsletterSchema>;
