import { createServiceRequestSchema, quoteRequestSchema } from '@roadaid/shared';
import { moneyBreakdown } from '../src/admin/admin.service';
import { DispatchService } from '../src/dispatch/dispatch.service';
import { responderEarningKobo } from '../src/pricing/commercial-split';

const fuel = { baseKobo: 280_000, variableKobo: 595_000, platformFeeKobo: 56_000, providerPayoutKobo: 819_000 };
const lockout = { baseKobo: 1_200_000, variableKobo: 0, platformFeeKobo: 240_000, providerPayoutKobo: 960_000 };
const pickup = { lat: 9.0765, lng: 7.3986 };

describe('client changes, 2 Jan 2027', () => {
  it('leaves the fuel cost and the commission out of what a responder earned', () => {
    expect(responderEarningKobo('FUEL', 875_000n, fuel, 2000)).toBe(224_000n);
    expect(responderEarningKobo('LOCKOUT', 1_200_000n, lockout, 2000)).toBe(960_000n);
  });

  it('splits what customers paid into fuel, responders and RoadAid, to the kobo', () => {
    const money = moneyBreakdown([
      { amountKobo: 875_000n, request: { serviceType: 'FUEL', priceBreakdown: fuel, commissionBps: 2000 } },
      { amountKobo: 875_000n, request: { serviceType: 'FUEL', priceBreakdown: fuel, commissionBps: 2000 } },
      { amountKobo: 1_200_000n, request: { serviceType: 'LOCKOUT', priceBreakdown: lockout, commissionBps: 2000 } },
    ]);
    expect(money).toMatchObject({ jobs: 3, paidKobo: 2_950_000n, fuelCostKobo: 1_190_000n, responderEarningsKobo: 1_408_000n, commissionKobo: 352_000n });
    expect(money.fuelCostKobo + money.responderEarningsKobo + money.commissionKobo).toBe(money.paidKobo);
    expect(money.services.map(({ serviceType, jobs, commissionKobo }) => [serviceType, jobs, commissionKobo])).toEqual([['FUEL', 2, 112_000n], ['TOWING', 0, 0n], ['LOCKOUT', 1, 240_000n]]);
  });

  it('gives the job list the earning and keeps the price older app versions show', async () => {
    const prisma = { serviceRequest: { findMany: jest.fn().mockResolvedValue([{ id: 'r1', serviceType: 'FUEL', priceKobo: 875_000n, priceBreakdown: fuel, commissionBps: 2000 }]) } };
    const history = await DispatchService.prototype.jobHistory.call({ prisma } as unknown as DispatchService, 'provider-1');
    expect(history).toEqual([{ id: 'r1', serviceType: 'FUEL', priceKobo: 875_000n, commissionKobo: 56_000n, fuelCostKobo: 595_000n, earningKobo: 224_000n }]);
  });

  it.each([
    ['diesel', 'FUEL', { fuelType: 'DIESEL', litres: 10 }],
    ['petrol', 'FUEL', { fuelType: 'PETROL', litres: 5 }],
    ['lost key', 'LOCKOUT', { lockType: 'LOST_KEY', notes: '' }],
    ['broken key', 'LOCKOUT', { lockType: 'BROKEN_KEY', notes: '' }],
    ['keys inside', 'LOCKOUT', { lockType: 'KEYS_INSIDE', notes: '' }],
  ])('still accepts a %s request from app version 1.0.0', (_name, serviceType, details) => {
    expect(quoteRequestSchema.safeParse({ serviceType, pickup, details }).success).toBe(true);
    expect(createServiceRequestSchema.safeParse({ serviceType, pickup: { ...pickup, address: 'Wuse 2, Abuja' }, details, paymentMethod: 'CASH' }).success).toBe(true);
  });
});
