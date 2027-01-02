import { ConflictException, Injectable, Logger, NotFoundException, OnModuleDestroy, OnModuleInit, Optional } from '@nestjs/common';
import { OfferStatus, Prisma, ProviderAvailability, RequestStatus, ServiceType } from '@prisma/client';
import { Queue, Worker } from 'bullmq';
import IORedis from 'ioredis';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { RequestStateService } from '../requests/request-state.service';
import { NotificationsService } from '../notifications/notifications.service';
import { fuelCostKobo, lockedCommercialSplit, responderEarningKobo } from '../pricing/commercial-split';
import { WalletService } from '../wallet/wallet.service';
import { verifyPickupPin } from '../requests/pickup-pin';
import { MapsService } from '../maps/maps.service';

type LockedRequest = { id: string; status: RequestStatus; service_type: ServiceType; offers_made_count: number; search_started_at: Date; dispatch_round: number };
type Candidate = { user_id: string; dist_m: number; completed_jobs: number; lat: number; lng: number; pickup_lat: number; pickup_lng: number; quiet?: boolean };
// Fallback when Google Routes has no answer: straight-line distance at about 30 km/h (SPEC §7).
const PICKUP_PIN_MAX_FAILURES = 5;
const PICKUP_PIN_WINDOW_MS = 15 * 60_000;
const straightLineEta = (distanceM: number) => Math.max(60, Math.round(Number(distanceM) / 8.3));

// Android stops background location when a phone lies still and unplugged, so a waiting provider can go quiet without
// doing anything wrong. They stay available this long on their last position, because an offer alert can still wake the
// phone (client decision, 1 Jan 2027). Missing an offer never changes their availability.
const QUIET_PROVIDER_SECONDS = 4 * 60 * 60;
/** A provider with a fresh location, or a quiet one whose phone can still receive an offer alert. */
const reachableSql = (staleSeconds: number) => Prisma.sql`(pl.received_at > now() - make_interval(secs => ${staleSeconds})
  OR (pl.received_at > now() - make_interval(secs => ${QUIET_PROVIDER_SECONDS})
      AND EXISTS (SELECT 1 FROM device_tokens dt WHERE dt.user_id=pp.user_id AND dt.app='PROVIDER')))`;

@Injectable()
export class DispatchService implements OnModuleInit, OnModuleDestroy {
  private readonly logger = new Logger(DispatchService.name);
  private connection?: IORedis;
  private nextQueue?: Queue;
  private expiryQueue?: Queue;
  private workers: Worker[] = [];
  private sweepTimer?: NodeJS.Timeout;
  constructor(private readonly prisma: PrismaService, private readonly realtime: RealtimeGateway, private readonly states: RequestStateService, private readonly notifications: NotificationsService, @Optional() private readonly maps?: MapsService) {}

  onModuleInit() {
    if (process.env.NODE_ENV === 'test') return;
    this.connection = new IORedis(process.env.REDIS_URL || 'redis://localhost:6379', { maxRetriesPerRequest: null });
    this.nextQueue = new Queue('dispatch-next', { connection: this.connection });
    this.expiryQueue = new Queue('offer-expire', { connection: this.connection });
    this.workers = [
      new Worker('dispatch-next', (job) => job.name === 'dispatch:start' ? this.start(job.data.requestId) : this.dispatchNext(job.data.requestId), { connection: this.connection, concurrency: 10 }),
      new Worker('offer-expire', (job) => this.expireOffer(job.data.offerId), { connection: this.connection, concurrency: 20 }),
    ];
    for (const worker of this.workers) {
      worker.on('ready', () => this.logger.log(`BullMQ worker ready: ${worker.name}`));
      worker.on('error', (error) => this.logger.error(`BullMQ worker error: ${worker.name}`, error.stack));
      worker.on('failed', (job, error) => this.logger.error(`BullMQ job failed: ${worker.name}/${job?.name ?? 'unknown'} (${job?.id ?? 'no-id'})`, error.stack));
    }
    this.connection.on('ready', () => this.logger.log('Redis connection ready for dispatch'));
    this.connection.on('error', (error) => this.logger.error('Redis dispatch connection error', error.stack));
    this.sweepTimer = setInterval(() => void this.sweep(), 15_000);
  }

  async onModuleDestroy() {
    if (this.sweepTimer) clearInterval(this.sweepTimer);
    await Promise.all(this.workers.map((worker) => worker.close()));
    await Promise.all([this.nextQueue?.close(), this.expiryQueue?.close()]);
    await this.connection?.quit();
  }

  async start(requestId: string) {
    await this.prisma.$transaction(async (tx) => {
      const updated = await tx.serviceRequest.updateMany({ where: { id: requestId, status: RequestStatus.REQUESTED }, data: { status: RequestStatus.SEARCHING, searchStartedAt: new Date() } });
      if (updated.count) await tx.requestEvent.create({ data: { requestId, type: 'STATUS_CHANGED', actorType: 'SYSTEM', payload: { from: 'REQUESTED', to: 'SEARCHING' } } });
    });
    await this.triggerNext(requestId, 0);
  }

  async schedule(requestId: string, scheduledFor: Date) {
    if (!this.nextQueue) return;
    await this.nextQueue.add('dispatch:start', { requestId }, {
      jobId: `dispatch-start-${requestId}`,
      delay: Math.max(0, scheduledFor.getTime() - Date.now()),
      removeOnComplete: true,
      attempts: 5,
      backoff: { type: 'exponential', delay: 1000 },
      removeOnFail: true,
    });
  }

