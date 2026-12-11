import { PaymentStatus, PayoutStatus, ProviderAvailability, RequestStatus } from '@prisma/client';
import { protectPickupPin } from '../src/requests/pickup-pin';

/**
 * QA round 2 (docs/qa/EDGE_CASE_CATALOG.md section 7). Each test was written to fail against the code
 * before its fix; the IDs match the catalog.
 */
const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join('?');

describe('QA W1/C3: RoadAid does not pay providers', () => {
  it('W1: the provider API has no payout request or bank-account route', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { WalletController } = require('../src/wallet/wallet.controller');
    expect(WalletController.prototype.payout).toBeUndefined();
    expect(WalletController.prototype.bank).toBeUndefined();
    expect(typeof WalletController.prototype.wallet).toBe('function');
  });

  describe('C3: Ops marking a cash request paid', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { PaymentsService } = require('../src/payments/payments.service');
    const locked = (extra: Record<string, unknown> = {}) => ({ id: 'request-1', code: 'RA-1', customer_id: 'customer-1', provider_id: 'provider-1', service_type: 'LOCKOUT', status: RequestStatus.IN_PROGRESS, payment_mode: 'CASH', payment_status: PaymentStatus.NONE, price_kobo: 1_200_000n, price_breakdown: { platformFeeKobo: 240_000, providerPayoutKobo: 960_000 }, commission_bps: 2000, ...extra });
    function harness(row: unknown) {
      const tx: any = {
        $queryRaw: jest.fn().mockResolvedValue([row]),
        payment: { create: jest.fn().mockResolvedValue({ id: 'payment-1' }) },
        serviceRequest: { update: jest.fn() },
        ledgerEntry: { createMany: jest.fn(), create: jest.fn() },
        providerProfile: { update: jest.fn() },
        requestEvent: { create: jest.fn() },
      };
      const prisma: any = { $transaction: jest.fn((callback) => callback(tx)) };
      return { tx, service: new PaymentsService(prisma, {} as any) };
    }

    it('charges the commission to the provider who holds the cash, and credits them no earning', async () => {
      const { tx, service } = harness(locked({ status: RequestStatus.COMPLETED }));
      await service.markPaidManually('request-1', 'admin-1', 'Provider forgot to confirm cash');
      const rows = tx.ledgerEntry.createMany.mock.calls[0][0].data;
      expect(rows).toEqual([
        expect.objectContaining({ type: 'CUSTOMER_PAYMENT', amountKobo: 1_200_000n }),
        expect.objectContaining({ type: 'PLATFORM_COMMISSION', providerId: 'provider-1', amountKobo: -240_000n }),
      ]);
      expect(tx.ledgerEntry.create).not.toHaveBeenCalled(); // no PROVIDER_EARNING
      expect(tx.providerProfile.update).toHaveBeenCalledWith({ where: { userId: 'provider-1' }, data: { walletBalanceKobo: { decrement: 240_000n } } });
    });

    it('refuses a cash request that never had a provider (nobody holds the cash)', async () => {
      const { tx, service } = harness(locked({ provider_id: null, status: RequestStatus.CANCELLED }));
      await expect(service.markPaidManually('request-1', 'admin-1', 'reason')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'CASH_REQUEST_HAS_NO_PROVIDER' }) });
      expect(tx.payment.create).not.toHaveBeenCalled();
    });

    it('still credits the provider earning for an online-payment request', async () => {
      const { tx, service } = harness(locked({ payment_mode: 'ONLINE_AFTER_ACCEPT', status: RequestStatus.COMPLETED }));
      await service.markPaidManually('request-1', 'admin-1', 'Paid by transfer');
      expect(tx.ledgerEntry.create).toHaveBeenCalledWith({ data: expect.objectContaining({ type: 'PROVIDER_EARNING', providerId: 'provider-1', amountKobo: 960_000n }) });
    });
  });
});

