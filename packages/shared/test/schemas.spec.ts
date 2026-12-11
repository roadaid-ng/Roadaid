import {
  phoneSchema,
  requestOtpSchema,
  verifyOtpSchema,
  createServiceRequestSchema,
  DEFAULT_PRICING,
  ServiceType,
} from '../src';

describe('Shared Schemas & Enums', () => {
  it('sends sign-in codes only to Nigerian mobile numbers', () => {
    for (const phone of ['+2348012345678', '+2349012345678', '+2347012345678', '+2348112345678', ' +2349112345678 '])
      expect(requestOtpSchema.safeParse({ phone }).success).toBe(true);
    for (const phone of ['+447911123456', '+12025550123', '+2346012345678', '+234801234567', '+23480123456789', '+2348212345678'])
      expect(requestOtpSchema.safeParse({ phone }).success).toBe(false);
  });

  it('accepts an optional install ID with sign-in code requests', () => {
    expect(requestOtpSchema.parse({ phone: '+2348012345678' }).deviceId).toBeUndefined();
    expect(requestOtpSchema.parse({ phone: '+2348012345678', deviceId: 'a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d' }).deviceId).toBe('a1b2c3d4-e5f6-4a7b-8c9d-0e1f2a3b4c5d');
    for (const deviceId of ['short', 'x'.repeat(65), 'has spaces in it here', '<script>alert(1)</script>'])
      expect(requestOtpSchema.safeParse({ phone: '+2348012345678', deviceId }).success).toBe(false);
  });

  it('validates E.164 phone numbers correctly', () => {
    expect(() => phoneSchema.parse('+2348012345678')).not.toThrow();
    expect(() => phoneSchema.parse('08012345678')).toThrow();
    expect(() => phoneSchema.parse('invalid')).toThrow();
  });

  it('validates OTP verification payload', () => {
    expect(() =>
      verifyOtpSchema.parse({
        phone: '+2348012345678',
        code: '123456',
      }),
    ).not.toThrow();

    expect(() =>
      verifyOtpSchema.parse({
        phone: '+2348012345678',
        code: '123',
      }),
    ).toThrow();
  });

  it('validates fuel service request payload', () => {
    const validFuel = {
      serviceType: ServiceType.FUEL,
      pickup: {
        lat: 9.0765,
        lng: 7.3986,
        address: 'Wuse 2, Abuja',
      },
      details: {
        fuelType: 'PETROL',
        litres: 10,
      },
      quotePriceKobo: 1800000,
    };
    expect(() => createServiceRequestSchema.parse(validFuel)).not.toThrow();
  });

  it('rejects fuel requests above the 15 litre delivery limit', () => {
    const base = { serviceType: ServiceType.FUEL, pickup: { lat: 9.0765, lng: 7.3986, address: 'Wuse 2, Abuja' } };
    expect(createServiceRequestSchema.safeParse({ ...base, details: { fuelType: 'PETROL', litres: 15 } }).success).toBe(true);
    expect(createServiceRequestSchema.safeParse({ ...base, details: { fuelType: 'PETROL', litres: 16 } }).success).toBe(false);
  });

  it('rejects customer pickup and towing destinations outside the Abuja service area', () => {
    const outsidePickup = createServiceRequestSchema.safeParse({
      serviceType: ServiceType.FUEL,
      pickup: { lat: 6.5244, lng: 3.3792, address: 'Lagos' },
      details: { fuelType: 'PETROL', litres: 5 },
    });
    expect(outsidePickup.success).toBe(false);

    const outsideDestination = createServiceRequestSchema.safeParse({
      serviceType: ServiceType.TOWING,
      pickup: { lat: 9.0765, lng: 7.3986, address: 'Wuse 2, Abuja' },
      details: {
        destination: { lat: 8.5, lng: 7.4, address: 'Outside service area' },
        vehicleCondition: 'Will not start',
      },
    });
    expect(outsideDestination.success).toBe(false);
  });

  it('ensures default pricing constants are defined in integer kobo', () => {
    expect(Number.isInteger(DEFAULT_PRICING[ServiceType.FUEL].baseKobo)).toBe(true);
    expect(Number.isInteger(DEFAULT_PRICING[ServiceType.TOWING].baseKobo)).toBe(true);
    expect(Number.isInteger(DEFAULT_PRICING[ServiceType.LOCKOUT].baseKobo)).toBe(true);
  });
});
