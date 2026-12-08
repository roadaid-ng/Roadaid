import { BadRequestException, ConflictException } from '@nestjs/common';
import { Role, UserStatus, newsletterSchema } from '@roadaid/shared';
import { NEWS_CHANNEL, NewslettersService } from '../src/notifications/newsletters.service';
import { NotificationsService } from '../src/notifications/notifications.service';

const admin = { id: 'admin-1', role: 'OPERATIONS' };
const dto = { title: 'Fuel prices are down', body: 'Fuel delivery now costs less across Abuja this week.', audience: 'CUSTOMERS' as const };

function setup({ lastSentAt, recipients = 2, users = [{ id: 'u1' }, { id: 'u2' }] }: { lastSentAt?: Date; recipients?: number; users?: Array<{ id: string }> } = {}) {
  const tx = {
    $queryRaw: jest.fn().mockResolvedValue([]),
    newsletter: { findFirst: jest.fn().mockResolvedValue(lastSentAt ? { createdAt: lastSentAt } : null), create: jest.fn(async ({ data }) => ({ id: 'n1', ...data })) },
    user: { count: jest.fn().mockResolvedValue(recipients) },
  };
  const prisma = {
    $transaction: jest.fn(async (fn: (client: typeof tx) => unknown) => fn(tx)),
    user: { findMany: jest.fn().mockResolvedValueOnce(users).mockResolvedValue([]), count: jest.fn().mockResolvedValue(3), update: jest.fn() },
    notification: { createMany: jest.fn().mockResolvedValue({ count: users.length }) },
    newsletter: { update: jest.fn().mockResolvedValue({}), findFirst: jest.fn().mockResolvedValue(null), findMany: jest.fn() },
  };
  const audit = { log: jest.fn() };
  const notifications = { pushMany: jest.fn().mockResolvedValue(undefined) };
  const service = new NewslettersService(prisma as never, audit as never, notifications as never);
  jest.spyOn(service, 'deliver');
  return { tx, prisma, audit, notifications, service };
}

describe('Push newsletters', () => {
  it('sends only to active, opted-in users of the chosen audience and audits it', async () => {
    const { service, tx, audit } = setup();
    const sent = await service.send(dto, admin);
    expect(tx.user.count).toHaveBeenCalledWith({ where: { status: UserStatus.ACTIVE, marketingOptIn: true, role: { in: [Role.CUSTOMER] } } });
    expect(sent).toMatchObject({ recipientCount: 2, sentBy: 'admin-1', audience: 'CUSTOMERS' });
    expect(audit.log).toHaveBeenCalledWith(expect.objectContaining({ action: 'NEWSLETTER_SENT', entityId: 'n1' }));
  });

  it('allows only one newsletter a week', async () => {
    const { service, tx } = setup({ lastSentAt: new Date(Date.now() - 2 * 24 * 3600 * 1000) });
    await expect(service.send(dto, admin)).rejects.toBeInstanceOf(ConflictException);
    expect(tx.newsletter.create).not.toHaveBeenCalled();
    const weekLater = setup({ lastSentAt: new Date(Date.now() - 8 * 24 * 3600 * 1000) });
    await expect(weekLater.service.send(dto, admin)).resolves.toMatchObject({ id: 'n1' });
  });

  it('refuses when nobody in the audience opted in', async () => {
    const { service } = setup({ recipients: 0 });
    await expect(service.send(dto, admin)).rejects.toBeInstanceOf(BadRequestException);
  });

  it('writes inbox rows, pushes on the quiet news channel and marks the newsletter sent', async () => {
    const { service, prisma, notifications } = setup();
    await service.deliver('n1', dto);
    expect(prisma.notification.createMany).toHaveBeenCalledWith({ data: [expect.objectContaining({ userId: 'u1', title: dto.title }), expect.objectContaining({ userId: 'u2' })] });
    expect(notifications.pushMany).toHaveBeenCalledWith(['u1', 'u2'], expect.objectContaining({ channel: NEWS_CHANNEL, data: { type: 'NEWSLETTER', newsletterId: 'n1' } }));
    expect(prisma.newsletter.update).toHaveBeenCalledWith({ where: { id: 'n1' }, data: expect.objectContaining({ status: 'SENT' }) });
  });

  it('marks the newsletter failed when delivery breaks', async () => {
    const { service, prisma } = setup();
    prisma.notification.createMany.mockRejectedValueOnce(new Error('db down'));
    await service.deliver('n1', dto);
    expect(prisma.newsletter.update).toHaveBeenCalledWith({ where: { id: 'n1' }, data: expect.objectContaining({ status: 'FAILED' }) });
  });

  it('keeps messages short enough for a lock screen', () => {
    expect(newsletterSchema.safeParse({ ...dto, title: 'x'.repeat(66) }).success).toBe(false);
    expect(newsletterSchema.safeParse({ ...dto, body: 'x'.repeat(241) }).success).toBe(false);
    expect(newsletterSchema.safeParse({ ...dto, audience: 'ADMINS' }).success).toBe(false);
  });
});

describe('News and offers opt-in', () => {
  it('records the consent time and clears it on opt-out', async () => {
    const prisma = { user: { update: jest.fn(), findUnique: jest.fn().mockResolvedValue({ marketingOptIn: true, marketingOptInAt: new Date() }) } };
    const service = new NotificationsService(prisma as never, {} as never);
    await service.setPreferences('u1', true);
    expect(prisma.user.update).toHaveBeenCalledWith({ where: { id: 'u1' }, data: { marketingOptIn: true, marketingOptInAt: expect.any(Date) } });
    await service.setPreferences('u1', false);
    expect(prisma.user.update).toHaveBeenLastCalledWith({ where: { id: 'u1' }, data: { marketingOptIn: false, marketingOptInAt: null } });
  });
});
