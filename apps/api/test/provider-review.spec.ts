import { BadRequestException, ConflictException } from '@nestjs/common';
import { ApprovalStatus, DocumentType, OnboardingStatus } from '@roadaid/shared';
import { ProviderReviewService } from '../src/admin/provider-review.service';
import { AdminUsersService } from '../src/admin/admin-users.service';

const allChecks = { LOCATION: { by: 'a', byName: null, at: 't' }, EQUIPMENT: { by: 'a', byName: null, at: 't' }, PHONE: { by: 'a', byName: null, at: 't' } };
const admin = { id: 'admin-1', role: 'OPERATIONS' };

function setup(profile: Record<string, unknown> | null) {
  const prisma = {
    providerProfile: { findUnique: jest.fn().mockResolvedValue(profile), update: jest.fn().mockReturnValue('profile-update') },
    providerDocument: { findUnique: jest.fn(), update: jest.fn(), updateMany: jest.fn().mockReturnValue('docs-update') },
    providerService: { updateMany: jest.fn().mockReturnValue('services-update') },
    user: { findUnique: jest.fn().mockResolvedValue({ fullName: 'Ada Admin' }) },
    $transaction: jest.fn().mockResolvedValue([]),
    $queryRaw: jest.fn().mockResolvedValue([{ review_checks: {} }]),
  };
  const audit = { log: jest.fn() };
  const notifications = { send: jest.fn() };
  const realtime = { emitProviderUpdated: jest.fn() };
  return { prisma, audit, notifications, realtime, service: new ProviderReviewService(prisma as never, audit as never, notifications as never, realtime as never) };
}

const submitted = (extra: Record<string, unknown> = {}) => ({
  userId: 'prov-1',
  onboardingStatus: OnboardingStatus.SUBMITTED,
  reviewChecks: allChecks,
  services: [{ serviceType: 'FUEL' }],
  documents: [{ id: 'doc-1', docType: DocumentType.DRIVERS_LICENCE, status: ApprovalStatus.PENDING }],
  ...extra,
});

describe('Provider review: one decision', () => {
  it('will not approve until every manual check is ticked', async () => {
    const { service, prisma } = setup(submitted({ reviewChecks: { LOCATION: allChecks.LOCATION } }));
    await expect(service.approve('prov-1', admin)).rejects.toMatchObject({ response: { code: 'REVIEW_CHECKS_INCOMPLETE', details: { missing: ['EQUIPMENT', 'PHONE'] } } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('will not approve while a document is waiting for a new upload', async () => {
    const { service, prisma } = setup(submitted({ documents: [{ id: 'doc-1', docType: DocumentType.DRIVERS_LICENCE, status: ApprovalStatus.REJECTED }] }));
    await expect(service.approve('prov-1', admin)).rejects.toMatchObject({ response: { code: 'DOCUMENTS_NEED_UPLOAD' } });
    expect(prisma.$transaction).not.toHaveBeenCalled();
  });

  it('will not approve an application that was never submitted', async () => {
    const { service } = setup(submitted({ onboardingStatus: OnboardingStatus.DRAFT }));
    await expect(service.approve('prov-1', admin)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('approves profile, service and pending documents together and tells the provider', async () => {
    const { service, prisma, notifications, audit, realtime } = setup(submitted());
    await service.approve('prov-1', admin);
    expect(prisma.$transaction).toHaveBeenCalledWith(['docs-update', 'services-update', 'profile-update']);
    expect(prisma.providerDocument.updateMany).toHaveBeenCalledWith({ where: { providerId: 'prov-1', status: ApprovalStatus.PENDING }, data: { status: ApprovalStatus.APPROVED, reviewedBy: 'admin-1' } });
    expect(prisma.providerService.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { providerId: 'prov-1' }, data: expect.objectContaining({ status: ApprovalStatus.APPROVED }) }));
    expect(notifications.send).toHaveBeenCalledWith('prov-1', expect.objectContaining({ title: 'You are approved' }));
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'PROVIDER_APPROVED' }));
    expect(realtime.emitProviderUpdated).toHaveBeenCalledWith('prov-1');
  });

  it('needs a reason to reject and does not reject an approved provider', async () => {
    const { service } = setup(submitted());
    await expect(service.reject('prov-1', ' ', admin)).rejects.toMatchObject({ response: { code: 'REASON_REQUIRED' } });
    const approved = setup(submitted({ onboardingStatus: OnboardingStatus.APPROVED }));
    await expect(approved.service.reject('prov-1', 'Truck failed inspection', admin)).rejects.toBeInstanceOf(ConflictException);
  });

  it('sends the provider a push message when a document needs a new upload', async () => {
    const { service, prisma, notifications } = setup(null);
    prisma.providerDocument.findUnique.mockResolvedValue({ id: 'doc-1', providerId: 'prov-1', docType: DocumentType.DRIVERS_LICENCE, status: ApprovalStatus.PENDING, note: null });
    prisma.providerDocument.update.mockResolvedValue({ id: 'doc-1', status: ApprovalStatus.REJECTED });
    await service.requestDocumentChange('doc-1', 'The expiry date cannot be read', admin);
    expect(prisma.providerDocument.update).toHaveBeenCalledWith({ where: { id: 'doc-1' }, data: { status: ApprovalStatus.REJECTED, note: 'The expiry date cannot be read', reviewedBy: 'admin-1' } });
    expect(notifications.send).toHaveBeenCalledWith('prov-1', expect.objectContaining({ title: "Please upload your driver's licence again", body: 'The expiry date cannot be read', data: expect.objectContaining({ type: 'DOCUMENT_CHANGE_REQUESTED' }) }));
  });

  it('rejects unknown checks and records who ticked a check', async () => {
    const { service, prisma } = setup(submitted({ reviewChecks: {} }));
    await expect(service.setCheck('prov-1', 'VIBES', true, admin)).rejects.toBeInstanceOf(BadRequestException);
    prisma.$queryRaw.mockResolvedValueOnce([{ review_checks: { LOCATION: allChecks.LOCATION, EQUIPMENT: { by: 'admin-1', byName: 'Ada Admin', at: 'now' } } }]);
    const result = await service.setCheck('prov-1', 'EQUIPMENT', true, admin);
    // One key is written in the database (never the whole object), and the saved checks come back.
    expect(prisma.providerProfile.update).not.toHaveBeenCalled();
    const [, key, record] = prisma.$queryRaw.mock.calls[0];
    expect(key).toBe('EQUIPMENT');
    expect(JSON.parse(record)).toMatchObject({ by: 'admin-1', byName: 'Ada Admin' });
    expect(result.reviewChecks).toMatchObject({ LOCATION: expect.anything(), EQUIPMENT: expect.objectContaining({ by: 'admin-1' }) });
  });

  it('clears one check without touching the others', async () => {
    const { service, prisma, audit } = setup(submitted());
    prisma.$queryRaw.mockResolvedValueOnce([{ review_checks: { LOCATION: allChecks.LOCATION, PHONE: allChecks.PHONE } }]);
    const result = await service.setCheck('prov-1', 'EQUIPMENT', false, admin);
    const [sql, key] = prisma.$queryRaw.mock.calls[0];
    expect(sql.join('')).toContain(' - ');
    expect(key).toBe('EQUIPMENT');
    expect(result.reviewChecks).toEqual({ LOCATION: allChecks.LOCATION, PHONE: allChecks.PHONE });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'PROVIDER_CHECK_CLEARED' }));
  });
});