describe('QA W2/W3: admin payout decisions (history only)', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { AdminService } = require('../src/admin/admin.service');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { WalletService } = require('../src/wallet/wallet.service');

  it('W2: a payout decided by another admin a moment ago is refused, not overwritten', async () => {
    const prisma: any = {
      payoutRequest: {
        findUnique: jest.fn().mockResolvedValue({ id: 'payout-1', status: PayoutStatus.REQUESTED }),
        updateMany: jest.fn().mockResolvedValue({ count: 0 }), // the other admin's decision landed first
        update: jest.fn(),
      },
    };
    const audit: any = { log: jest.fn() };
    const service = new AdminService(prisma, audit, {} as any, {} as any, {} as any, {} as any, {} as any);
    await expect(service.decidePayout('payout-1', false, 'no', 'admin-2', 'FINANCE')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'PAYOUT_ALREADY_REVIEWED' }) });
    expect(prisma.payoutRequest.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'payout-1', status: PayoutStatus.REQUESTED } }));
    expect(prisma.payoutRequest.update).not.toHaveBeenCalled();
    expect(audit.log).not.toHaveBeenCalled();
  });

  it('W3: marking a payout paid without a reference is a 400, not a crash', async () => {
    const service = new WalletService({} as any);
    await expect(service.markPaid('payout-1', 'admin-1', undefined as any)).rejects.toMatchObject({ status: 400, response: expect.objectContaining({ code: 'PAYOUT_REFERENCE_REQUIRED' }) });
  });
});

describe('QA K1/P2: the customer pickup PIN', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RequestsService } = require('../src/requests/requests.service');
  const previousSecret = process.env.REQUEST_SECRET_KEY;
  beforeAll(() => { process.env.REQUEST_SECRET_KEY = 'test-only-request-secret-at-least-32-chars'; });
  afterAll(() => {
    if (previousSecret === undefined) delete process.env.REQUEST_SECRET_KEY;
    else process.env.REQUEST_SECRET_KEY = previousSecret;
  });
  const harness = (row: Record<string, unknown>) => {
    const prisma: any = { serviceRequest: { findFirst: jest.fn().mockResolvedValue(row), findMany: jest.fn().mockResolvedValue([row]) }, $queryRaw: jest.fn().mockResolvedValue([]) };
    return new RequestsService(prisma, {} as any, {} as any, {} as any);
  };

  it('K1: a PIN that no longer decrypts (key changed) gives pickupPin null instead of failing the whole history', async () => {
    const service = harness({ id: 'request-1', status: RequestStatus.ASSIGNED, pickupPinEncrypted: 'not-a-valid-ciphertext-value-at-all-0000000', provider: null });
    jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
    await expect(service.listOwned('customer-1')).resolves.toEqual([expect.objectContaining({ id: 'request-1', pickupPin: null })]);
    await expect(service.getOwned('customer-1', 'request-1')).resolves.toMatchObject({ pickupPin: null });
  });

  it.each([RequestStatus.SEARCHING, RequestStatus.ASSIGNED, RequestStatus.EN_ROUTE, RequestStatus.ARRIVED])('P2: returns the PIN while the request is %s', async (status) => {
    const service = harness({ id: 'request-1', status, pickupPinEncrypted: protectPickupPin('4821').encrypted, provider: null });
    await expect(service.getOwned('customer-1', 'request-1')).resolves.toMatchObject({ pickupPin: '4821' });
  });

  it.each([RequestStatus.COMPLETED, RequestStatus.CANCELLED])('P2: stops returning the PIN once the request is %s', async (status) => {
    const service = harness({ id: 'request-1', status, pickupPinEncrypted: protectPickupPin('4821').encrypted, provider: null });
    await expect(service.getOwned('customer-1', 'request-1')).resolves.toMatchObject({ pickupPin: null });
  });

  it('K1: the PIN key can be set apart from the access-token secret', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { envSchema } = require('../src/config/env.config');
    const base = { DATABASE_URL: 'postgres://x', JWT_ACCESS_SECRET: 'a'.repeat(32), JWT_REFRESH_SECRET: 'b'.repeat(32) };
    expect(envSchema.safeParse({ ...base, REQUEST_SECRET_KEY: 'c'.repeat(32) }).data?.REQUEST_SECRET_KEY).toBe('c'.repeat(32));
    expect(envSchema.safeParse({ ...base, REQUEST_SECRET_KEY: 'too-short' }).success).toBe(false);
  });
});

describe('QA P1: public share links expire after the request ends', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PublicRequestsController } = require('../src/requests/public-requests.controller');
  const token = 'a'.repeat(32);
  const hoursAgo = (hours: number) => new Date(Date.now() - hours * 3_600_000);
  const controllerFor = (row: Record<string, unknown>) => new PublicRequestsController({ serviceRequest: { findUnique: jest.fn().mockResolvedValue({ code: 'RA-1', status: RequestStatus.EN_ROUTE, completedAt: null, cancelledAt: null, ...row }) } } as any);

  it('works while the request is open and shortly after it ends', async () => {
    await expect(controllerFor({}).status(token)).resolves.toMatchObject({ code: 'RA-1' });
    await expect(controllerFor({ status: RequestStatus.COMPLETED, completedAt: hoursAgo(1) }).status(token)).resolves.toMatchObject({ code: 'RA-1' });
  });

  it.each([
    ['completed', { status: RequestStatus.COMPLETED, completedAt: hoursAgo(3) }],
    ['cancelled', { status: RequestStatus.CANCELLED, cancelledAt: hoursAgo(3) }],
  ])('is a 404 more than 2 hours after the request was %s', async (_label, row) => {
    await expect(controllerFor(row).status(token)).rejects.toMatchObject({ status: 404, response: expect.objectContaining({ code: 'SHARED_REQUEST_NOT_FOUND' }) });
  });
});

