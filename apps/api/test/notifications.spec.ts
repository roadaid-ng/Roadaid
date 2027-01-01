import { NotificationsService } from '../src/notifications/notifications.service';

describe('NotificationsService inbox ownership', () => {
  const prisma = {
    notification: {
      findMany: jest.fn(),
      updateMany: jest.fn(),
    },
  };
  const service = new NotificationsService(prisma as never, {} as never);

  beforeEach(() => jest.clearAllMocks());

  it('lists only the authenticated user notifications newest first', async () => {
    prisma.notification.findMany.mockResolvedValue([]);
    await service.list('user-1');
    expect(prisma.notification.findMany).toHaveBeenCalledWith({
      where: { userId: 'user-1' },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  });

  it('cannot mark another user notification as read', async () => {
    prisma.notification.updateMany.mockResolvedValue({ count: 0 });
    await service.markRead('user-1', 'notification-2');
    expect(prisma.notification.updateMany).toHaveBeenCalledWith({
      where: { id: 'notification-2', userId: 'user-1', readAt: null },
      data: { readAt: expect.any(Date) },
    });
  });
});

describe('Push sound', () => {
  const env = process.env.NODE_ENV;
  const realFetch = global.fetch;
  afterEach(() => { process.env.NODE_ENV = env; global.fetch = realFetch; });

  it('asks for a sound, because iPhones show a push silently without one', async () => {
    process.env.NODE_ENV = 'development';
    const fetchMock = jest.fn().mockResolvedValue({ ok: true, json: async () => ({ data: [{ status: 'ok' }] }) });
    global.fetch = fetchMock as unknown as typeof fetch;
    const prisma = {
      notification: { create: jest.fn().mockResolvedValue({ id: 'n1' }) },
      deviceToken: { findMany: jest.fn().mockResolvedValue([{ id: 'd1', token: 'ExponentPushToken[abc]' }]) },
    };
    const service = new NotificationsService(prisma as never, { emitNotification: jest.fn() } as never);
    await service.send('provider-1', { title: 'New RoadAid offer', body: 'Nearby', channel: 'offers', priority: 'high' });
    const [message] = JSON.parse(fetchMock.mock.calls[0][1].body);
    expect(message).toMatchObject({ sound: 'default', channelId: 'offers', priority: 'high' });
  });
});