  async enqueueNext(requestId: string, count: number, delay = 0) {
    if (!this.nextQueue) return;
    await this.nextQueue.add('dispatch:next', { requestId }, { jobId: `dispatch-next-${requestId}-${count}`, delay, attempts: 5, backoff: { type: 'exponential', delay: 1000 }, removeOnComplete: true, removeOnFail: true });
  }

  /**
   * Queue the durable BullMQ job and also run the idempotent matcher in-process.
   * The database row lock, pending-offer constraint, and provider reservation make
   * concurrent queue/inline execution safe. This prevents a request remaining in
   * SEARCHING when Redis accepts a job but a worker is temporarily unavailable.
   */
  private async triggerNext(requestId: string, count: number) {
    try {
      await this.enqueueNext(requestId, count);
    } catch (error) {
      const cause = error instanceof Error ? error : new Error(String(error));
      this.logger.error(`Failed to enqueue dispatch:next for request ${requestId}; running inline`, cause.stack);
    }
    // The caller's own change (new request, decline, returned job, search again) is already committed.
    // A failed matching attempt must not turn that into an error for the app: the queued job, its
    // retries and the 15 s sweeper are the durable path and will match the request.
    try {
      await this.dispatchNext(requestId);
    } catch (error) {
      const cause = error instanceof Error ? error : new Error(String(error));
      this.logger.error(`Inline dispatch:next failed for request ${requestId}; the queue and sweeper will retry`, cause.stack);
    }
  }

