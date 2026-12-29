import { AdminRole, commissionBankAccountSchema } from '@roadaid/shared';
import { AdminController } from '../src/admin/admin.controller';
import { ADMIN_ROLES_KEY } from '../src/common/decorators/admin-roles.decorator';
import { WalletService } from '../src/wallet/wallet.service';

const oldAccount = { bankName: 'Old Bank', accountNumber: '0000000001', accountName: 'ROADAID LTD' };
const newAccount = { bankName: 'New Bank', accountNumber: '0123456789', accountName: 'ROADAID LTD' };

describe('RoadAid bank account for commission', () => {
  const tx: any = { commissionBankAccount: { findUnique: jest.fn(), upsert: jest.fn() }, auditLog: { create: jest.fn() } };
  const prisma: any = { $transaction: jest.fn((callback) => callback(tx)), commissionBankAccount: { findUnique: jest.fn() } };
  const service = new WalletService(prisma);
  beforeEach(() => {
    jest.clearAllMocks();
    tx.commissionBankAccount.upsert.mockResolvedValue(newAccount);
  });

  it('records who changed it with the old and new details, in the same transaction', async () => {
    tx.commissionBankAccount.findUnique.mockResolvedValue(oldAccount);
    await expect(service.setSettlementAccount(newAccount, { id: 'admin-1', role: 'SUPER_ADMIN', ip: '1.2.3.4' })).resolves.toEqual(newAccount);
    expect(tx.commissionBankAccount.upsert).toHaveBeenCalledWith(expect.objectContaining({ where: { id: 1 }, update: { ...newAccount, updatedBy: 'admin-1' } }));
    expect(tx.auditLog.create).toHaveBeenCalledWith({ data: expect.objectContaining({ actorId: 'admin-1', action: 'COMMISSION_BANK_ACCOUNT_UPDATED', before: oldAccount, after: newAccount, ip: '1.2.3.4' }) });
  });

  it('fails the change when it cannot be audited', async () => {
    tx.commissionBankAccount.findUnique.mockResolvedValue(null);
    tx.auditLog.create.mockRejectedValueOnce(new Error('audit down'));
    await expect(service.setSettlementAccount(newAccount, { id: 'admin-1', role: 'SUPER_ADMIN' })).rejects.toThrow('audit down');
  });

  it('only a super admin may change it; Finance may read the commission page', () => {
    expect(Reflect.getMetadata(ADMIN_ROLES_KEY, AdminController.prototype.setCommissionAccount)).toEqual([AdminRole.SUPER_ADMIN]);
    expect(Reflect.getMetadata(ADMIN_ROLES_KEY, AdminController.prototype.commissions)).toEqual([AdminRole.SUPER_ADMIN, AdminRole.FINANCE]);
  });

  it.each(['123456789', '01234567890', '01234 6789', 'abcdefghij', ''])('refuses the account number "%s"', (accountNumber) => {
    expect(commissionBankAccountSchema.safeParse({ ...newAccount, accountNumber }).success).toBe(false);
  });

  it('accepts a full account and refuses blank names', () => {
    expect(commissionBankAccountSchema.safeParse(newAccount).success).toBe(true);
    expect(commissionBankAccountSchema.safeParse({ ...newAccount, bankName: '  ' }).success).toBe(false);
    expect(commissionBankAccountSchema.safeParse({ ...newAccount, accountName: '' }).success).toBe(false);
  });
});
