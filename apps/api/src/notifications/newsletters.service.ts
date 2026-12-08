import { BadRequestException, ConflictException, Injectable, Logger } from '@nestjs/common';
import { NewsletterAudience, Prisma } from '@prisma/client';
import { Role, UserStatus, type NewsletterDto } from '@roadaid/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from './notifications.service';

/** At most one newsletter in this many days, so news never drowns out job and request alerts. */
export const NEWSLETTER_MIN_GAP_DAYS = 7;
/** Android channel for news: normal importance, separate from the high-importance "offers" channel. */
export const NEWS_CHANNEL = 'news';
const BATCH = 500;

const ROLES: Record<NewsletterAudience, Role[]> = {
  CUSTOMERS: [Role.CUSTOMER],
  PROVIDERS: [Role.PROVIDER],
  EVERYONE: [Role.CUSTOMER, Role.PROVIDER],
};

/**
 * Push newsletters from Operations (client request, 8 Dec 2026). Only users who opted in receive them
 * (Apple 4.5.4, NDPA marketing consent); each recipient also gets the message in their in-app inbox.
 */
@Injectable()
export class NewslettersService {
  private readonly logger = new Logger(NewslettersService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
  ) {}

  private recipients(audience: NewsletterAudience): Prisma.UserWhereInput {
    return { status: UserStatus.ACTIVE, marketingOptIn: true, role: { in: ROLES[audience] } };
  }

  /** How many people a send would reach, per audience, and when the next send is allowed. */
  async overview() {
    const [customers, providers, last] = await Promise.all([
      this.prisma.user.count({ where: this.recipients('CUSTOMERS') }),
      this.prisma.user.count({ where: this.recipients('PROVIDERS') }),
      this.prisma.newsletter.findFirst({ where: { status: { not: 'FAILED' } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } }),
    ]);
    return {
      audience: { CUSTOMERS: customers, PROVIDERS: providers, EVERYONE: customers + providers },
      nextAllowedAt: last ? this.nextAllowed(last.createdAt).toISOString() : null,
      minGapDays: NEWSLETTER_MIN_GAP_DAYS,
    };
  }

  list() {
    return this.prisma.newsletter.findMany({ orderBy: { createdAt: 'desc' }, take: 20 });
  }

  async send(dto: NewsletterDto, admin: { id: string; role: string; ip?: string }) {
    const newsletter = await this.prisma.$transaction(async (tx) => {
      // One send at a time, so two admins pressing Send together cannot both pass the weekly limit.
      await tx.$queryRaw`SELECT pg_advisory_xact_lock(hashtext('roadaid-newsletter'))::text`;
      const last = await tx.newsletter.findFirst({ where: { status: { not: 'FAILED' } }, orderBy: { createdAt: 'desc' }, select: { createdAt: true } });
      if (last && this.nextAllowed(last.createdAt) > new Date())
        throw new ConflictException({ code: 'NEWSLETTER_TOO_SOON', message: `Only one newsletter every ${NEWSLETTER_MIN_GAP_DAYS} days`, details: { nextAllowedAt: this.nextAllowed(last.createdAt).toISOString() } });
      const recipientCount = await tx.user.count({ where: this.recipients(dto.audience) });
      if (!recipientCount) throw new BadRequestException({ code: 'NO_RECIPIENTS', message: 'Nobody in this audience has turned on news and offers yet' });
      return tx.newsletter.create({ data: { title: dto.title, body: dto.body, audience: dto.audience, recipientCount, sentBy: admin.id } });
    });
    await this.audit.log({ actorId: admin.id, actorRole: admin.role, action: 'NEWSLETTER_SENT', entityType: 'NEWSLETTER', entityId: newsletter.id, after: { audience: dto.audience, recipientCount: newsletter.recipientCount, title: dto.title }, ip: admin.ip });
    // Delivery continues after the response: a large audience takes a while, and the admin sees the status.
    void this.deliver(newsletter.id, dto);
    return newsletter;
  }

  /** Writes inbox rows and pushes in batches; marks the newsletter SENT or FAILED. */
  async deliver(newsletterId: string, dto: NewsletterDto) {
    const data = { type: 'NEWSLETTER', newsletterId } as Prisma.InputJsonValue;
    try {
      let cursor: string | undefined;
      for (;;) {
        const users = await this.prisma.user.findMany({
          where: this.recipients(dto.audience),
          select: { id: true },
          orderBy: { id: 'asc' },
          take: BATCH,
          ...(cursor ? { skip: 1, cursor: { id: cursor } } : {}),
        });
        if (!users.length) break;
        const ids = users.map((user) => user.id);
        await this.prisma.notification.createMany({ data: ids.map((userId) => ({ userId, title: dto.title, body: dto.body, data })) });
        await this.notifications.pushMany(ids, { title: dto.title, body: dto.body, data, channel: NEWS_CHANNEL });
        cursor = ids[ids.length - 1];
        if (users.length < BATCH) break;
      }
      await this.prisma.newsletter.update({ where: { id: newsletterId }, data: { status: 'SENT', completedAt: new Date() } });
    } catch (error) {
      this.logger.error(`Newsletter ${newsletterId} failed: ${error instanceof Error ? error.message : 'unknown error'}`);
      await this.prisma.newsletter.update({ where: { id: newsletterId }, data: { status: 'FAILED', completedAt: new Date() } }).catch(() => undefined);
    }
  }

  private nextAllowed(lastSentAt: Date) {
    return new Date(lastSentAt.getTime() + NEWSLETTER_MIN_GAP_DAYS * 24 * 60 * 60 * 1000);
  }
}