describe('QA S1/S2: provider availability while holding an offer or a job', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { ProvidersService } = require('../src/providers/providers.service');
  function harness(lockedRow: { current_request_id: string | null }, pendingOffer: { id: string } | null = null) {
    const tx: any = {
      $queryRaw: jest.fn().mockResolvedValue([lockedRow]),
      dispatchOffer: { findFirst: jest.fn().mockResolvedValue(pendingOffer) },
      providerProfile: { update: jest.fn(({ data }) => Promise.resolve({ userId: 'prov-1', ...data })) },
    };
    const prisma: any = {
      providerProfile: { findUnique: jest.fn().mockResolvedValue({ userId: 'prov-1', onboardingStatus: 'APPROVED', availability: ProviderAvailability.ONLINE, currentRequestId: lockedRow.current_request_id, services: [{ status: 'APPROVED' }], location: { receivedAt: new Date() } }) },
      serviceRequest: { findFirst: jest.fn().mockResolvedValue(null) },
      $transaction: jest.fn((callback) => callback(tx)),
    };
    const realtime: any = { emitProviderAvailability: jest.fn() };
    const dispatch: any = { respond: jest.fn().mockResolvedValue({ accepted: false }) };
    const service = new ProvidersService(prisma, {} as any, realtime, { commissionPolicy: jest.fn().mockResolvedValue({ blocked: false }) } as any, undefined, dispatch);
    return { tx, prisma, realtime, dispatch, service };
  }

  it.each([ProviderAvailability.OFFLINE, ProviderAvailability.UNAVAILABLE])('S1: refuses %s while the provider has a job', async (state) => {
    const { tx, service } = harness({ current_request_id: 'request-9' });
    await expect(service.setAvailability('prov-1', state)).rejects.toMatchObject({ status: 409, response: expect.objectContaining({ code: 'PROVIDER_HAS_ACTIVE_JOB' }) });
    expect(tx.providerProfile.update).not.toHaveBeenCalled();
  });

  it('S1: going offline with an offer waiting declines that offer, after the provider is already offline', async () => {
    const { tx, dispatch, service } = harness({ current_request_id: null }, { id: 'offer-7' });
    const result = await service.setAvailability('prov-1', ProviderAvailability.OFFLINE);
    expect(result.availability).toBe(ProviderAvailability.OFFLINE);
    expect(dispatch.respond).toHaveBeenCalledWith('prov-1', 'offer-7', false, expect.any(String));
    // OFFLINE is written first, so the decline's RESERVED→ONLINE release cannot put them back online.
    expect(tx.providerProfile.update.mock.invocationCallOrder[0]).toBeLessThan(dispatch.respond.mock.invocationCallOrder[0]);
  });

  it('S1: an offer that ran out meanwhile does not stop the provider going offline', async () => {
    const { dispatch, service } = harness({ current_request_id: null }, { id: 'offer-7' });
    dispatch.respond.mockRejectedValue(Object.assign(new Error('gone'), { response: { code: 'OFFER_NO_LONGER_AVAILABLE' } }));
    jest.spyOn((service as any).logger, 'warn').mockImplementation(() => undefined);
    await expect(service.setAvailability('prov-1', ProviderAvailability.OFFLINE)).resolves.toMatchObject({ availability: ProviderAvailability.OFFLINE });
  });

  it('S2: locks the provider row before reading pending offers and writing, so a reservation cannot be overwritten', async () => {
    const { tx, service } = harness({ current_request_id: null }, { id: 'offer-7' });
    const result = await service.setAvailability('prov-1', ProviderAvailability.ONLINE);
    expect(sqlOf(tx.$queryRaw.mock.calls[0])).toMatch(/FROM provider_profiles WHERE user_id=\?::uuid FOR UPDATE/);
    expect(tx.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(tx.dispatchOffer.findFirst.mock.invocationCallOrder[0]);
    expect(result.availability).toBe(ProviderAvailability.RESERVED);
  });
});

