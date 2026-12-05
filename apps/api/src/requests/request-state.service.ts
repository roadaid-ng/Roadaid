import { BadRequestException, Injectable, Logger, NotFoundException, Optional } from '@nestjs/common';
import { CancelledBy, LedgerEntryType, OfferStatus, PaymentStatus, Prisma, RequestStatus } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';
import { WalletService } from '../wallet/wallet.service';
import { lockedCommercialSplit } from '../pricing/commercial-split';
import { NotificationsService } from '../notifications/notifications.service';

const transitions: Record<RequestStatus, RequestStatus[]> = {
  REQUESTED: [RequestStatus.SEARCHING, RequestStatus.CANCELLED],
  SEARCHING: [RequestStatus.ASSIGNED, RequestStatus.ESCALATED, RequestStatus.CANCELLED],
  ASSIGNED: [RequestStatus.EN_ROUTE, RequestStatus.CANCELLED],
  EN_ROUTE: [RequestStatus.ARRIVED, RequestStatus.CANCELLED],
  ARRIVED: [RequestStatus.IN_PROGRESS, RequestStatus.CANCELLED],
  IN_PROGRESS: [RequestStatus.COMPLETED, RequestStatus.CANCELLED],
  COMPLETED: [], CANCELLED: [],
  ESCALATED: [RequestStatus.SEARCHING, RequestStatus.ASSIGNED, RequestStatus.CANCELLED],
};

@Injectable()
export class RequestStateService {
  private readonly logger = new Logger(RequestStateService.name);
  constructor(private readonly prisma: PrismaService, private readonly realtime: RealtimeGateway, @Optional() private readonly notifications?: NotificationsService) {}

