import { OfferStatus, ProviderAvailability, RequestStatus } from '@prisma/client';
import { DispatchService } from '../src/dispatch/dispatch.service';

/**
 * QA hardening pass (docs/qa/EDGE_CASE_CATALOG.md). Each test was written to fail against the
 * code before its fix; the IDs match the catalog.
 */
const sqlOf = (call: unknown[]) => (call[0] as TemplateStringsArray).join('?');

function dispatchHarness(maps?: unknown) {
  const tx: any = {
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn().mockResolvedValue(1),
    dispatchSettings: { findUnique: jest.fn().mockResolvedValue({ maxSearchDurationSeconds: 600, maxOffers: 5, staleLocationSeconds: 90, searchRadiusKm: 15, candidateShortlistSize: 5, offerTimeoutSeconds: 30 }) },
    dispatchOffer: {
      count: jest.fn().mockResolvedValue(0),
      create: jest.fn(({ data }) => Promise.resolve({ id: 'offer-new', ...data })),
      update: jest.fn(({ where, data }) => Promise.resolve({ id: where.id, ...data })),
      updateMany: jest.fn().mockResolvedValue({ count: 0 }),
      findMany: jest.fn().mockResolvedValue([]),
      findUnique: jest.fn().mockResolvedValue(null),
    },
    providerProfile: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn().mockResolvedValue({ count: 1 }) },
    serviceRequest: { update: jest.fn(({ where, data }) => Promise.resolve({ id: where.id, customerId: 'customer-1', ...data })) },
    requestEvent: { create: jest.fn() },
  };
  const prisma: any = { $transaction: jest.fn((callback) => callback(tx)), $queryRaw: jest.fn(), dispatchOffer: { findMany: jest.fn() } };
  const realtime: any = { emitRequestUpdated: jest.fn(), emitOfferExpired: jest.fn(), emitOfferCancelled: jest.fn(), emitOfferNew: jest.fn(), emitAdminAlert: jest.fn(), removeFromRequestRoom: jest.fn() };
  const notifications: any = { send: jest.fn().mockResolvedValue(undefined) };
  const service = new DispatchService(prisma, realtime, {} as any, notifications, maps as any);
  return { tx, prisma, realtime, notifications, service };
}

const uniqueViolation = () => Object.assign(new Error('Unique constraint failed on (request_id, provider_id, round)'), { code: 'P2002' });

describe('QA B1/B5: admin manual assignment', () => {
  it('B1: assigns a provider who already declined this round instead of failing on the unique offer key', async () => {
    const { tx, service } = dispatchHarness();
    tx.$queryRaw
      .mockResolvedValueOnce([{ status: RequestStatus.ESCALATED, service_type: 'FUEL', dispatch_round: 1 }])
      .mockResolvedValueOnce([{ user_id: 'provider-2' }]);
    tx.dispatchOffer.findUnique.mockResolvedValue({ id: 'offer-declined', status: OfferStatus.DECLINED });
    tx.dispatchOffer.create.mockRejectedValue(uniqueViolation()); // what PostgreSQL does when the row exists
    const assigned = await service.manualAssign('request-1', 'provider-2', 'admin-1');
    expect(assigned).toMatchObject({ status: RequestStatus.ASSIGNED, providerId: 'provider-2', currentOfferId: 'offer-declined' });
    expect(tx.dispatchOffer.update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 'offer-declined' }, data: expect.objectContaining({ status: OfferStatus.ACCEPTED }) }));
    expect(tx.providerProfile.update).toHaveBeenCalledWith({ where: { userId: 'provider-2' }, data: { availability: ProviderAvailability.BUSY, currentRequestId: 'request-1' } });
  });

  it('B1: still creates a fresh accepted offer for a provider with no offer this round', async () => {
    const { tx, service } = dispatchHarness();
    tx.$queryRaw
      .mockResolvedValueOnce([{ status: RequestStatus.SEARCHING, service_type: 'FUEL', dispatch_round: 2 }])
      .mockResolvedValueOnce([{ user_id: 'provider-2' }]);
    await service.manualAssign('request-1', 'provider-2', 'admin-1');
    expect(tx.dispatchOffer.create).toHaveBeenCalledWith({ data: expect.objectContaining({ requestId: 'request-1', providerId: 'provider-2', round: 2, status: OfferStatus.ACCEPTED }) });
  });

  it('B1: lets Ops assign the provider who is currently holding this request\'s offer', async () => {
    const { tx, service } = dispatchHarness();
    tx.$queryRaw
      .mockResolvedValueOnce([{ status: RequestStatus.SEARCHING, service_type: 'FUEL', dispatch_round: 1 }])
      .mockResolvedValueOnce([{ user_id: 'provider-2' }]);
    await service.manualAssign('request-1', 'provider-2', 'admin-1');
    const eligibilitySql = sqlOf(tx.$queryRaw.mock.calls[1]);
    expect(eligibilitySql).toMatch(/pp\.availability='RESERVED' AND EXISTS \(SELECT 1 FROM dispatch_offers/);
  });

  it('B5: releases the provider whose pending offer the assignment cancels, and tells their app', async () => {
    const { tx, realtime, service } = dispatchHarness();
    tx.$queryRaw
      .mockResolvedValueOnce([{ status: RequestStatus.SEARCHING, service_type: 'FUEL', dispatch_round: 1 }])
      .mockResolvedValueOnce([{ user_id: 'provider-2' }]);
    tx.dispatchOffer.findMany.mockResolvedValue([{ id: 'offer-pending', providerId: 'provider-3' }]);
    tx.dispatchOffer.updateMany.mockResolvedValue({ count: 1 });
    await service.manualAssign('request-1', 'provider-2', 'admin-1');
    expect(tx.providerProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'provider-3', availability: ProviderAvailability.RESERVED }, data: { availability: ProviderAvailability.ONLINE } });
    expect(realtime.emitOfferCancelled).toHaveBeenCalledWith('provider-3', 'offer-pending');
  });
});

