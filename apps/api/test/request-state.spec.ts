import { BadRequestException } from '@nestjs/common';
import { RequestStatus } from '@prisma/client';
import { RequestStateService } from '../src/requests/request-state.service';

describe('RequestStateService', () => {
  const tx: any = {
    $queryRaw: jest.fn(),
    serviceRequest: { update: jest.fn(), findUniqueOrThrow: jest.fn() },
    requestEvent: { create: jest.fn() },
    providerProfile: { updateMany: jest.fn(), update: jest.fn() },
    dispatchOffer: { findFirst: jest.fn(), update: jest.fn() },
    payment: { findFirst: jest.fn() },
    ledgerEntry: { findFirst: jest.fn(), create: jest.fn() },
  };
  const prisma: any = { $transaction: jest.fn((callback) => callback(tx)) };
  const realtime: any = { emitRequestUpdated: jest.fn(), emitOfferCancelled: jest.fn(), emitJobCancelled: jest.fn() };
  const notifications: any = { send: jest.fn().mockResolvedValue(undefined) };
  let service: RequestStateService;

  beforeEach(() => {
    jest.clearAllMocks();
    service = new RequestStateService(prisma, realtime, notifications);
  });

  it('enforces the provider job progression table', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.ASSIGNED }]);
    tx.serviceRequest.update.mockResolvedValue({ id: 'request-1', status: RequestStatus.EN_ROUTE, providerId: 'provider-1' });
    await expect(service.transition('request-1', RequestStatus.EN_ROUTE, { type: 'PROVIDER', id: 'provider-1' })).resolves.toMatchObject({ status: RequestStatus.EN_ROUTE });
    expect(tx.requestEvent.create).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ type: 'STATUS_CHANGED' }) }));
    expect(realtime.emitRequestUpdated).toHaveBeenCalled();
  });

  it('rejects an invalid status jump', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.ASSIGNED }]);
    await expect(service.transition('request-1', RequestStatus.COMPLETED, { type: 'PROVIDER', id: 'provider-1' })).rejects.toThrow(BadRequestException);
    expect(tx.serviceRequest.update).not.toHaveBeenCalled();
  });

  it('releases the provider when a job completes', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.IN_PROGRESS }]);
    tx.serviceRequest.findUniqueOrThrow.mockResolvedValue({ paymentMode: 'CASH', paymentStatus: 'PAID' });
    tx.serviceRequest.update.mockResolvedValue({ id: 'request-1', status: RequestStatus.COMPLETED, providerId: 'provider-1', paymentMode: 'CASH', paymentStatus: 'PAID' });
    await service.transition('request-1', RequestStatus.COMPLETED, { type: 'PROVIDER', id: 'provider-1' });
    expect(tx.providerProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'provider-1', currentRequestId: 'request-1' }, data: { currentRequestId: null, availability: 'ONLINE' } });
  });

  it('blocks completing a cash job until collection is recorded', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.IN_PROGRESS }]);
    tx.serviceRequest.findUniqueOrThrow.mockResolvedValue({ paymentMode: 'CASH', paymentStatus: 'NONE' });
    await expect(service.transition('request-1', RequestStatus.COMPLETED, { type: 'PROVIDER', id: 'provider-1' })).rejects.toMatchObject({ response: expect.objectContaining({ code: 'CASH_COLLECTION_REQUIRED' }) });
    expect(tx.serviceRequest.update).not.toHaveBeenCalled();
  });

  it('blocks customer cancellation after arrival', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.ARRIVED, customer_id: 'customer-1', provider_id: 'provider-1' }]);
    await expect(service.cancel('request-1', { type: 'CUSTOMER', id: 'customer-1' }, 'Changed mind')).rejects.toThrow(BadRequestException);
  });

  it('blocks starting service until an after-accept payment is paid', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.ARRIVED }]);
    tx.serviceRequest.findUniqueOrThrow = jest.fn().mockResolvedValue({ paymentMode: 'ONLINE_AFTER_ACCEPT', paymentStatus: 'PENDING' });
    await expect(service.transition('request-1', RequestStatus.IN_PROGRESS, { type: 'PROVIDER', id: 'provider-1' })).rejects.toThrow(BadRequestException);
    expect(tx.serviceRequest.update).not.toHaveBeenCalled();
  });

  it('cancels a pending offer and releases its reserved provider atomically', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.SEARCHING, customer_id: 'customer-1', provider_id: null }]);
    tx.dispatchOffer.findFirst.mockResolvedValue({ id: 'offer-1', providerId: 'provider-1' });
    tx.serviceRequest.update.mockResolvedValue({ id: 'request-1', status: RequestStatus.CANCELLED, providerId: null });
    await service.cancel('request-1', { type: 'CUSTOMER', id: 'customer-1' }, 'No longer needed');
    expect(tx.dispatchOffer.update).toHaveBeenCalled();
    expect(tx.providerProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'provider-1', availability: 'RESERVED' }, data: { availability: 'ONLINE' } });
    expect(realtime.emitOfferCancelled).toHaveBeenCalledWith('provider-1', 'offer-1');
  });
  it('tells the assigned provider immediately when the customer cancels an en-route job', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.EN_ROUTE, customer_id: 'customer-1', provider_id: 'provider-1' }]);
    tx.dispatchOffer.findFirst.mockResolvedValue(null);
    tx.serviceRequest.update.mockResolvedValue({ id: 'request-1', code: 'RA-1', status: RequestStatus.CANCELLED, providerId: 'provider-1' });
    await service.cancel('request-1', { type: 'CUSTOMER', id: 'customer-1' }, 'Fixed it myself');
    expect(tx.providerProfile.updateMany).toHaveBeenCalledWith({ where: { userId: 'provider-1', currentRequestId: 'request-1' }, data: { currentRequestId: null, availability: 'ONLINE' } });
    expect(realtime.emitJobCancelled).toHaveBeenCalledWith('provider-1', { requestId: 'request-1', code: 'RA-1', cancelledBy: 'CUSTOMER' });
    expect(notifications.send).toHaveBeenCalledWith('provider-1', expect.objectContaining({ title: 'Job cancelled', priority: 'high' }));
  });

  it('does not send a provider cancellation notice while still searching', async () => {
    tx.$queryRaw.mockResolvedValue([{ status: RequestStatus.SEARCHING, customer_id: 'customer-1', provider_id: null }]);
    tx.dispatchOffer.findFirst.mockResolvedValue(null);
    tx.serviceRequest.update.mockResolvedValue({ id: 'request-1', code: 'RA-1', status: RequestStatus.CANCELLED, providerId: null });
    await service.cancel('request-1', { type: 'CUSTOMER', id: 'customer-1' }, 'No longer needed');
    expect(realtime.emitJobCancelled).not.toHaveBeenCalled();
    expect(notifications.send).not.toHaveBeenCalled();
  });
});
