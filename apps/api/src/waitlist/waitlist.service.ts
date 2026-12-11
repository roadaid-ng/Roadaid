import { Injectable, NotFoundException } from '@nestjs/common';
import { WAITLIST_CITIES, type WaitlistSignupDto } from '@roadaid/shared';
import { AuditService } from '../audit/audit.service';
import { PrismaService } from '../prisma/prisma.service';

/** The same answer whether the number is new, already listed or a bot: it never reveals who signed up. */
export const WAITLIST_THANKS = { ok: true, message: "You're on the list." } as const;

@Injectable()
export class WaitlistService {
  constructor(private readonly prisma: PrismaService, private readonly audit: AuditService) {}

  async join(dto: WaitlistSignupDto) {
    // The hidden "website" field is invisible to people; only form-filling bots put something in it.
    if (dto.website?.trim()) return WAITLIST_THANKS;
    // Signing up twice for the same city keeps the first entry (unique phone + city).
    await this.prisma.waitlistEntry.createMany({ data: [{ phone: dto.phone, city: dto.city }], skipDuplicates: true });
    return WAITLIST_THANKS;
  }

  /** Counts per city (every listed city, zero included) and the newest entries, optionally for one city. */
  async list(city?: string) {
    const where = city && (WAITLIST_CITIES as readonly string[]).includes(city) ? { city } : {};
    const [grouped, entries, total] = await Promise.all([
      this.prisma.waitlistEntry.groupBy({ by: ['city'], _count: { _all: true } }),
      this.prisma.waitlistEntry.findMany({ where, orderBy: { createdAt: 'desc' }, take: 1000, select: { id: true, phone: true, city: true, createdAt: true } }),
      this.prisma.waitlistEntry.count(),
    ]);
    const counts = WAITLIST_CITIES.map((name) => ({ city: name, count: grouped.find((row) => row.city === name)?._count._all ?? 0 }));
    return { total, counts, entries };
  }

  /** Removes an entry when the person asks (privacy); audited. */
  async remove(id: string, admin: { id: string; role: string; ip?: string }) {
    const entry = await this.prisma.waitlistEntry.findUnique({ where: { id } });
    if (!entry) throw new NotFoundException({ code: 'WAITLIST_ENTRY_NOT_FOUND', message: 'That waitlist entry no longer exists' });
    await this.prisma.waitlistEntry.delete({ where: { id } });
    await this.audit.log({ actorId: admin.id, actorRole: admin.role, action: 'WAITLIST_ENTRY_DELETED', entityType: 'WAITLIST_ENTRY', entityId: id, before: { city: entry.city }, ip: admin.ip });
    return { ok: true };
  }
}