describe('QA B2: a provider is never offered their own customer request', () => {
  it('excludes the requesting customer from dispatch candidates and from the eligibility recount', async () => {
    const { tx, service } = dispatchHarness();
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'request-1', status: RequestStatus.SEARCHING, service_type: 'FUEL', offers_made_count: 0, search_started_at: new Date(), dispatch_round: 1 }])
      .mockResolvedValueOnce([])
      .mockResolvedValueOnce([{ count: 0n }]);
    await service.dispatchNext('request-1');
    expect(sqlOf(tx.$queryRaw.mock.calls[1])).toContain('pp.user_id <> sr.customer_id');
    expect(sqlOf(tx.$queryRaw.mock.calls[2])).toContain('pp.user_id <> sr.customer_id');
  });

  it('excludes the requesting customer from the manual-assignment list and from manual assignment', async () => {
    const { tx, prisma, service } = dispatchHarness();
    prisma.$queryRaw.mockResolvedValue([]);
    await service.eligibleProviders('request-1');
    expect(sqlOf(prisma.$queryRaw.mock.calls[0])).toContain('pp.user_id <> sr.customer_id');
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.ESCALATED, service_type: 'FUEL', dispatch_round: 1, customer_id: 'provider-2' }]).mockResolvedValueOnce([]);
    await expect(service.manualAssign('request-1', 'provider-2', 'admin-1')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'PROVIDER_NOT_ELIGIBLE' }) });
    expect(sqlOf(tx.$queryRaw.mock.calls[1])).toContain('<> sr.customer_id');
  });
});

