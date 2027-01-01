import { Injectable, Logger } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { PrismaService } from '../prisma/prisma.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

@Injectable()
export class NotificationsService {
  private readonly logger = new Logger(NotificationsService.name);
  constructor(private readonly prisma: PrismaService, private readonly realtime: RealtimeGateway) {}

  list(userId: string) {
    return this.prisma.notification.findMany({
      where: { userId },
      orderBy: { createdAt: 'desc' },
      take: 100,
    });
  }

  async markRead(userId: string, id: string) {
    await this.prisma.notification.updateMany({
      where: { id, userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { id, read: true };
  }

  async markAllRead(userId: string) {
    const result = await this.prisma.notification.updateMany({
      where: { userId, readAt: null },
      data: { readAt: new Date() },
    });
    return { updated: result.count };
  }

  /** Opt-in state for news and offers. */
  async preferences(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { marketingOptIn: true, marketingOptInAt: true } });
    return { marketing: Boolean(user?.marketingOptIn), marketingSince: user?.marketingOptIn ? user.marketingOptInAt : null };
  }

  /** Records consent (or its withdrawal) with the time, as proof of opt-in. */
  async setPreferences(userId: string, marketing: boolean) {
    await this.prisma.user.update({ where: { id: userId }, data: { marketingOptIn: marketing, marketingOptInAt: marketing ? new Date() : null } });
    return this.preferences(userId);
  }

  /**
   * One push to many users, 100 messages per Expo request (Expo's limit). The inbox rows are written by
   * the caller in bulk; unregistered tokens are removed as with single sends.
   */
  async pushMany(userIds: string[], message: { title: string; body: string; data?: Prisma.InputJsonValue; channel?: string }) {
    if (!userIds.length || process.env.NODE_ENV === 'test') return;
    const tokens = (await this.prisma.deviceToken.findMany({ where: { userId: { in: userIds } }, select: { id: true, token: true } }))
      .filter(({ token }) => /^(ExponentPushToken|ExpoPushToken)\[.+\]$/.test(token));
    for (let start = 0; start < tokens.length; start += 100) {
      const chunk = tokens.slice(start, start + 100);
      try {
        const response = await fetch('https://exp.host/--/api/v2/push/send', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(chunk.map(({ token }) => ({ to: token, title: message.title, body: message.body, data: message.data, priority: 'default', channelId: message.channel }))),
        });
        if (!response.ok) { this.logger.warn(`Expo push returned HTTP ${response.status}`); continue; }
        const result = await response.json() as { data?: Array<{ details?: { error?: string } }> };
        const invalidIds = chunk.filter((_, index) => result.data?.[index]?.details?.error === 'DeviceNotRegistered').map(({ id }) => id);
        if (invalidIds.length) await this.prisma.deviceToken.deleteMany({ where: { id: { in: invalidIds } } });
      } catch (error) {
        this.logger.warn(`Push delivery failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      }
    }
  }

  async send(userId: string, message: { title: string; body: string; data?: Prisma.InputJsonValue; channel?: string; priority?: 'default' | 'high' }) {
    const notification = await this.prisma.notification.create({ data: { userId, title: message.title, body: message.body, data: message.data } });
    this.realtime.emitNotification(userId, notification);
    const tokens = await this.prisma.deviceToken.findMany({ where: { userId }, select: { id: true, token: true } });
    const expoTokens = tokens.filter(({ token }) => /^(ExponentPushToken|ExpoPushToken)\[.+\]$/.test(token));
    if (!expoTokens.length || process.env.NODE_ENV === 'test') return notification;
    try {
      // iPhones show a push silently unless it asks for a sound; Android uses the channel's own sound.
      const response = await fetch('https://exp.host/--/api/v2/push/send', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(expoTokens.map(({ token }) => ({ to: token, title: message.title, body: message.body, data: message.data, sound: 'default', priority: message.priority || 'default', channelId: message.channel }))),
      });
      if (!response.ok) this.logger.warn(`Expo push returned HTTP ${response.status}`);
      else {
        const result = await response.json() as { data?: Array<{ status?: string; details?: { error?: string } }> };
        const invalidIds = expoTokens.filter((_, index) => result.data?.[index]?.details?.error === 'DeviceNotRegistered').map(({ id }) => id);
        if (invalidIds.length) await this.prisma.deviceToken.deleteMany({ where: { id: { in: invalidIds } } });
      }
    } catch (error) {
      this.logger.warn(`Push delivery failed: ${error instanceof Error ? error.message : 'unknown error'}`);
    }
    return notification;
  }
}