  async transition(requestId: string, to: RequestStatus, actor: { type: string; id?: string }, payload: Prisma.InputJsonValue = {}, extraData: Prisma.ServiceRequestUpdateInput = {}) {
    const updated = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: RequestStatus }>>`SELECT status FROM service_requests WHERE id=${requestId}::uuid FOR UPDATE`;
      const current = rows[0];
      if (!current) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
      if (!transitions[current.status].includes(to)) throw new BadRequestException({ code: 'INVALID_REQUEST_TRANSITION', message: `Cannot transition from ${current.status} to ${to}` });
      if (to === RequestStatus.IN_PROGRESS || to === RequestStatus.COMPLETED) {
        const paymentGate = await tx.serviceRequest.findUniqueOrThrow({ where: { id: requestId }, select: { paymentMode: true, paymentStatus: true } });
        if (paymentGate.paymentMode === 'ONLINE_AFTER_ACCEPT' && paymentGate.paymentStatus !== PaymentStatus.PAID) throw new BadRequestException({ code: 'PAYMENT_REQUIRED', message: 'Payment is required before service can begin' });
        if (to === RequestStatus.COMPLETED && paymentGate.paymentMode === 'CASH' && paymentGate.paymentStatus !== PaymentStatus.PAID) throw new BadRequestException({ code: 'CASH_COLLECTION_REQUIRED', message: 'Confirm the customer cash payment before completing this job' });
      }
      const timestampData = to === RequestStatus.ARRIVED ? { arrivedAt: new Date() }
          : to === RequestStatus.IN_PROGRESS ? { startedAt: new Date() }
            : to === RequestStatus.COMPLETED ? { completedAt: new Date() }
              : to === RequestStatus.ESCALATED ? { escalatedAt: new Date() } : {};
      const request = await tx.serviceRequest.update({ where: { id: requestId }, data: { status: to, ...timestampData, ...extraData } });
      await tx.requestEvent.create({ data: { requestId, type: 'STATUS_CHANGED', actorType: actor.type, actorId: actor.id, payload: { ...payload as object, from: current.status, to } } });
      if ((new Set<RequestStatus>([RequestStatus.COMPLETED, RequestStatus.CANCELLED])).has(to) && request.providerId) {
        let availability: 'ONLINE' | 'OFFLINE' = 'ONLINE';
        if (to === RequestStatus.COMPLETED) {
          const [commission] = await tx.$queryRaw<Array<{ due: bigint }>>`SELECT GREATEST(0, -COALESCE(SUM(amount_kobo), 0))::bigint AS due FROM ledger_entries WHERE provider_id=${request.providerId}::uuid AND (type='PLATFORM_COMMISSION' OR (type='ADJUSTMENT' AND description LIKE 'Cash commission settlement%'))`;
          if ((commission?.due ?? 0n) >= WalletService.commissionLimitKobo()) availability = 'OFFLINE';
        }
        await tx.providerProfile.updateMany({ where: { userId: request.providerId, currentRequestId: requestId }, data: { currentRequestId: null, availability } });
      }
      if (to === RequestStatus.COMPLETED && request.providerId && request.paymentStatus === PaymentStatus.PAID && request.paymentMode !== 'CASH') {
        const payment = await tx.payment.findFirst({ where: { requestId, status: PaymentStatus.PAID }, orderBy: { paidAt: 'desc' } });
        const existing = await tx.ledgerEntry.findFirst({ where: { requestId, providerId: request.providerId, type: LedgerEntryType.PROVIDER_EARNING } });
        if (payment && !existing) {
          const earning = lockedCommercialSplit(request.serviceType, request.priceKobo, request.priceBreakdown, request.commissionBps).providerPayoutKobo;
          await tx.ledgerEntry.create({ data: { type: LedgerEntryType.PROVIDER_EARNING, requestId, paymentId: payment.id, providerId: request.providerId, amountKobo: earning, description: `Provider earning for ${request.code}` } });
          await tx.providerProfile.update({ where: { userId: request.providerId }, data: { walletBalanceKobo: { increment: earning }, completedJobs: { increment: 1 } } });
        }
      }
      if (to === RequestStatus.COMPLETED && request.providerId && request.paymentStatus === PaymentStatus.PAID && request.paymentMode === 'CASH') {
        await tx.providerProfile.update({ where: { userId: request.providerId }, data: { completedJobs: { increment: 1 } } });
      }
      return request;
    });
    this.realtime.emitRequestUpdated(requestId, updated);
    return updated;
  }

  async cancel(requestId: string, actor: { type: 'CUSTOMER' | 'PROVIDER' | 'ADMIN'; id: string }, reason: string) {
    const cancelled = await this.prisma.$transaction(async (tx) => {
      const rows = await tx.$queryRaw<Array<{ status: RequestStatus; customer_id: string; provider_id: string | null }>>`SELECT status, customer_id, provider_id FROM service_requests WHERE id=${requestId}::uuid FOR UPDATE`;
      const current = rows[0];
      if (!current) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
      if (actor.type === 'CUSTOMER' && current.customer_id !== actor.id) throw new NotFoundException({ code: 'REQUEST_NOT_FOUND', message: 'Request not found' });
      if (actor.type === 'CUSTOMER' && (new Set<RequestStatus>([RequestStatus.ARRIVED, RequestStatus.IN_PROGRESS, RequestStatus.COMPLETED, RequestStatus.CANCELLED])).has(current.status)) throw new BadRequestException({ code: 'CUSTOMER_CANCELLATION_BLOCKED', message: 'Contact Operations to cancel after the provider has arrived' });
      if ((new Set<RequestStatus>([RequestStatus.COMPLETED, RequestStatus.CANCELLED])).has(current.status)) throw new BadRequestException({ code: 'REQUEST_TERMINAL', message: 'Request is already complete or cancelled' });
      const pending = await tx.dispatchOffer.findFirst({ where: { requestId, status: OfferStatus.PENDING } });
      if (pending) {
        await tx.dispatchOffer.update({ where: { id: pending.id }, data: { status: OfferStatus.CANCELLED, respondedAt: new Date() } });
        await tx.providerProfile.updateMany({ where: { userId: pending.providerId, availability: 'RESERVED' }, data: { availability: 'ONLINE' } });
      }
      const request = await tx.serviceRequest.update({ where: { id: requestId }, data: { status: RequestStatus.CANCELLED, cancelledAt: new Date(), cancelledBy: actor.type as CancelledBy, cancelReason: reason, currentOfferId: null } });
      if (current.provider_id) await tx.providerProfile.updateMany({ where: { userId: current.provider_id, currentRequestId: requestId }, data: { currentRequestId: null, availability: 'ONLINE' } });
      await tx.requestEvent.create({ data: { requestId, type: 'CANCELLED', actorType: actor.type, actorId: actor.id, payload: { from: current.status, reason } } });
      return { request, assignedProviderId: current.provider_id, pendingOffer: pending ? { id: pending.id, providerId: pending.providerId } : null };
    });
    if (cancelled.pendingOffer) this.realtime.emitOfferCancelled(cancelled.pendingOffer.providerId, cancelled.pendingOffer.id);
    this.realtime.emitRequestUpdated(requestId, cancelled.request);
    const assignedProviderId = cancelled.assignedProviderId;
    if (assignedProviderId && assignedProviderId !== actor.id) {
      // The provider app is not in the request room, so tell the provider directly (socket + inbox/push).
      this.realtime.emitJobCancelled(assignedProviderId, { requestId, code: cancelled.request.code, cancelledBy: actor.type });
      const who = actor.type === 'CUSTOMER' ? 'The customer' : 'RoadAid Operations';
      await this.notifications?.send(assignedProviderId, { title: 'Job cancelled', body: `${who} cancelled ${cancelled.request.code}. Stop driving to the pickup — you are available for new offers.`, data: { type: 'JOB_CANCELLED', requestId, cancelledBy: actor.type }, channel: 'offers', priority: 'high' })
        .catch((error: unknown) => this.logger.warn(`Provider cancellation notice failed: ${error instanceof Error ? error.message : 'unknown error'}`));
    }
    return cancelled.request;
  }
}