describe('QA B2/B3: provider availability toggle', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { ProvidersService } = require('../src/providers/providers.service');
  const approvedProfile = (extra: Record<string, unknown> = {}) => ({
    userId: 'prov-1', onboardingStatus: 'APPROVED', availability: ProviderAvailability.OFFLINE, currentRequestId: null,
    services: [{ serviceType: 'FUEL', status: 'APPROVED' }], location: { receivedAt: new Date() }, ...extra,
  });
  function providersHarness(profile: Record<string, unknown>) {
    const prisma: any = {
      providerProfile: { findUnique: jest.fn().mockResolvedValue(profile), update: jest.fn(({ data }) => Promise.resolve({ userId: 'prov-1', ...data })) },
      serviceRequest: { findFirst: jest.fn().mockResolvedValue(null) },
      // The write runs in a transaction that locks the provider row first (round 2, S2).
      $queryRaw: jest.fn().mockResolvedValue([{ current_request_id: null }]),
      dispatchOffer: { findFirst: jest.fn().mockResolvedValue(null) },
    };
    prisma.$transaction = jest.fn((callback) => callback(prisma));
    const realtime: any = { emitProviderAvailability: jest.fn() };
    const wallet: any = { commissionPolicy: jest.fn().mockResolvedValue({ blocked: false }) };
    return { prisma, realtime, service: new ProvidersService(prisma, {} as any, realtime, wallet) };
  }

  it('B2: refuses to go online while the provider has their own open customer request', async () => {
    const { prisma, service } = providersHarness(approvedProfile());
    prisma.serviceRequest.findFirst.mockResolvedValue({ id: 'request-own', code: 'RA-1' });
    await expect(service.setAvailability('prov-1', ProviderAvailability.ONLINE)).rejects.toMatchObject({ response: expect.objectContaining({ code: 'PROVIDER_HAS_OPEN_CUSTOMER_REQUEST' }) });
    expect(prisma.serviceRequest.findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ customerId: 'prov-1' }) }));
    expect(prisma.providerProfile.update).not.toHaveBeenCalled();
  });

  it('B3: going online (or un-pausing) while an offer is pending keeps the provider RESERVED', async () => {
    const { prisma, realtime, service } = providersHarness(approvedProfile({ availability: ProviderAvailability.UNAVAILABLE }));
    prisma.dispatchOffer.findFirst.mockResolvedValue({ id: 'offer-1' });
    const result = await service.setAvailability('prov-1', ProviderAvailability.ONLINE);
    expect(prisma.providerProfile.update).toHaveBeenCalledWith({ where: { userId: 'prov-1' }, data: { availability: ProviderAvailability.RESERVED, autoOfflineAt: null } });
    expect(result.availability).toBe(ProviderAvailability.RESERVED);
    expect(realtime.emitProviderAvailability).toHaveBeenCalledWith('prov-1', ProviderAvailability.RESERVED);
  });

  it('B3: with no pending offer the provider simply goes ONLINE', async () => {
    const { prisma, service } = providersHarness(approvedProfile());
    await service.setAvailability('prov-1', ProviderAvailability.ONLINE);
    expect(prisma.providerProfile.update).toHaveBeenCalledWith({ where: { userId: 'prov-1' }, data: { availability: ProviderAvailability.ONLINE, autoOfflineAt: null } });
  });
});

describe('QA B4: an inline matching failure never undoes the caller\'s committed action', () => {
  it('a decline that committed still succeeds when the next matching attempt throws', async () => {
    const { tx, service } = dispatchHarness();
    jest.spyOn(service, 'dispatchNext').mockRejectedValue(new Error('Google Routes socket hang up'));
    (service as any).nextQueue = { add: jest.fn().mockResolvedValue(undefined) };
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'offer-1', request_id: 'request-1', provider_id: 'provider-1', status: OfferStatus.PENDING, expires_at: new Date(Date.now() + 20_000), eta_seconds_at_offer: 300 }])
      .mockResolvedValueOnce([{ status: RequestStatus.SEARCHING }]);
    tx.providerProfile.findUnique.mockResolvedValue({ currentRequestId: null });
    tx.serviceRequest.update.mockResolvedValue({ offersMadeCount: 1 });
    await expect(service.respond('provider-1', 'offer-1', false, 'Too far')).resolves.toMatchObject({ accepted: false, requestId: 'request-1' });
    expect((service as any).nextQueue.add).toHaveBeenCalled(); // the durable job still carries the retry
  });

  it('starting a new request does not fail the customer\'s create when matching throws', async () => {
    const { tx, service } = dispatchHarness();
    jest.spyOn(service, 'dispatchNext').mockRejectedValue(Object.assign(new Error('unique'), { code: 'P2002' }));
    tx.serviceRequest.updateMany = jest.fn().mockResolvedValue({ count: 1 });
    await expect(service.start('request-1')).resolves.toBeUndefined();
  });
});