describe('Admin users', () => {
  function users(found: Record<string, unknown>, otherSuperAdmins = 0) {
    const prisma = {
      user: { findUnique: jest.fn().mockResolvedValue(found), update: jest.fn().mockResolvedValue({}), count: jest.fn().mockResolvedValue(otherSuperAdmins), findFirst: jest.fn().mockResolvedValue(null), create: jest.fn().mockResolvedValue({ id: 'new' }) },
      refreshToken: { updateMany: jest.fn() },
    };
    const realtime = { disconnectUser: jest.fn() };
    return { prisma, realtime, service: new AdminUsersService(prisma as never, { log: jest.fn() } as never, realtime as never) };
  }
  const superAdmin = { id: 'admin-2', role: 'ADMIN', adminRole: 'SUPER_ADMIN', status: 'ACTIVE' };

  it('never disables the last super admin', async () => {
    const { service, prisma } = users(superAdmin, 0);
    await expect(service.setActive('admin-2', false, { id: 'admin-1', role: 'SUPER_ADMIN' })).rejects.toMatchObject({ response: { code: 'LAST_SUPER_ADMIN' } });
    expect(prisma.user.update).not.toHaveBeenCalled();
  });

  it('does not let an admin turn off their own access', async () => {
    const { service } = users(superAdmin, 3);
    await expect(service.setActive('admin-2', false, { id: 'admin-2', role: 'SUPER_ADMIN' })).rejects.toMatchObject({ response: { code: 'CANNOT_CHANGE_SELF' } });
  });

  it('signs a disabled admin out everywhere', async () => {
    const { service, prisma, realtime } = users({ ...superAdmin, adminRole: 'OPERATIONS' });
    await service.setActive('admin-2', false, { id: 'admin-1', role: 'SUPER_ADMIN' });
    expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: { status: 'SUSPENDED' } }));
    expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'admin-2', revokedAt: null } }));
    expect(realtime.disconnectUser).toHaveBeenCalledWith('admin-2');
  });

  it('stores only a password hash for a new admin', async () => {
    const { service, prisma } = users(superAdmin);
    await service.create({ fullName: 'Bola Ops', email: 'bola@roadaid.ng', phone: '+2348030000001', adminRole: 'OPERATIONS' as never, password: 'long-enough-password' }, { id: 'admin-1', role: 'SUPER_ADMIN' });
    const data = prisma.user.create.mock.calls[0][0].data;
    expect(data.passwordHash).toMatch(/^\$argon2id\$/);
    expect(JSON.stringify(data)).not.toContain('long-enough-password');
  });
});