  async dispatchNext(requestId: string) {
    const cashCommissionLimit = WalletService.commissionLimitKobo();
    const outcome = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<LockedRequest[]>`
        SELECT id, status, service_type, offers_made_count, search_started_at, dispatch_round
        FROM service_requests WHERE id=${requestId}::uuid FOR UPDATE`;
      const request = rows[0];
      if (!request || request.status !== RequestStatus.SEARCHING) return null;
      const settings = await tx.dispatchSettings.findUnique({ where: { serviceType: request.service_type } });
      if (!settings) return this.escalateTx(tx, requestId, 'DISPATCH_SETTINGS_MISSING');
      if (Date.now() - request.search_started_at.getTime() > settings.maxSearchDurationSeconds * 1000) return this.escalateTx(tx, requestId, 'SEARCH_TIMEOUT');
      if (await tx.dispatchOffer.count({ where: { requestId, status: OfferStatus.PENDING } })) return null;
      if (request.offers_made_count >= settings.maxOffers) return this.escalateTx(tx, requestId, 'MAX_OFFERS_REACHED');
      const reachable = reachableSql(settings.staleLocationSeconds);
      const candidates = await tx.$queryRaw<Candidate[]>`
        SELECT pp.user_id, ST_Distance(pl.location, sr.pickup_location)::float AS dist_m, pp.completed_jobs,
          ST_Y(pl.location::geometry)::float AS lat, ST_X(pl.location::geometry)::float AS lng,
          ST_Y(sr.pickup_location::geometry)::float AS pickup_lat, ST_X(sr.pickup_location::geometry)::float AS pickup_lng,
          pl.received_at <= now() - make_interval(secs => ${settings.staleLocationSeconds}) AS quiet
        FROM service_requests sr
        JOIN provider_profiles pp ON true
        JOIN provider_services ps ON ps.provider_id=pp.user_id AND ps.service_type=sr.service_type AND ps.status='APPROVED'
        JOIN users u ON u.id=pp.user_id AND u.status='ACTIVE'
        JOIN provider_locations pl ON pl.provider_id=pp.user_id
        WHERE sr.id=${requestId}::uuid AND pp.onboarding_status='APPROVED' AND pp.availability='ONLINE' AND pp.current_request_id IS NULL
          AND pp.user_id <> sr.customer_id
          AND COALESCE((SELECT -SUM(le.amount_kobo) FROM ledger_entries le WHERE le.provider_id=pp.user_id AND (le.type='PLATFORM_COMMISSION' OR (le.type='ADJUSTMENT' AND le.description LIKE 'Cash commission settlement%'))), 0) < ${cashCommissionLimit}
          AND ${reachable} AND pl.accuracy_m <= 200
          AND ST_DWithin(pl.location, sr.pickup_location, ${settings.searchRadiusKm * 1000})
          AND NOT EXISTS (SELECT 1 FROM dispatch_offers o WHERE o.request_id=sr.id AND o.provider_id=pp.user_id AND o.round=${request.dispatch_round})
        ORDER BY quiet, ST_Distance(pl.location, sr.pickup_location), pp.completed_jobs, pp.user_id
        LIMIT ${settings.candidateShortlistSize}
        FOR UPDATE OF pp SKIP LOCKED`;
      if (!candidates.length) {
        const visibleEligible = await tx.$queryRaw<Array<{ count: bigint }>>`
          SELECT count(*) FROM service_requests sr JOIN provider_services ps ON ps.service_type=sr.service_type AND ps.status='APPROVED'
          JOIN provider_profiles pp ON pp.user_id=ps.provider_id AND pp.onboarding_status='APPROVED' AND pp.availability='ONLINE' AND pp.current_request_id IS NULL
          JOIN provider_locations pl ON pl.provider_id=pp.user_id
          JOIN users u ON u.id=pp.user_id AND u.status='ACTIVE'
          WHERE sr.id=${requestId}::uuid AND ${reachable} AND pl.accuracy_m <= 200
          AND pp.user_id <> sr.customer_id
          AND COALESCE((SELECT -SUM(le.amount_kobo) FROM ledger_entries le WHERE le.provider_id=pp.user_id AND (le.type='PLATFORM_COMMISSION' OR (le.type='ADJUSTMENT' AND le.description LIKE 'Cash commission settlement%'))), 0) < ${cashCommissionLimit}
          AND ST_DWithin(pl.location, sr.pickup_location, ${settings.searchRadiusKm * 1000})
          AND NOT EXISTS (SELECT 1 FROM dispatch_offers o WHERE o.request_id=sr.id AND o.provider_id=pp.user_id AND o.round=${request.dispatch_round})`;
        // Retry only for providers hidden by SKIP LOCKED. Providers who already had this round's
        // offer (declined or let it expire) must not keep the request spinning until SEARCH_TIMEOUT.
        if (Number(visibleEligible[0]?.count || 0) > 0) return { kind: 'retry' as const, count: request.offers_made_count };
        return this.escalateTx(tx, requestId, 'NO_ELIGIBLE_PROVIDER');
      }
      // Rank the shortlist by road travel time (cached, 2.5 s budget); each provider without a route answer uses the fallback.
      const pickupPoint = { lat: Number(candidates[0].pickup_lat), lng: Number(candidates[0].pickup_lng) };
      const roadEtas = this.maps && Number.isFinite(pickupPoint.lat)
        ? await this.maps.drivingEtas(candidates.map((candidate) => ({ lat: Number(candidate.lat), lng: Number(candidate.lng) })), pickupPoint)
        : [];
      const best = candidates.map((candidate, index) => ({ ...candidate, eta: roadEtas[index] ?? straightLineEta(candidate.dist_m) })).sort((a, b) => Number(a.quiet ?? false) - Number(b.quiet ?? false) || a.eta - b.eta || Number(a.dist_m) - Number(b.dist_m) || a.completed_jobs - b.completed_jobs)[0];
      const expiresAt = new Date(Date.now() + settings.offerTimeoutSeconds * 1000);
      const offer = await tx.dispatchOffer.create({ data: { requestId, providerId: best.user_id, sequenceNo: request.offers_made_count + 1, expiresAt, distanceMAtOffer: Number(best.dist_m), etaSecondsAtOffer: best.eta, round: request.dispatch_round } });
      const reserved = await tx.providerProfile.updateMany({ where: { userId: best.user_id, availability: ProviderAvailability.ONLINE, currentRequestId: null }, data: { availability: ProviderAvailability.RESERVED } });
      if (reserved.count !== 1) throw new ConflictException('Responder was reserved concurrently');
      await tx.serviceRequest.update({ where: { id: requestId }, data: { currentOfferId: offer.id, offersMadeCount: { increment: 1 } } });
      await tx.requestEvent.create({ data: { requestId, type: 'OFFER_SENT', actorType: 'SYSTEM', payload: { offerId: offer.id, providerId: best.user_id, expiresAt: expiresAt.toISOString(), sequenceNo: offer.sequenceNo } } });
      return { kind: 'offer' as const, offer, providerId: best.user_id, count: offer.sequenceNo };
    });
    if (!outcome) return;
    if (outcome.kind === 'escalated') {
      this.realtime.emitAdminAlert('NO_PROVIDER', requestId, 'No eligible provider accepted this request');
      this.realtime.emitRequestUpdated(requestId, { status: RequestStatus.ESCALATED });
      if (outcome.customerId) await this.notifications.send(outcome.customerId, { title: 'No responder is available', body: 'Open RoadAid to search again or cancel.', data: { type: 'REQUEST_NO_PROVIDER', requestId } });
      return;
    }
    if (outcome.kind === 'retry') { await this.enqueueNext(requestId, outcome.count, 250); return; }
    const delay = Math.max(0, outcome.offer.expiresAt.getTime() - Date.now() + 1000);
    await this.expiryQueue?.add('offer:expire', { offerId: outcome.offer.id }, { delay, jobId: `offer-expire-${outcome.offer.id}`, removeOnComplete: true });
    this.realtime.emitOfferNew(outcome.providerId, outcome.offer);
    this.realtime.emitRequestUpdated(requestId, { status: RequestStatus.SEARCHING, currentOfferId: outcome.offer.id });
    await this.notifications.send(outcome.providerId, { title: 'New RoadAid offer', body: 'A nearby customer needs roadside assistance.', data: { type: 'OFFER_NEW', offerId: outcome.offer.id, requestId }, channel: 'offers', priority: 'high' });
  }

  private async escalateTx(tx: any, requestId: string, reason: string) {
    const updated = await tx.serviceRequest.update({ where: { id: requestId }, data: { status: RequestStatus.ESCALATED, escalatedAt: new Date(), currentOfferId: null } });
    await tx.requestEvent.create({ data: { requestId, type: 'ESCALATED', actorType: 'SYSTEM', payload: { reason } } });
    return { kind: 'escalated' as const, customerId: updated?.customerId as string | undefined };
  }

  async expireOffer(offerId: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; request_id: string; provider_id: string; status: OfferStatus }>>`SELECT id, request_id, provider_id, status FROM dispatch_offers WHERE id=${offerId}::uuid FOR UPDATE`;
      const offer = rows[0]; if (!offer || offer.status !== OfferStatus.PENDING) return null;
      await tx.dispatchOffer.update({ where: { id: offerId }, data: { status: OfferStatus.EXPIRED, respondedAt: new Date() } });
      await tx.providerProfile.updateMany({ where: { userId: offer.provider_id, availability: ProviderAvailability.RESERVED }, data: { availability: ProviderAvailability.ONLINE } });
      const request = await tx.serviceRequest.update({ where: { id: offer.request_id }, data: { currentOfferId: null } });
      await tx.requestEvent.create({ data: { requestId: offer.request_id, type: 'OFFER_EXPIRED', actorType: 'SYSTEM', payload: { offerId } } });
      return { ...offer, count: request.offersMadeCount };
    });
    if (!result) return;
    this.realtime.emitOfferExpired(result.provider_id, offerId);
    await this.triggerNext(result.request_id, result.count);
  }

  /** Going offline without the provider's own tap must never be silent: they would wait for jobs that cannot come. */
  private async tellProviderOffline(providerId: string, body: string) {
    this.realtime.emitProviderAvailability(providerId, ProviderAvailability.OFFLINE);
    await this.notifications
      .send(providerId, { title: 'You are offline', body, data: { type: 'PROVIDER_WENT_OFFLINE' }, priority: 'high' })
      .catch((error: unknown) => this.logger.warn(`Offline notice failed: ${error instanceof Error ? error.message : 'unknown error'}`));
  }

  async respond(providerId: string, offerId: string, accept: boolean, reason?: string) {
    const result = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ id: string; request_id: string; provider_id: string; status: OfferStatus; expires_at: Date; eta_seconds_at_offer: number | null }>>`SELECT id, request_id, provider_id, status, expires_at, eta_seconds_at_offer FROM dispatch_offers WHERE id=${offerId}::uuid AND provider_id=${providerId}::uuid FOR UPDATE`;
      const offer = rows[0];
      if (!offer || offer.status !== OfferStatus.PENDING || offer.expires_at.getTime() <= Date.now()) throw new ConflictException({ code: 'OFFER_NO_LONGER_AVAILABLE', message: 'This offer is no longer available' });
      const requests = await tx.$queryRaw<Array<{ status: RequestStatus }>>`SELECT status FROM service_requests WHERE id=${offer.request_id}::uuid FOR UPDATE`;
      if (requests[0]?.status !== RequestStatus.SEARCHING) throw new ConflictException({ code: 'REQUEST_NO_LONGER_SEARCHING', message: 'Request is no longer searching' });
      const provider = await tx.providerProfile.findUnique({ where: { userId: providerId } });
      if (provider?.currentRequestId) throw new ConflictException({ code: 'PROVIDER_BUSY', message: 'Responder already has an active job' });
      if (!accept) {
        await tx.dispatchOffer.update({ where: { id: offerId }, data: { status: OfferStatus.DECLINED, respondedAt: new Date(), declineReason: reason } });
        await tx.providerProfile.updateMany({ where: { userId: providerId, availability: ProviderAvailability.RESERVED }, data: { availability: ProviderAvailability.ONLINE } });
        const request = await tx.serviceRequest.update({ where: { id: offer.request_id }, data: { currentOfferId: null } });
        await tx.requestEvent.create({ data: { requestId: offer.request_id, type: 'OFFER_DECLINED', actorType: 'PROVIDER', actorId: providerId, payload: { offerId, reason } } });
        return { accepted: false, requestId: offer.request_id, count: request.offersMadeCount };
      }
      await tx.dispatchOffer.update({ where: { id: offerId }, data: { status: OfferStatus.ACCEPTED, respondedAt: new Date() } });
      const request = await tx.serviceRequest.update({ where: { id: offer.request_id }, data: { status: RequestStatus.ASSIGNED, providerId, acceptedAt: new Date(), currentOfferId: offerId, etaSeconds: offer.eta_seconds_at_offer } });
      await tx.providerProfile.update({ where: { userId: providerId }, data: { availability: ProviderAvailability.BUSY, currentRequestId: offer.request_id } });
      await tx.requestEvent.create({ data: { requestId: offer.request_id, type: 'ASSIGNED', actorType: 'PROVIDER', actorId: providerId, payload: { offerId } } });
      return { accepted: true, requestId: offer.request_id, request };
    });
    const job = await this.expiryQueue?.getJob(`offer-expire-${offerId}`); await job?.remove().catch(() => undefined);
    if (!result.accepted) { await this.triggerNext(result.requestId, result.count); return result; }
    this.realtime.emitRequestUpdated(result.requestId, result.request);
    await this.notifications.send(result.request.customerId, { title: 'Responder assigned', body: 'A verified responder accepted your RoadAid request.', data: { type: 'REQUEST_ASSIGNED', requestId: result.requestId }, priority: 'high' });
    return result;
  }

  async pendingOffers(providerId: string) {
    const [offers, serverClock] = await Promise.all([
      this.prisma.dispatchOffer.findMany({ where: { providerId, status: OfferStatus.PENDING, expiresAt: { gt: new Date() } }, include: { request: true }, orderBy: { offeredAt: 'desc' } }),
      this.prisma.$queryRaw<Array<{ now: Date }>>`SELECT now() AS now`,
    ]);
    const serverNow = (serverClock[0]?.now ?? new Date()).toISOString();
    // Pickup coordinates let the offer screen show where the job is before the provider accepts.
    const pickups = offers.length ? await this.prisma.$queryRaw<Array<{ id: string; pickup_lat: number; pickup_lng: number }>>`
      SELECT id, ST_Y(pickup_location::geometry)::float AS pickup_lat, ST_X(pickup_location::geometry)::float AS pickup_lng
      FROM service_requests WHERE id = ANY(${offers.map((offer) => offer.requestId)}::uuid[])` : [];
    const pickupById = new Map(pickups.map((row) => [row.id, row]));
    return offers.map((offer) => {
      const split = lockedCommercialSplit(offer.request.serviceType, offer.request.priceKobo, offer.request.priceBreakdown, offer.request.commissionBps);
      const commissionKobo = split.platformFeeKobo;
      return {
        ...offer,
        request: {
          ...offer.request,
          commissionKobo,
          // App versions up to 1.0.0 show providerNetKobo (fuel included); newer ones show earningKobo.
          providerNetKobo: split.providerPayoutKobo,
          fuelCostKobo: fuelCostKobo(offer.request.serviceType, offer.request.priceBreakdown),
          earningKobo: split.providerPayoutKobo - fuelCostKobo(offer.request.serviceType, offer.request.priceBreakdown),
          pickupLat: pickupById.get(offer.requestId)?.pickup_lat ?? null,
          pickupLng: pickupById.get(offer.requestId)?.pickup_lng ?? null,
        },
        serverNow,
      };
    });
  }

  async currentJob(providerId: string) {
    const job = await this.prisma.serviceRequest.findFirst({
      where: { providerId, status: { in: [RequestStatus.ASSIGNED, RequestStatus.EN_ROUTE, RequestStatus.ARRIVED, RequestStatus.IN_PROGRESS] } },
      include: { customer: { select: { fullName: true, phone: true } }, events: { orderBy: { createdAt: 'asc' } } },
    });
    if (!job) return null;
    const points = await this.prisma.$queryRaw<Array<{ pickup_lat: number; pickup_lng: number }>>`
      SELECT ST_Y(pickup_location::geometry)::float AS pickup_lat,
             ST_X(pickup_location::geometry)::float AS pickup_lng
      FROM service_requests WHERE id=${job.id}::uuid`;
    const safeJob = { ...job };
    delete safeJob.pickupPinHash;
    delete safeJob.pickupPinEncrypted;
    delete safeJob.shareToken;
    return { ...safeJob, pickupLat: points[0]?.pickup_lat, pickupLng: points[0]?.pickup_lng };
  }

  async jobHistory(providerId: string) {
    const jobs = await this.prisma.serviceRequest.findMany({
      where: { providerId, status: { in: [RequestStatus.COMPLETED, RequestStatus.CANCELLED] } },
      orderBy: { updatedAt: 'desc' },
      take: 50,
      select: {
        id: true, code: true, serviceType: true, status: true, pickupAddress: true,
        priceKobo: true, priceBreakdown: true, commissionBps: true, paymentMode: true, paymentStatus: true, completedAt: true,
        cancelledAt: true, cancelledBy: true, providerRatingToCustomer: true, providerReviewText: true,
        beneficiaryName: true,
        customer: { select: { fullName: true } },
      },
    });
    return jobs.map(({ priceBreakdown, commissionBps, ...job }) => ({
      ...job,
      commissionKobo: lockedCommercialSplit(job.serviceType, job.priceKobo, priceBreakdown, commissionBps).platformFeeKobo,
      fuelCostKobo: fuelCostKobo(job.serviceType, priceBreakdown),
      earningKobo: responderEarningKobo(job.serviceType, job.priceKobo, priceBreakdown, commissionBps),
    }));
  }

  async rateCustomer(providerId: string, requestId: string, rating: number, review?: string) {
    if (!Number.isInteger(rating) || rating < 1 || rating > 5)
      throw new ConflictException({ code: 'INVALID_RATING', message: 'Rating must be an integer from 1 to 5' });
    const cleanReview = review?.trim();
    if (cleanReview && cleanReview.length > 1000)
      throw new ConflictException({ code: 'REVIEW_TOO_LONG', message: 'Review must not exceed 1000 characters' });
    return this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: RequestStatus; provider_id: string | null; rating_provider_to_customer: number | null }>>`
        SELECT status, provider_id, rating_provider_to_customer FROM service_requests WHERE id=${requestId}::uuid FOR UPDATE`;
      const request = rows[0];
      if (!request || request.provider_id !== providerId)
        throw new ConflictException({ code: 'JOB_NOT_ASSIGNED', message: 'This job is not assigned to you' });
      if (request.status !== RequestStatus.COMPLETED)
        throw new ConflictException({ code: 'RATING_NOT_ALLOWED', message: 'Only completed jobs can be rated' });
      if (request.rating_provider_to_customer !== null)
        throw new ConflictException({ code: 'REQUEST_ALREADY_RATED', message: 'You already rated this customer' });
      const updated = await tx.serviceRequest.update({ where: { id: requestId }, data: { providerRatingToCustomer: rating, providerReviewText: cleanReview || null } });
      await tx.requestEvent.create({ data: { requestId, type: 'CUSTOMER_RATED', actorType: 'PROVIDER', actorId: providerId, payload: { rating } } });
      return updated;
    });
  }

  async updateJobStatus(providerId: string, requestId: string, to: RequestStatus, pickupPin?: string) {
    const request = await this.prisma.serviceRequest.findFirst({ where: { id: requestId, providerId } });
    if (!request) throw new ConflictException({ code: 'JOB_NOT_ASSIGNED', message: 'This job is not assigned to you' });
    if (!(new Set<RequestStatus>([RequestStatus.EN_ROUTE, RequestStatus.ARRIVED, RequestStatus.IN_PROGRESS, RequestStatus.COMPLETED])).has(to)) throw new ConflictException({ code: 'INVALID_PROVIDER_STATUS', message: 'Responder cannot set this request status' });
    if (to === RequestStatus.ARRIVED) {
      await this.checkPickupPin(providerId, requestId, request.pickupPinHash, pickupPin);
      const updated = await this.states.transition(requestId, to, { type: 'PROVIDER', id: providerId }, {}, { pickupVerifiedAt: new Date() });
      await this.notifyCustomerStatus(updated.customerId, requestId, to);
      return updated;
    }
    const updated = await this.states.transition(requestId, to, { type: 'PROVIDER', id: providerId });
    await this.notifyCustomerStatus(updated.customerId, requestId, to);
    return updated;
  }

  /**
   * A 4-digit PIN has only 10,000 values: allow PICKUP_PIN_MAX_FAILURES wrong guesses per request in a
   * rolling PICKUP_PIN_WINDOW_MS, counted from append-only PICKUP_PIN_FAILED events under the request lock.
   */
  private async checkPickupPin(providerId: string, requestId: string, pinHash: string | null, pin?: string) {
    const outcome = await this.prisma.$transaction(async (tx) => {
      await tx.$queryRaw`SELECT id FROM service_requests WHERE id=${requestId}::uuid FOR UPDATE`;
      const failures = await tx.requestEvent.count({ where: { requestId, type: 'PICKUP_PIN_FAILED', createdAt: { gte: new Date(Date.now() - PICKUP_PIN_WINDOW_MS) } } });
      if (failures >= PICKUP_PIN_MAX_FAILURES) return 'LOCKED' as const;
      if (pinHash && pin && /^\d{4}$/.test(pin) && verifyPickupPin(pin, pinHash)) return 'OK' as const;
      await tx.requestEvent.create({ data: { requestId, type: 'PICKUP_PIN_FAILED', actorType: 'PROVIDER', actorId: providerId, payload: { attempt: failures + 1 } } });
      return failures + 1 >= PICKUP_PIN_MAX_FAILURES ? 'LOCKED_NOW' as const : 'INVALID' as const;
    });
    if (outcome === 'OK') return;
    if (outcome === 'LOCKED_NOW') this.realtime.emitAdminAlert('PICKUP_PIN_LOCKED', requestId, 'A responder entered the wrong pickup PIN too many times');
    if (outcome === 'INVALID') throw new ConflictException({ code: 'INVALID_PICKUP_PIN', message: 'Ask the customer for the correct 4-digit pickup PIN' });
    throw new ConflictException({ code: 'PICKUP_PIN_LOCKED', message: 'Too many wrong PINs. Wait 15 minutes or contact RoadAid Operations.' });
  }

  private async notifyCustomerStatus(customerId: string, requestId: string, status: RequestStatus) {
    const copy: Partial<Record<RequestStatus, { title: string; body: string }>> = {
      EN_ROUTE: { title: 'Responder on the way', body: 'Your verified RoadAid responder has started driving to you.' },
      ARRIVED: { title: 'Responder arrived', body: 'Your responder is at the pickup location. Verify their identity before sharing your PIN.' },
      IN_PROGRESS: { title: 'Service started', body: 'Your roadside assistance is now in progress.' },
      COMPLETED: { title: 'Service completed', body: 'Your RoadAid request is complete. Open the app to view your receipt and rate the responder.' },
    };
    const message = copy[status];
    if (message) await this.notifications.send(customerId, { ...message, data: { type: `REQUEST_${status}`, requestId }, priority: 'high' });
  }

  async cancelAcceptedJob(providerId: string, requestId: string, reason: string) {
    const resumed = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: RequestStatus; provider_id: string | null; customer_id: string; offers_made_count: number }>>`
        SELECT status, provider_id, customer_id, offers_made_count FROM service_requests WHERE id=${requestId}::uuid FOR UPDATE`;
      const request = rows[0];
      const cancellable = new Set<RequestStatus>([RequestStatus.ASSIGNED, RequestStatus.EN_ROUTE, RequestStatus.ARRIVED, RequestStatus.IN_PROGRESS]);
      if (!request || request.provider_id !== providerId || !cancellable.has(request.status)) throw new ConflictException({ code: 'JOB_NOT_CANCELLABLE', message: 'This active job cannot be cancelled by this responder' });
      // A returned job starts a fresh search window: without resetting the clock and offer budget, a job
      // accepted more than max_search_duration ago would escalate immediately instead of cascading.
      // The returning provider stays excluded because their offer remains in the current dispatch round.
      await tx.$executeRaw`UPDATE service_requests SET status='SEARCHING', provider_id=NULL, current_offer_id=NULL, eta_seconds=NULL, accepted_at=NULL, arrived_at=NULL, started_at=NULL, pickup_verified_at=NULL, search_started_at=now(), offers_made_count=0, updated_at=now() WHERE id=${requestId}::uuid`;
      await tx.providerProfile.updateMany({ where: { userId: providerId, currentRequestId: requestId }, data: { currentRequestId: null, availability: ProviderAvailability.ONLINE } });
      await tx.requestEvent.create({ data: { requestId, type: 'CANCELLED', actorType: 'PROVIDER', actorId: providerId, payload: { reason, previousStatus: request.status, action: 'RETURNED_TO_SEARCH', previousOffersMade: request.offers_made_count } } });
      return { count: 0, customerId: request.customer_id };
    });
    // The returning provider must stop receiving the next responder's live location and updates.
    this.realtime.removeFromRequestRoom(providerId, requestId);
    this.realtime.emitRequestUpdated(requestId, { status: RequestStatus.SEARCHING, providerId: null });
    await this.notifications.send(resumed.customerId, { title: 'Finding another responder', body: 'Your previous responder could not continue. RoadAid is matching the next eligible responder now.', data: { type: 'PROVIDER_RETURNED_JOB', requestId }, priority: 'high' });
    await this.triggerNext(requestId, resumed.count);
    return { requestId, status: RequestStatus.SEARCHING };
  }

  async sweep() {
    const dueScheduled = await this.prisma.serviceRequest.findMany({
      where: { status: RequestStatus.REQUESTED, scheduledFor: { lte: new Date() } },
      select: { id: true },
      take: 100,
    });
    for (const request of dueScheduled) await this.start(request.id).catch(() => undefined);
    const expired = await this.prisma.dispatchOffer.findMany({ where: { status: OfferStatus.PENDING, expiresAt: { lt: new Date(Date.now() - 3000) } }, select: { id: true } });
    for (const offer of expired) await this.expireOffer(offer.id).catch(() => undefined);
    await this.prisma.$executeRaw`UPDATE provider_profiles pp SET availability='ONLINE', updated_at=now() WHERE availability='RESERVED' AND NOT EXISTS (SELECT 1 FROM dispatch_offers o WHERE o.provider_id=pp.user_id AND o.status='PENDING')`;
    const wentOffline = await this.prisma.$queryRaw<Array<{ user_id: string }>>`UPDATE provider_profiles pp SET availability='OFFLINE', auto_offline_at=CASE WHEN pp.availability='ONLINE' THEN now() END, updated_at=now() FROM provider_locations pl WHERE pl.provider_id=pp.user_id AND pp.current_request_id IS NULL AND pp.availability IN ('ONLINE','UNAVAILABLE') AND pl.received_at < now() - make_interval(secs => ${QUIET_PROVIDER_SECONDS}) RETURNING pp.user_id`;
    for (const provider of wentOffline) await this.tellProviderOffline(provider.user_id, 'RoadAid has not received your location for 4 hours. Open RoadAid to go back online and receive jobs.');
    const stalled = await this.prisma.serviceRequest.findMany({ where: { status: RequestStatus.SEARCHING, currentOfferId: null, updatedAt: { lt: new Date(Date.now() - 20_000) } }, select: { id: true, offersMadeCount: true } });
    for (const request of stalled) await this.triggerNext(request.id, request.offersMadeCount);
  }

  /**
   * Start a new search round for a request nobody accepted. An admin can do this for any escalated request;
   * the customer can do it for their own ("Search again" in the app).
   */
  async redispatch(requestId: string, actorId: string, actorType: 'ADMIN' | 'CUSTOMER' = 'ADMIN') {
    const round = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: RequestStatus; dispatch_round: number; customer_id: string }>>`SELECT status, dispatch_round, customer_id FROM service_requests WHERE id=${requestId}::uuid FOR UPDATE`;
      const request = rows[0];
      if (!request || (actorType === 'CUSTOMER' && request.customer_id !== actorId)) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
      if (request.status !== RequestStatus.ESCALATED) throw new ConflictException({ code: 'REQUEST_NOT_ESCALATED', message: actorType === 'CUSTOMER' ? 'This request is no longer waiting for a responder.' : 'Only escalated requests can be re-dispatched' });
      const nextRound = request.dispatch_round + 1;
      await tx.$executeRaw`UPDATE service_requests SET status='SEARCHING', dispatch_round=${nextRound}, offers_made_count=0, current_offer_id=NULL, search_started_at=now(), escalated_at=NULL, updated_at=now() WHERE id=${requestId}::uuid`;
      await tx.requestEvent.create({ data: actorType === 'ADMIN'
        ? { requestId, type: 'ADMIN_ACTION', actorType: 'ADMIN', actorId, payload: { action: 'REDISPATCH', round: nextRound } }
        : { requestId, type: 'SEARCH_AGAIN', actorType: 'CUSTOMER', actorId, payload: { round: nextRound } } });
      return nextRound;
    });
    await this.triggerNext(requestId, 0);
    this.realtime.emitRequestUpdated(requestId, { status: RequestStatus.SEARCHING, dispatchRound: round });
    return { requestId, status: RequestStatus.SEARCHING, dispatchRound: round };
  }

  eligibleProviders(requestId: string) {
    const cashCommissionLimit = WalletService.commissionLimitKobo();
    return this.prisma.$queryRaw<Array<{ userId: string; fullName: string | null; phone: string; distanceM: number }>>`
      SELECT pp.user_id AS "userId", u.full_name AS "fullName", u.phone, ST_Distance(pl.location, sr.pickup_location)::float AS "distanceM"
      FROM service_requests sr
      JOIN provider_services ps ON ps.service_type=sr.service_type AND ps.status='APPROVED'
      JOIN provider_profiles pp ON pp.user_id=ps.provider_id AND pp.onboarding_status='APPROVED' AND pp.availability='ONLINE' AND pp.current_request_id IS NULL
      JOIN provider_locations pl ON pl.provider_id=pp.user_id AND ${reachableSql(90)} AND pl.accuracy_m <= 200
      JOIN users u ON u.id=pp.user_id AND u.status='ACTIVE'
      WHERE sr.id=${requestId}::uuid AND pp.user_id <> sr.customer_id
        AND COALESCE((SELECT -SUM(le.amount_kobo) FROM ledger_entries le WHERE le.provider_id=pp.user_id AND (le.type='PLATFORM_COMMISSION' OR (le.type='ADJUSTMENT' AND le.description LIKE 'Cash commission settlement%'))), 0) < ${cashCommissionLimit}
      ORDER BY ST_Distance(pl.location, sr.pickup_location) LIMIT 50`;
  }

  async manualAssign(requestId: string, providerId: string, adminId: string) {
    const cashCommissionLimit = WalletService.commissionLimitKobo();
    const { assigned, cancelledOffers } = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: RequestStatus; service_type: ServiceType; dispatch_round: number }>>`SELECT status, service_type, dispatch_round FROM service_requests WHERE id=${requestId}::uuid FOR UPDATE`;
      const request = rows[0];
      if (!request || !(new Set<RequestStatus>([RequestStatus.ESCALATED, RequestStatus.SEARCHING])).has(request.status)) throw new ConflictException({ code: 'REQUEST_NOT_ASSIGNABLE', message: 'Request cannot be manually assigned' });
      // Eligible: ONLINE, or RESERVED only by this very request's pending offer (Ops assigning the provider
      // who is looking at the offer). Never the customer themself (a provider account asking for help).
      const providers = await tx.$queryRaw<Array<{ user_id: string }>>`
        SELECT pp.user_id FROM provider_profiles pp JOIN provider_services ps ON ps.provider_id=pp.user_id
        JOIN users u ON u.id=pp.user_id JOIN service_requests sr ON sr.id=${requestId}::uuid
        WHERE pp.user_id=${providerId}::uuid AND pp.onboarding_status='APPROVED' AND pp.user_id <> sr.customer_id
        AND (pp.availability='ONLINE' OR (pp.availability='RESERVED' AND EXISTS (SELECT 1 FROM dispatch_offers po WHERE po.provider_id=pp.user_id AND po.request_id=sr.id AND po.status='PENDING')))
        AND pp.current_request_id IS NULL AND ps.service_type=${request.service_type}::"ServiceType" AND ps.status='APPROVED' AND u.status='ACTIVE'
        AND COALESCE((SELECT -SUM(le.amount_kobo) FROM ledger_entries le WHERE le.provider_id=pp.user_id AND (le.type='PLATFORM_COMMISSION' OR (le.type='ADJUSTMENT' AND le.description LIKE 'Cash commission settlement%'))), 0) < ${cashCommissionLimit}
        FOR UPDATE OF pp`;
      if (!providers.length) throw new ConflictException({ code: 'PROVIDER_NOT_ELIGIBLE', message: 'Responder is no longer eligible or available' });
      const now = new Date();
      const pending = await tx.dispatchOffer.findMany({ where: { requestId, status: OfferStatus.PENDING }, select: { id: true, providerId: true } });
      if (pending.length) await tx.dispatchOffer.updateMany({ where: { id: { in: pending.map((offer) => offer.id) }, status: OfferStatus.PENDING }, data: { status: OfferStatus.CANCELLED, respondedAt: now } });
      // Anyone else whose pending offer was just cancelled goes back to ONLINE now, not at the next sweep.
      const released = pending.filter((offer) => offer.providerId !== providerId);
      for (const offer of released) await tx.providerProfile.updateMany({ where: { userId: offer.providerId, availability: ProviderAvailability.RESERVED }, data: { availability: ProviderAvailability.ONLINE } });
      // One offer row per (request, provider, round): reuse it if this provider already had one this round
      // (declined, expired, returned the job), otherwise the insert hits the unique key.
      const existing = await tx.dispatchOffer.findUnique({ where: { requestId_providerId_round: { requestId, providerId, round: request.dispatch_round } } });
      const offer = existing
        ? await tx.dispatchOffer.update({ where: { id: existing.id }, data: { status: OfferStatus.ACCEPTED, respondedAt: now, declineReason: null } })
        : await tx.dispatchOffer.create({ data: { requestId, providerId, sequenceNo: 1, round: request.dispatch_round, status: OfferStatus.ACCEPTED, offeredAt: now, expiresAt: now, respondedAt: now } });
      const updated = await tx.serviceRequest.update({ where: { id: requestId }, data: { status: RequestStatus.ASSIGNED, providerId, currentOfferId: offer.id, acceptedAt: now } });
      await tx.providerProfile.update({ where: { userId: providerId }, data: { availability: ProviderAvailability.BUSY, currentRequestId: requestId } });
      await tx.requestEvent.create({ data: { requestId, type: 'ADMIN_ACTION', actorType: 'ADMIN', actorId: adminId, payload: { action: 'MANUAL_ASSIGN', providerId, offerId: offer.id, reusedOffer: Boolean(existing) } } });
      return { assigned: updated, cancelledOffers: released };
    });
    for (const offer of cancelledOffers) this.realtime.emitOfferCancelled(offer.providerId, offer.id);
    this.realtime.emitRequestUpdated(requestId, assigned);
    return assigned;
  }
}