describe('QA E1: pickup PIN guesses are limited', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { protectPickupPin } = require('../src/requests/pickup-pin');
  function pinHarness(failuresSoFar: number) {
    const harness = dispatchHarness();
    const { hash } = protectPickupPin('4821');
    harness.prisma.serviceRequest = { findFirst: jest.fn().mockResolvedValue({ id: 'request-1', providerId: 'provider-1', customerId: 'customer-1', pickupPinHash: hash, status: RequestStatus.EN_ROUTE }) };
    harness.tx.$queryRaw.mockResolvedValue([{ id: 'request-1' }]);
    harness.tx.requestEvent.count = jest.fn().mockResolvedValue(failuresSoFar);
    const states: any = { transition: jest.fn().mockResolvedValue({ id: 'request-1', customerId: 'customer-1', status: RequestStatus.ARRIVED }) };
    (harness.service as any).states = states;
    return { ...harness, states };
  }

  it('records each wrong PIN and refuses further guesses after 5 in 15 minutes', async () => {
    const wrong = pinHarness(0);
    await expect(wrong.service.updateJobStatus('provider-1', 'request-1', RequestStatus.ARRIVED, '0000')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'INVALID_PICKUP_PIN' }) });
    expect(wrong.tx.requestEvent.create).toHaveBeenCalledWith({ data: expect.objectContaining({ requestId: 'request-1', type: 'PICKUP_PIN_FAILED', actorType: 'PROVIDER', actorId: 'provider-1' }) });

    const locked = pinHarness(5);
    await expect(locked.service.updateJobStatus('provider-1', 'request-1', RequestStatus.ARRIVED, '4821')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'PICKUP_PIN_LOCKED' }) });
    expect(locked.states.transition).not.toHaveBeenCalled();
  });

  it('alerts Operations when the fifth wrong PIN locks the handoff', async () => {
    const fifth = pinHarness(4);
    await expect(fifth.service.updateJobStatus('provider-1', 'request-1', RequestStatus.ARRIVED, '0000')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'PICKUP_PIN_LOCKED' }) });
    expect(fifth.realtime.emitAdminAlert).toHaveBeenCalledWith('PICKUP_PIN_LOCKED', 'request-1', expect.any(String));
  });

  it('the right PIN within the limit still marks the provider arrived', async () => {
    const right = pinHarness(2);
    await right.service.updateJobStatus('provider-1', 'request-1', RequestStatus.ARRIVED, '4821');
    expect(right.states.transition).toHaveBeenCalledWith('request-1', RequestStatus.ARRIVED, { type: 'PROVIDER', id: 'provider-1' }, {}, { pickupVerifiedAt: expect.any(Date) });
  });
});

describe('QA D1/D4: realtime payloads and rooms', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RealtimeGateway } = require('../src/realtime/realtime.gateway');
  function gatewayHarness() {
    const emit = jest.fn();
    const socketsLeave = jest.fn();
    const chain: any = { to: jest.fn(() => chain), emit };
    const gateway = new RealtimeGateway({} as any);
    gateway.server = { to: jest.fn(() => chain), in: jest.fn(() => ({ socketsLeave, disconnectSockets: jest.fn() })) };
    return { gateway, emit, socketsLeave };
  }

  it('D1: request.updated never carries the pickup PIN verifier, its encrypted value or the share token', () => {
    const { gateway, emit } = gatewayHarness();
    gateway.emitRequestUpdated('request-1', { id: 'request-1', status: 'ARRIVED', pickupPinHash: 'abc', pickupPinEncrypted: 'def', shareToken: 'tok', priceKobo: 1_200_000n });
    const payload = emit.mock.calls[0][1];
    expect(payload).toEqual({ id: 'request-1', status: 'ARRIVED', priceKobo: 1200000 });
  });

  it('D4: a provider who returns a job is removed from that request room', async () => {
    const { gateway, socketsLeave } = gatewayHarness();
    gateway.removeFromRequestRoom('provider-1', 'request-1');
    expect(gateway.server.in).toHaveBeenCalledWith('user:provider-1');
    expect(socketsLeave).toHaveBeenCalledWith('request:request-1');

    const { tx, realtime, service } = dispatchHarness();
    jest.spyOn(service as any, 'triggerNext').mockResolvedValue(undefined);
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.EN_ROUTE, provider_id: 'provider-1', customer_id: 'customer-1', offers_made_count: 1 }]);
    await service.cancelAcceptedJob('provider-1', 'request-1', 'Flat tyre');
    expect(realtime.removeFromRequestRoom).toHaveBeenCalledWith('provider-1', 'request-1');
  });
});

