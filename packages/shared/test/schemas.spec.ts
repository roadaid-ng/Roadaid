import {
  phoneSchema,
  verifyOtpSchema,
  createServiceRequestSchema,
  DEFAULT_PRICING,
  ServiceType,
} from '../src';

describe('Shared Schemas & Enums', () => {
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
