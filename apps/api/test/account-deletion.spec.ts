import { BadRequestException, ConflictException, NotFoundException } from '@nestjs/common';
import { Role, UserStatus } from '@roadaid/shared';
import { AccountDeletionService } from '../src/auth/account-deletion.service';

function setup(user: Record<string, unknown> | null, activeRequests = 0) {
  const model = () => ({ deleteMany: jest.fn().mockResolvedValue({ count: 0 }), updateMany: jest.fn().mockResolvedValue({ count: 0 }), update: jest.fn().mockResolvedValue({}) });
  const tx = {
    refreshToken: model(), trustedDevice: model(), deviceToken: model(), notification: model(), otpCode: model(),
    serviceRequest: model(), customerVehicle: model(), providerDocument: model(), providerBankAccount: model(),
    providerLocation: model(), providerLocationHistory: model(), providerProfile: model(), user: model(),
  };
  const prisma = {
    user: { findUnique: jest.fn().mockResolvedValue(user) },
    serviceRequest: { count: jest.fn().mockResolvedValue(activeRequests) },
    providerDocument: { findMany: jest.fn().mockResolvedValue([{ storageKey: 'providers/p1/id.jpg' }]) },
    $transaction: jest.fn(async (fn: (client: typeof tx) => Promise<void>) => fn(tx)),
  };
  const audit = { log: jest.fn() };
  const storage = { delete: jest.fn().mockResolvedValue(true) };
  return { tx, prisma, audit, storage, service: new AccountDeletionService(prisma as never, audit as never, storage as never) };
}

const customer = { id: 'u1', role: Role.CUSTOMER, status: UserStatus.ACTIVE, phone: '+2348012345678', providerProfile: null };
const provider = { id: 'p1', role: Role.PROVIDER, status: UserStatus.ACTIVE, phone: '+2348099999999', providerProfile: { availability: 'OFFLINE' } };

describe('Account deletion', () => {
  it('erases a customer’s personal data and frees the phone number', async () => {
    const { service, tx, audit } = setup(customer);
    await expect(service.deleteAccount('u1')).resolves.toEqual({ success: true });
    const update = tx.user.update.mock.calls[0][0];
    expect(update.where).toEqual({ id: 'u1' });
    expect(update.data).toMatchObject({ status: UserStatus.DELETED, fullName: null, email: null, pinHash: null });
    expect(update.data.phone).toMatch(/^deleted-[0-9a-f]{12}$/);
    expect(update.data.phone.length).toBeLessThanOrEqual(20);
    for (const table of ['refreshToken', 'trustedDevice', 'deviceToken', 'notification'] as const)
      expect(tx[table].deleteMany).toHaveBeenCalledWith({ where: { userId: 'u1' } });
    expect(tx.otpCode.deleteMany).toHaveBeenCalledWith({ where: { phone: '+2348012345678' } });
    expect(tx.customerVehicle.deleteMany).toHaveBeenCalledWith({ where: { customerId: 'u1' } });
    expect(tx.serviceRequest.updateMany).toHaveBeenCalledWith({ where: { customerId: 'u1' }, data: expect.objectContaining({ beneficiaryPhone: null, beneficiaryName: null, pickupNote: null }) });
    expect(tx.providerDocument.deleteMany).not.toHaveBeenCalled();
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'ACCOUNT_DELETED', entityId: 'u1' }));
  });

  it('removes a provider’s documents (files too), bank accounts and location history', async () => {
    const { service, tx, storage } = setup(provider);
    await service.deleteAccount('p1');
    for (const table of ['providerDocument', 'providerBankAccount', 'providerLocation', 'providerLocationHistory'] as const)
      expect(tx[table].deleteMany).toHaveBeenCalledWith({ where: { providerId: 'p1' } });
    expect(tx.providerProfile.update).toHaveBeenCalledWith({ where: { userId: 'p1' }, data: expect.objectContaining({ availability: 'OFFLINE', businessName: null, vehiclePlate: null }) });
    expect(storage.delete).toHaveBeenCalledWith('providers/p1/id.jpg');
  });

  it('refuses while a request is in progress or the provider holds an offer or job', async () => {
    const busyRequest = setup(customer, 1);
    await expect(busyRequest.service.deleteAccount('u1')).rejects.toBeInstanceOf(ConflictException);
    expect(busyRequest.prisma.$transaction).not.toHaveBeenCalled();
    const reserved = setup({ ...provider, providerProfile: { availability: 'RESERVED' } });
    await expect(reserved.service.deleteAccount('p1')).rejects.toMatchObject({ response: { code: 'ACCOUNT_HAS_ACTIVE_REQUEST' } });
  });

  it('refuses admins and accounts that are already deleted', async () => {
    await expect(setup({ ...customer, role: Role.ADMIN }).service.deleteAccount('u1')).rejects.toBeInstanceOf(BadRequestException);
    await expect(setup({ ...customer, status: UserStatus.DELETED }).service.deleteAccount('u1')).rejects.toBeInstanceOf(NotFoundException);
    await expect(setup(null).service.deleteAccount('u1')).rejects.toBeInstanceOf(NotFoundException);
  });
});
