import { ConflictException } from '@nestjs/common';
import { OfferStatus, ProviderAvailability, RequestStatus } from '@prisma/client';
import { DispatchService } from '../src/dispatch/dispatch.service';

describe('DispatchService offer responses', () => {
  const tx: any = {
    $queryRaw: jest.fn(),
    $executeRaw: jest.fn(),
    dispatchOffer: { update: jest.fn() },
    providerProfile: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn() },
    serviceRequest: { update: jest.fn() },
    requestEvent: { create: jest.fn() },
  };
  const prisma: any = {
    $transaction: jest.fn((callback) => callback(tx)),
    $queryRaw: jest.fn(),
    dispatchOffer: { findMany: jest.fn() },
  };
  const realtime: any = { emitRequestUpdated: jest.fn(), emitOfferExpired: jest.fn(), removeFromRequestRoom: jest.fn() };
  const notifications: any = { send: jest.fn() };
  let service: DispatchService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new DispatchService(prisma, realtime, {} as any, notifications);
    jest.spyOn(service, 'dispatchNext').mockResolvedValue(undefined);
  });

  it('runs immediate matching in-process as well as queuing the durable job', async () => {
    const add = jest.fn().mockResolvedValue(undefined);
    (service as any).nextQueue = { add };

    await (service as any).triggerNext('request-1', 0);

    expect(add).toHaveBeenCalledWith(
      'dispatch:next',
      { requestId: 'request-1' },
      expect.objectContaining({ jobId: 'dispatch-next-request-1-0' }),
    );
    expect(service.dispatchNext).toHaveBeenCalledWith('request-1');
  });

  it('still runs immediate matching when Redis enqueue fails', async () => {
    (service as any).nextQueue = { add: jest.fn().mockRejectedValue(new Error('redis unavailable')) };

    await expect((service as any).triggerNext('request-1', 0)).resolves.toBeUndefined();

    expect(service.dispatchNext).toHaveBeenCalledWith('request-1');
  });

  it('scopes pending offers to the authenticated provider', async () => {
    prisma.dispatchOffer.findMany.mockResolvedValue([]);
    prisma.$queryRaw.mockResolvedValue([{ now: new Date('2026-11-20T12:00:00.000Z') }]);
    await service.pendingOffers('provider-1');
    expect(prisma.dispatchOffer.findMany).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({ providerId: 'provider-1', status: OfferStatus.PENDING }) }));
  });

  it('queues scheduled dispatch with a stable idempotent job id', async () => {
    const add = jest.fn();
    (service as any).nextQueue = { add };
    const scheduledFor = new Date(Date.now() + 3_600_000);
    await service.schedule('request-1', scheduledFor);
    expect(add).toHaveBeenCalledWith('dispatch:start', { requestId: 'request-1' }, expect.objectContaining({ jobId: 'dispatch-start-request-1', delay: expect.any(Number) }));
  });

  it('rejects an offer owned by another provider as unavailable', async () => {
    tx.$queryRaw.mockResolvedValueOnce([]);
    await expect(service.respond('provider-2', 'offer-1', true)).rejects.toThrow(ConflictException);
    expect(tx.serviceRequest.update).not.toHaveBeenCalled();
  });

  it('rejects a server-expired offer even before the expiry worker runs', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: 'offer-1', request_id: 'request-1', provider_id: 'provider-1', status: OfferStatus.PENDING, expires_at: new Date(Date.now() - 1000) }]);
    await expect(service.respond('provider-1', 'offer-1', true)).rejects.toThrow(ConflictException);
  });

  it('accepts atomically and makes the provider busy', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'offer-1', request_id: 'request-1', provider_id: 'provider-1', status: OfferStatus.PENDING, expires_at: new Date(Date.now() + 30_000), eta_seconds_at_offer: 420 }])
      .mockResolvedValueOnce([{ status: RequestStatus.SEARCHING }]);
    tx.providerProfile.findUnique.mockResolvedValue({ currentRequestId: null });
    tx.serviceRequest.update.mockResolvedValue({ id: 'request-1', customerId: 'customer-1', status: RequestStatus.ASSIGNED });
    const result = await service.respond('provider-1', 'offer-1', true);
    expect(result.accepted).toBe(true);
    expect(tx.serviceRequest.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ etaSeconds: 420 }) }));
    expect(tx.providerProfile.update).toHaveBeenCalledWith({ where: { userId: 'provider-1' }, data: { availability: ProviderAvailability.BUSY, currentRequestId: 'request-1' } });
    expect(notifications.send).toHaveBeenCalledWith('customer-1', expect.objectContaining({ title: 'Provider assigned' }));
  });

  it('declines atomically and releases the reserved provider', async () => {
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'offer-1', request_id: 'request-1', provider_id: 'provider-1', status: OfferStatus.PENDING, expires_at: new Date(Date.now() + 30_000) }])
      .mockResolvedValueOnce([{ status: RequestStatus.SEARCHING }]);
    tx.providerProfile.findUnique.mockResolvedValue({ currentRequestId: null });
    tx.serviceRequest.update.mockResolvedValue({ id: 'request-1', offersMadeCount: 1 });
    const result = await service.respond('provider-1', 'offer-1', false, 'Too far');
    expect(result.accepted).toBe(false);
    expect(tx.providerProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'provider-1', availability: ProviderAvailability.RESERVED }, data: { availability: ProviderAvailability.ONLINE } });
  });

  it('expires a pending offer and releases its reservation', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ id: 'offer-1', request_id: 'request-1', provider_id: 'provider-1', status: OfferStatus.PENDING }]);
    tx.serviceRequest.update.mockResolvedValue({ offersMadeCount: 1 });
    await service.expireOffer('offer-1');
    expect(tx.dispatchOffer.update).toHaveBeenCalledWith({ where: { id: 'offer-1' }, data: { status: OfferStatus.EXPIRED, respondedAt: expect.any(Date) } });
    expect(tx.providerProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'provider-1', availability: ProviderAvailability.RESERVED }, data: { availability: ProviderAvailability.ONLINE } });
    expect(realtime.emitOfferExpired).toHaveBeenCalledWith('provider-1', 'offer-1');
  });

  it('returns a provider-cancelled active job to searching', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.EN_ROUTE, provider_id: 'provider-1', customer_id: 'customer-1', offers_made_count: 2 }]);
    const result = await service.cancelAcceptedJob('provider-1', 'request-1', 'Vehicle issue');
    expect(result.status).toBe(RequestStatus.SEARCHING);
    expect(tx.providerProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'provider-1', currentRequestId: 'request-1' }, data: { currentRequestId: null, availability: ProviderAvailability.ONLINE } });
    expect(tx.requestEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'CANCELLED', actorType: 'PROVIDER' }) }));
  });

  it('restarts the search window when a provider returns a long-running job', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.EN_ROUTE, provider_id: 'provider-1', customer_id: 'customer-1', offers_made_count: 5 }]);
    const trigger = jest.spyOn(service as any, 'triggerNext').mockResolvedValue(undefined);
    await service.cancelAcceptedJob('provider-1', 'request-1', 'Breakdown');
    const sql = (tx.$executeRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
    expect(sql).toContain('search_started_at=now()');
    expect(sql).toContain('offers_made_count=0');
    expect(trigger).toHaveBeenCalledWith('request-1', 0);
    expect(notifications.send).toHaveBeenCalledWith('customer-1', expect.objectContaining({ title: 'Finding another responder' }));
  });

  it('escalates instead of retrying when the only nearby provider already had this round\'s offer', async () => {
    (service.dispatchNext as jest.Mock).mockRestore();
    const enqueue = jest.spyOn(service as any, 'enqueueNext').mockResolvedValue(undefined);
    realtime.emitAdminAlert = jest.fn();
    tx.dispatchSettings = { findUnique: jest.fn().mockResolvedValue({ maxSearchDurationSeconds: 600, maxOffers: 5, staleLocationSeconds: 90, searchRadiusKm: 15, candidateShortlistSize: 5, offerTimeoutSeconds: 30 }) };
    tx.dispatchOffer.count = jest.fn().mockResolvedValue(0);
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'request-1', status: RequestStatus.SEARCHING, service_type: 'FUEL', offers_made_count: 1, search_started_at: new Date(), dispatch_round: 1 }])
      .mockResolvedValueOnce([]) // candidates: the provider who let the offer expire is excluded for this round
      .mockResolvedValueOnce([{ count: 0n }]); // eligibility check applies the same exclusion
    tx.serviceRequest.update.mockResolvedValueOnce({ id: 'request-1', customerId: 'customer-1' });
    await service.dispatchNext('request-1');
    expect(notifications.send).toHaveBeenCalledWith('customer-1', expect.objectContaining({ title: 'No responder accepted your request', data: expect.objectContaining({ type: 'REQUEST_NO_PROVIDER' }) }));
    const eligibilitySql = (tx.$queryRaw.mock.calls[2][0] as TemplateStringsArray).join('?');
    expect(eligibilitySql).toContain('NOT EXISTS (SELECT 1 FROM dispatch_offers o WHERE o.request_id=sr.id AND o.provider_id=pp.user_id AND o.round=');
    expect(tx.serviceRequest.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: RequestStatus.ESCALATED }) }));
    expect(tx.requestEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'ESCALATED', payload: { reason: 'NO_ELIGIBLE_PROVIDER' } }) }));
    expect(enqueue).not.toHaveBeenCalled();
  });

  it('offers the provider with the shortest road ETA, not the shortest straight line', async () => {
    (service.dispatchNext as jest.Mock).mockRestore();
    const maps = { drivingEtas: jest.fn().mockResolvedValue([900, 300]) };
    service = new DispatchService(prisma, realtime, {} as any, notifications, maps as any);
    tx.dispatchSettings = { findUnique: jest.fn().mockResolvedValue({ maxSearchDurationSeconds: 600, maxOffers: 5, staleLocationSeconds: 90, searchRadiusKm: 15, candidateShortlistSize: 5, offerTimeoutSeconds: 30 }) };
    tx.dispatchOffer.count = jest.fn().mockResolvedValue(0);
    tx.dispatchOffer.create = jest.fn(({ data }) => Promise.resolve({ id: 'offer-9', ...data }));
    tx.providerProfile.updateMany.mockResolvedValue({ count: 1 });
    const pickup = { pickup_lat: 9.07, pickup_lng: 7.48 };
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'request-1', status: RequestStatus.SEARCHING, service_type: 'FUEL', offers_made_count: 0, search_started_at: new Date(), dispatch_round: 1 }])
      .mockResolvedValueOnce([
        { user_id: 'near-but-across-river', dist_m: 1000, completed_jobs: 0, lat: 9.06, lng: 7.47, ...pickup },
        { user_id: 'farther-but-on-the-road', dist_m: 2000, completed_jobs: 0, lat: 9.09, lng: 7.49, ...pickup },
      ]);
    realtime.emitOfferNew = jest.fn();
    await service.dispatchNext('request-1');
    expect(maps.drivingEtas).toHaveBeenCalledWith([{ lat: 9.06, lng: 7.47 }, { lat: 9.09, lng: 7.49 }], { lat: 9.07, lng: 7.48 });
    expect(tx.dispatchOffer.create).toHaveBeenCalledWith({ data: expect.objectContaining({ providerId: 'farther-but-on-the-road', etaSecondsAtOffer: 300 }) });
  });

  it('asks a provider with a fresh location before a closer one whose phone went quiet', async () => {
    (service.dispatchNext as jest.Mock).mockRestore();
    tx.dispatchSettings = { findUnique: jest.fn().mockResolvedValue({ maxSearchDurationSeconds: 600, maxOffers: 5, staleLocationSeconds: 90, searchRadiusKm: 15, candidateShortlistSize: 5, offerTimeoutSeconds: 30 }) };
    tx.dispatchOffer.count = jest.fn().mockResolvedValue(0);
    tx.dispatchOffer.create = jest.fn(({ data }) => Promise.resolve({ id: 'offer-11', ...data }));
    tx.providerProfile.updateMany.mockResolvedValue({ count: 1 });
    const pickup = { pickup_lat: 9.07, pickup_lng: 7.48 };
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'request-1', status: RequestStatus.SEARCHING, service_type: 'FUEL', offers_made_count: 0, search_started_at: new Date(), dispatch_round: 1 }])
      .mockResolvedValueOnce([
        { user_id: 'quiet-and-close', dist_m: 500, completed_jobs: 0, lat: 9.07, lng: 7.47, quiet: true, ...pickup },
        { user_id: 'fresh-and-farther', dist_m: 5000, completed_jobs: 0, lat: 9.1, lng: 7.5, quiet: false, ...pickup },
      ]);
    realtime.emitOfferNew = jest.fn();
    await service.dispatchNext('request-1');
    expect(tx.dispatchOffer.create).toHaveBeenCalledWith({ data: expect.objectContaining({ providerId: 'fresh-and-farther' }) });
  });

  it('tells a provider when 4 hours without a location takes them offline', async () => {
    prisma.serviceRequest = { findMany: jest.fn().mockResolvedValue([]) };
    prisma.dispatchOffer.findMany.mockResolvedValue([]);
    prisma.$executeRaw = jest.fn().mockResolvedValue(0);
    prisma.$queryRaw.mockResolvedValueOnce([{ user_id: 'provider-1' }]);
    realtime.emitProviderAvailability = jest.fn();
    notifications.send.mockResolvedValue(undefined);
    await service.sweep();
    expect(prisma.$queryRaw.mock.calls.at(-1)).toContain(4 * 60 * 60);
    expect(realtime.emitProviderAvailability).toHaveBeenCalledWith('provider-1', ProviderAvailability.OFFLINE);
    expect(notifications.send).toHaveBeenCalledWith('provider-1', expect.objectContaining({ title: 'You are offline', priority: 'high' }));
  });

  it('falls back to the straight-line ETA for providers Google Routes cannot answer', async () => {
    (service.dispatchNext as jest.Mock).mockRestore();
    const maps = { drivingEtas: jest.fn().mockResolvedValue([null]) };
    service = new DispatchService(prisma, realtime, {} as any, notifications, maps as any);
    tx.dispatchOffer.create = jest.fn(({ data }) => Promise.resolve({ id: 'offer-10', ...data }));
    tx.providerProfile.updateMany.mockResolvedValue({ count: 1 });
    tx.$queryRaw
      .mockResolvedValueOnce([{ id: 'request-1', status: RequestStatus.SEARCHING, service_type: 'FUEL', offers_made_count: 0, search_started_at: new Date(), dispatch_round: 1 }])
      .mockResolvedValueOnce([{ user_id: 'provider-1', dist_m: 4150, completed_jobs: 0, lat: 9.06, lng: 7.47, pickup_lat: 9.07, pickup_lng: 7.48 }]);
    await service.dispatchNext('request-1');
    expect(tx.dispatchOffer.create).toHaveBeenCalledWith({ data: expect.objectContaining({ providerId: 'provider-1', etaSecondsAtOffer: 500 }) });
  });

  it('includes the pickup coordinates on pending offers', async () => {
    prisma.dispatchOffer.findMany.mockResolvedValue([{ id: 'offer-1', requestId: 'request-1', request: { serviceType: 'FUEL', priceKobo: 1_000_000n, priceBreakdown: {}, commissionBps: 1500 } }]);
    prisma.$queryRaw
      .mockResolvedValueOnce([{ now: new Date('2026-11-20T12:00:00.000Z') }])
      .mockResolvedValueOnce([{ id: 'request-1', pickup_lat: 9.07, pickup_lng: 7.48 }]);
    const [offer] = await service.pendingOffers('provider-1');
    expect(offer.request).toMatchObject({ pickupLat: 9.07, pickupLng: 7.48 });
  });

  it('increments the dispatch round when an admin re-dispatches', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.ESCALATED, dispatch_round: 1 }]);
    const result = await service.redispatch('request-1', 'admin-1');
    expect(result).toMatchObject({ status: RequestStatus.SEARCHING, dispatchRound: 2 });
    expect(tx.requestEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'ADMIN_ACTION', payload: { action: 'REDISPATCH', round: 2 } }) }));
  });

  it('lets the customer search again on their own escalated request', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.ESCALATED, dispatch_round: 1, customer_id: 'customer-1' }]);
    const result = await service.redispatch('request-1', 'customer-1', 'CUSTOMER');
    expect(result).toMatchObject({ status: RequestStatus.SEARCHING, dispatchRound: 2 });
    expect(tx.requestEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'SEARCH_AGAIN', actorType: 'CUSTOMER', actorId: 'customer-1' }) }));
  });

  it("does not let a customer search again on someone else's request", async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.ESCALATED, dispatch_round: 1, customer_id: 'customer-2' }]);
    await expect(service.redispatch('request-1', 'customer-1', 'CUSTOMER')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'REQUEST_NOT_FOUND' }) });
  });

  it('refuses search again once the request is no longer waiting', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.ASSIGNED, dispatch_round: 1, customer_id: 'customer-1' }]);
    await expect(service.redispatch('request-1', 'customer-1', 'CUSTOMER')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'REQUEST_NOT_ESCALATED' }) });
  });

  it('allows the assigned provider to rate a completed customer once', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.COMPLETED, provider_id: 'provider-1', rating_provider_to_customer: null }]);
    tx.serviceRequest.update.mockResolvedValue({ id: 'request-1', providerRatingToCustomer: 5 });
    await service.rateCustomer('provider-1', 'request-1', 5, 'Clear handoff');
    expect(tx.serviceRequest.update).toHaveBeenCalledWith({ where: { id: 'request-1' }, data: { providerRatingToCustomer: 5, providerReviewText: 'Clear handoff' } });
    expect(tx.requestEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'CUSTOMER_RATED', actorId: 'provider-1' }) }));
  });

  it('rejects a customer rating from a provider who did not own the job', async () => {
    tx.$queryRaw.mockResolvedValueOnce([{ status: RequestStatus.COMPLETED, provider_id: 'provider-2', rating_provider_to_customer: null }]);
    await expect(service.rateCustomer('provider-1', 'request-1', 5)).rejects.toThrow(ConflictException);
  });
});
