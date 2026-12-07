import { Test } from '@nestjs/testing';
import { PricingService } from '../src/pricing/pricing.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { FuelType, LockType, ServiceType } from '@roadaid/shared';
import { MapsService } from '../src/maps/maps.service';

describe('PricingService', () => {
  let service: PricingService;
  const prisma = { pricingRule: { findUnique: jest.fn() }, commissionSettings: { findUnique: jest.fn() } };
  const maps = { route: jest.fn() };
  beforeEach(async () => {
    jest.clearAllMocks();
    prisma.commissionSettings.findUnique.mockResolvedValue({ commissionBps: 2000 });
    maps.route.mockResolvedValue({ distanceMeters: 1_112, durationSeconds: 180, points: [], source: 'GOOGLE_ROUTES' });
    service = (await Test.createTestingModule({ providers: [PricingService, { provide: PrismaService, useValue: prisma }, { provide: MapsService, useValue: maps }] }).compile()).get(PricingService);
  });

  it('quotes fuel per litre and takes commission from the delivery fee only', async () => {
    prisma.pricingRule.findUnique.mockResolvedValue({ active: true, baseKobo: 280000n, perLitreKobo: 131000n, perKmKobo: 0n, minKobo: 280000n, towingFreeKm: 0 });
    const quote = await service.quote({ serviceType: ServiceType.FUEL, pickup: { lat: 9, lng: 7.4 }, details: { fuelType: FuelType.PETROL, litres: 5 } });
    expect(quote.priceKobo).toBe(935000n);
    expect(quote.breakdown.perLitreKobo).toBe(131000);
    expect(quote.breakdown.platformFeeKobo).toBe(56000);
    expect(quote.breakdown.providerPayoutKobo).toBe(879000);
  });

  it('quotes lockout at the configured fixed price', async () => {
    prisma.pricingRule.findUnique.mockResolvedValue({ active: true, baseKobo: 1200000n, perLitreKobo: 0n, perKmKobo: 0n, minKobo: 1200000n, towingFreeKm: 0 });
    const quote = await service.quote({ serviceType: ServiceType.LOCKOUT, pickup: { lat: 9, lng: 7.4 }, details: { lockType: LockType.KEYS_INSIDE } });
    expect(quote.priceKobo).toBe(1200000n);
    expect(quote.breakdown.platformFeeKobo).toBe(240000);
  });

  it('calculates towing variable price from integer metres', async () => {
    maps.route.mockResolvedValue({ distanceMeters: 7_000, durationSeconds: 900, points: [], source: 'GOOGLE_ROUTES' });
    prisma.pricingRule.findUnique.mockResolvedValue({ active: true, baseKobo: 2200000n, perLitreKobo: 0n, perKmKobo: 70000n, minKobo: 2200000n, towingFreeKm: 5 });
    const quote = await service.quote({ serviceType: ServiceType.TOWING, pickup: { lat: 9, lng: 7.4 }, details: { destination: { lat: 9.01, lng: 7.41, address: 'Destination' }, vehicleCondition: 'Won’t start' } });
    expect(quote.priceKobo).toBe(2340000n);
    expect(maps.route).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ lat: 9.01 }), 'PRICE');
    expect(quote.breakdown.platformFeeKobo).toBe(468000);
    expect(quote.breakdown.providerPayoutKobo).toBe(1872000);
  });

  it('rejects quotes outside Abuja before reading pricing or routing', async () => {
    await expect(service.quote({ serviceType: ServiceType.TOWING, pickup: { lat: 9, lng: 7.4 }, details: { destination: { lat: 6.5244, lng: 3.3792, address: 'Lagos' }, vehicleCondition: 'Won’t start' } })).rejects.toMatchObject({ response: { code: 'OUTSIDE_ABUJA_SERVICE_AREA' } });
    expect(prisma.pricingRule.findUnique).not.toHaveBeenCalled();
    expect(maps.route).not.toHaveBeenCalled();
  });
});