describe('QA M1: a phone clock that is off does not stop location', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { ProvidersService } = require('../src/providers/providers.service');
  function harness() {
    const tx: any = { $queryRaw: jest.fn().mockResolvedValue([{ recorded_at: new Date() }]), $executeRaw: jest.fn() };
    const prisma: any = { providerProfile: { findUnique: jest.fn().mockResolvedValue({ userId: 'prov-1', currentRequestId: null }) }, $transaction: jest.fn((callback) => callback(tx)) };
    return { tx, service: new ProvidersService(prisma, {} as any, { emitProviderLocation: jest.fn() } as any) };
  }
  const tenMinutes = 10 * 60_000;
  const point = (recordedAt: number) => ({ lat: 9.05, lng: 7.49, accuracy: 10, recordedAt: new Date(recordedAt).toISOString() });

  it('single update: a phone 10 minutes fast is corrected by the gap between its clock and the server, and told about it', async () => {
    const { tx, service } = harness();
    const phoneNow = Date.now() + tenMinutes;
    const result = await service.updateLocation('prov-1', { ...point(phoneNow - 2000), sentAt: new Date(phoneNow).toISOString() });
    const stored = tx.$queryRaw.mock.calls[0].find((value: unknown) => value instanceof Date) as Date;
    expect(Math.abs(stored.getTime() - (Date.now() - 2000))).toBeLessThan(1500);
    expect(result.clockSkewSeconds).toBeGreaterThanOrEqual(599);
  });

  it('batch: a phone 2 hours slow still gets its buffered points accepted', async () => {
    const { tx, service } = harness();
    const phoneNow = Date.now() - 2 * 3_600_000;
    await expect(service.updateLocationBatch('prov-1', [point(phoneNow - 60_000), point(phoneNow - 30_000)], new Date(phoneNow).toISOString())).resolves.toMatchObject({ success: true });
    expect(tx.$queryRaw).toHaveBeenCalled();
  });

  it('without sentAt (older apps) the server-time window still applies', async () => {
    const { service } = harness();
    await expect(service.updateLocation('prov-1', point(Date.now() + tenMinutes))).rejects.toMatchObject({ response: expect.objectContaining({ code: 'INVALID_LOCATION_TIME' }) });
  });

  it('a normal clock is left alone', async () => {
    const { tx, service } = harness();
    const recordedAt = Date.now() - 3000;
    const result = await service.updateLocation('prov-1', { ...point(recordedAt), sentAt: new Date().toISOString() });
    const stored = tx.$queryRaw.mock.calls[0].find((value: unknown) => value instanceof Date) as Date;
    expect(stored.getTime()).toBe(recordedAt);
    expect(result.clockSkewSeconds).toBeUndefined();
  });
});

describe('QA A8: signing out removes this phone\'s push token', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { AuthService } = require('../src/auth/auth.service');
  it('deletes only the signed-in user\'s copy of that token', async () => {
    const prisma: any = { deviceToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) } };
    const service = new AuthService(prisma, {} as any);
    await expect(service.unregisterDevice('user-1', 'ExponentPushToken[abc]')).resolves.toEqual({ success: true });
    expect(prisma.deviceToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1', token: 'ExponentPushToken[abc]' } });
  });

  it('sign-out with the push token removes it for the refresh token\'s owner, even with an expired access token', async () => {
    const prisma: any = {
      refreshToken: { findFirst: jest.fn().mockResolvedValue({ userId: 'user-1' }), updateMany: jest.fn() },
      deviceToken: { deleteMany: jest.fn().mockResolvedValue({ count: 1 }) },
    };
    await new AuthService(prisma, {} as any).logout('refresh-raw', 'ExponentPushToken[abc]');
    expect(prisma.deviceToken.deleteMany).toHaveBeenCalledWith({ where: { userId: 'user-1', token: 'ExponentPushToken[abc]' } });
    expect(prisma.refreshToken.updateMany).toHaveBeenCalled();
  });

  it('an unknown refresh token removes nothing', async () => {
    const prisma: any = { refreshToken: { findFirst: jest.fn().mockResolvedValue(null), updateMany: jest.fn() }, deviceToken: { deleteMany: jest.fn() } };
    await new AuthService(prisma, {} as any).logout('someone-elses-guess', 'ExponentPushToken[abc]');
    expect(prisma.deviceToken.deleteMany).not.toHaveBeenCalled();
  });

  it('a missing token is a harmless no-op', async () => {
    const prisma: any = { deviceToken: { deleteMany: jest.fn() } };
    await expect(new AuthService(prisma, {} as any).unregisterDevice('user-1', undefined)).resolves.toEqual({ success: true });
    expect(prisma.deviceToken.deleteMany).not.toHaveBeenCalled();
  });
});