describe('QA D2: the customer sees the responder phone only while the job is active', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { RequestsService } = require('../src/requests/requests.service');
  const row = (status: RequestStatus) => ({ id: 'request-1', status, customerId: 'customer-1', pickupPinEncrypted: null, provider: { fullName: 'Ada', phone: '+2348030000000' } });
  function requestsHarness(rows: unknown[]) {
    const prisma: any = { serviceRequest: { findFirst: jest.fn().mockResolvedValue(rows[0]), findMany: jest.fn().mockResolvedValue(rows) }, $queryRaw: jest.fn().mockResolvedValue([]) };
    return new RequestsService(prisma, {} as any, {} as any, {} as any);
  }

  it.each([RequestStatus.ASSIGNED, RequestStatus.EN_ROUTE, RequestStatus.ARRIVED, RequestStatus.IN_PROGRESS])('keeps the phone while %s', async (status) => {
    const request = await requestsHarness([row(status)]).getOwned('customer-1', 'request-1');
    expect(request.provider.phone).toBe('+2348030000000');
  });

  it.each([RequestStatus.COMPLETED, RequestStatus.CANCELLED])('drops the phone once %s (detail and history)', async (status) => {
    const service = requestsHarness([row(status)]);
    expect((await service.getOwned('customer-1', 'request-1')).provider).toEqual({ fullName: 'Ada', phone: null });
    expect((await service.listOwned('customer-1'))[0].provider.phone).toBeNull();
  });
});

describe('QA E5: database input errors are client errors, not 500s', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { HttpExceptionFilter } = require('../src/common/filters/http-exception.filter');
  const respond = (exception: unknown) => {
    const json = jest.fn();
    const status = jest.fn(() => ({ json }));
    const host: any = { switchToHttp: () => ({ getResponse: () => ({ status }), getRequest: () => ({ method: 'GET', url: '/v1/requests/not-a-uuid' }) }) };
    new HttpExceptionFilter().catch(exception, host);
    return { status: (status.mock.calls[0] as unknown[])[0], body: json.mock.calls[0][0] };
  };
  const prismaError = (code: string, meta?: Record<string, unknown>) => Object.assign(new Error(`Prisma ${code}`), { name: 'PrismaClientKnownRequestError', code, meta, clientVersion: '5' });

  it('a malformed id in a raw ::uuid cast is a 404', () => {
    const result = respond(prismaError('P2010', { code: '22P02', message: 'ERROR: invalid input syntax for type uuid: "not-a-uuid"' }));
    expect(result.status).toBe(404);
    expect(result.body.code).toBe('RESOURCE_NOT_FOUND');
  });

  it('a malformed id in a Prisma query on a uuid column is a 404', () => {
    expect(respond(prismaError('P2023', { message: 'Error creating UUID, invalid character' })).status).toBe(404);
  });

  it('a record that vanished before an update is a 404 and a duplicate key is a 409', () => {
    expect(respond(prismaError('P2025')).status).toBe(404);
    expect(respond(prismaError('P2002', { target: ['token'] })).body).toMatchObject({ code: 'CONFLICT' });
  });

  it('other unexpected errors stay 500 without leaking their message', () => {
    const result = respond(new Error('connection terminated: password=hunter2'));
    expect(result.status).toBe(500);
    expect(result.body.message).toBe('An unexpected error occurred');
  });
});

describe('QA C5: a signed but malformed Paystack webhook is a 400', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { PaymentsService } = require('../src/payments/payments.service');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { createHmac } = require('crypto');
  it('rejects unparseable JSON with INVALID_WEBHOOK_PAYLOAD and records nothing', async () => {
    process.env.PAYSTACK_WEBHOOK_SECRET = 'test-secret';
    const prisma: any = { webhookEvent: { create: jest.fn() } };
    const service = new PaymentsService(prisma, {} as any);
    const body = Buffer.from('{"event":"charge.success",');
    const signature = createHmac('sha512', 'test-secret').update(body).digest('hex');
    await expect(service.handlePaystack(body, signature)).rejects.toMatchObject({ status: 400, response: expect.objectContaining({ code: 'INVALID_WEBHOOK_PAYLOAD' }) });
    expect(prisma.webhookEvent.create).not.toHaveBeenCalled();
    delete process.env.PAYSTACK_WEBHOOK_SECRET;
  });
});
