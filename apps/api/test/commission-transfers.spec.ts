import { BadRequestException, ConflictException } from '@nestjs/common';
import { WalletService } from '../src/wallet/wallet.service';

describe('WalletService.recordCommissionPayment', () => {
  const owed = [
    { requestId: 'req-old', code: 'RA-1', amountKobo: 300_000n },
    { requestId: 'req-mid', code: 'RA-2', amountKobo: 500_000n },
    { requestId: 'req-new', code: 'RA-3', amountKobo: 700_000n },
  ];
  const tx: any = {
    $queryRaw: jest.fn(),
    commissionPayment: { findUnique: jest.fn(), create: jest.fn() },
    ledgerEntry: { create: jest.fn() },
    requestEvent: { create: jest.fn() },
    providerProfile: { update: jest.fn() },
  };
  const prisma: any = { $transaction: jest.fn((callback) => callback(tx)), $queryRaw: jest.fn() };
  const notifications: any = { send: jest.fn().mockResolvedValue(undefined) };
  let service: WalletService;

  beforeEach(() => {
    jest.clearAllMocks();
    delete process.env.CASH_COMMISSION_LIMIT_KOBO;
    service = new WalletService(prisma, notifications);
    tx.$queryRaw.mockResolvedValueOnce([{ user_id: 'provider-1' }]).mockResolvedValueOnce(owed);
    tx.commissionPayment.findUnique.mockResolvedValue(null);
    tx.commissionPayment.create.mockImplementation(({ data }: any) => ({ id: 'payment-1', ...data }));
  });

  it('defaults the commission limit to ₦15,000', () => {
    expect(WalletService.commissionLimitKobo()).toBe(1_500_000n);
  });

  it('settles the whole debt with one transfer, oldest job first', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ due: 1_500_000n }]).mockResolvedValueOnce([{ due: 0n }]);
    const result = await service.recordCommissionPayment('provider-1', 1_500_000n, ' FT123 ', 'admin-1');
    expect(tx.ledgerEntry.create.mock.calls.map(([arg]: any) => [arg.data.requestId, arg.data.amountKobo])).toEqual([['req-old', 300_000n], ['req-mid', 500_000n], ['req-new', 700_000n]]);
    for (const [arg] of tx.ledgerEntry.create.mock.calls) expect(arg.data).toEqual(expect.objectContaining({ type: 'ADJUSTMENT', providerId: 'provider-1', createdBy: 'admin-1', description: expect.stringMatching(/^Cash commission settlement for RA-\d \(bank transfer FT123\)$/) }));
    expect(tx.commissionPayment.create).toHaveBeenCalledWith({ data: { providerId: 'provider-1', amountKobo: 1_500_000n, bankReference: 'FT123', recordedBy: 'admin-1' } });
    expect(tx.providerProfile.update).toHaveBeenCalledWith({ where: { userId: 'provider-1' }, data: { walletBalanceKobo: { increment: 1_500_000n } } });
    expect(result.remainingDueKobo).toBe(0n);
    expect(result.unblocked).toBe(true);
    expect(notifications.send).toHaveBeenCalledWith('provider-1', expect.objectContaining({ body: 'Thank you. You owe no cash commission now.' }));
  });

  it('splits a part-payment so the newest reached job keeps the rest owed', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ due: 1_500_000n }]).mockResolvedValueOnce([{ due: 900_000n }]);
    const result = await service.recordCommissionPayment('provider-1', 600_000n, 'FT124', 'admin-1');
    expect(tx.ledgerEntry.create.mock.calls.map(([arg]: any) => [arg.data.requestId, arg.data.amountKobo])).toEqual([['req-old', 300_000n], ['req-mid', 300_000n]]);
    expect(result.remainingDueKobo).toBe(900_000n);
  });

  it('refuses more than is owed and records nothing', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ due: 1_500_000n }]);
    await expect(service.recordCommissionPayment('provider-1', 1_500_001n, 'FT125', 'admin-1')).rejects.toMatchObject({ response: expect.objectContaining({ code: 'OVERPAYMENT', details: { dueKobo: '1500000', extraKobo: '1' } }) });
    expect(tx.commissionPayment.create).not.toHaveBeenCalled();
    expect(tx.ledgerEntry.create).not.toHaveBeenCalled();
  });

  it('refuses a bank reference that was already recorded', async () => {
    prisma.$queryRaw.mockResolvedValueOnce([{ due: 1_500_000n }]);
    tx.commissionPayment.findUnique.mockResolvedValue({ id: 'earlier' });
    await expect(service.recordCommissionPayment('provider-1', 100n, 'FT123', 'admin-1')).rejects.toThrow(ConflictException);
    expect(tx.ledgerEntry.create).not.toHaveBeenCalled();
  });

  it('refuses zero and a blank reference before touching the ledger', async () => {
    await expect(service.recordCommissionPayment('provider-1', 0n, 'FT126', 'admin-1')).rejects.toThrow(BadRequestException);
    await expect(service.recordCommissionPayment('provider-1', 100n, '   ', 'admin-1')).rejects.toThrow(BadRequestException);
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('gives each provider a stable transfer reference', () => {
    expect(WalletService.transferReference('ab12cd34-5678-4abc-9def-0123456789ab')).toBe('RA-AB12CD34');
  });
});
