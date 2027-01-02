import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import { Prisma } from '@prisma/client';
import { ApprovalStatus, DocumentType, OnboardingStatus, ProviderAvailability } from '@roadaid/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { NotificationsService } from '../notifications/notifications.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

/** The checks an admin does by hand (on the map, in person, by phone) before approving a provider. */
export const REVIEW_CHECKS = ['LOCATION', 'EQUIPMENT', 'PHONE'] as const;
export type ReviewCheck = (typeof REVIEW_CHECKS)[number];
type CheckRecord = { by: string; byName: string | null; at: string };
type Admin = { id: string; role: string; ip?: string };

const DOCUMENT_LABELS: Record<string, string> = {
  NATIONAL_ID: 'National ID',
  DRIVERS_LICENCE: "driver's licence",
  VEHICLE_PAPERS: 'vehicle papers',
  EQUIPMENT_PHOTO: 'equipment photo',
  PROFILE_PHOTO: 'profile photo',
  OTHER: 'document',
};

/**
 * One decision per provider. Documents can be sent back one at a time with a reason (the provider gets a
 * push message and re-uploads in the app); approval needs every manual check ticked and no document
 * waiting for a new upload, and then approves the profile, its service and its pending documents together.
 */
@Injectable()
export class ProviderReviewService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly notifications: NotificationsService,
    private readonly realtime: RealtimeGateway,
  ) {}

  async setCheck(providerId: string, check: string, done: boolean, admin: Admin) {
    if (!REVIEW_CHECKS.includes(check as ReviewCheck)) throw new BadRequestException({ code: 'INVALID_REVIEW_CHECK', message: `Check must be one of ${REVIEW_CHECKS.join(', ')}` });
    const profile = await this.prisma.providerProfile.findUnique({ where: { userId: providerId }, select: { reviewChecks: true } });
    if (!profile) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Responder not found' });
    const before = this.checks(profile.reviewChecks);
    // Change only this one key in the database: admins tick several checks in quick succession, and a
    // read-modify-write of the whole object would let one tick overwrite another.
    let rows: Array<{ review_checks: Prisma.JsonValue }>;
    if (done) {
      const actor = await this.prisma.user.findUnique({ where: { id: admin.id }, select: { fullName: true } });
      const record: CheckRecord = { by: admin.id, byName: actor?.fullName ?? null, at: new Date().toISOString() };
      rows = await this.prisma.$queryRaw<Array<{ review_checks: Prisma.JsonValue }>>`
        UPDATE provider_profiles
        SET review_checks = jsonb_set(COALESCE(review_checks, '{}'::jsonb), ARRAY[${check}]::text[], ${JSON.stringify(record)}::jsonb, true), updated_at = now()
        WHERE user_id = ${providerId}::uuid
        RETURNING review_checks`;
    } else {
      rows = await this.prisma.$queryRaw<Array<{ review_checks: Prisma.JsonValue }>>`
        UPDATE provider_profiles
        SET review_checks = COALESCE(review_checks, '{}'::jsonb) - ${check}::text, updated_at = now()
        WHERE user_id = ${providerId}::uuid
        RETURNING review_checks`;
    }
    const after = this.checks(rows[0]?.review_checks ?? null);
    await this.audit.log({ actorId: admin.id, actorRole: admin.role, action: done ? 'PROVIDER_CHECK_DONE' : 'PROVIDER_CHECK_CLEARED', entityType: 'PROVIDER_PROFILE', entityId: providerId, before: { check, done: Boolean(before[check as ReviewCheck]) }, after: { check, done }, ip: admin.ip });
    this.realtime.emitProviderUpdated(providerId);
    return { reviewChecks: after };
  }

  async requestDocumentChange(documentId: string, reason: string | undefined, admin: Admin) {
    const note = reason?.trim();
    if (!note || note.length < 3) throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'Tell the responder what is wrong with the document' });
    const before = await this.prisma.providerDocument.findUnique({ where: { id: documentId } });
    if (!before) throw new NotFoundException({ code: 'DOCUMENT_NOT_FOUND', message: 'Document not found' });
    const after = await this.prisma.providerDocument.update({ where: { id: documentId }, data: { status: ApprovalStatus.REJECTED, note, reviewedBy: admin.id } });
    await this.audit.log({ actorId: admin.id, actorRole: admin.role, action: 'DOCUMENT_CHANGE_REQUESTED', entityType: 'PROVIDER_DOCUMENT', entityId: documentId, before: { status: before.status, note: before.note }, after: { status: after.status, note }, ip: admin.ip });
    const label = DOCUMENT_LABELS[before.docType] ?? 'document';
    await this.notifications.send(before.providerId, {
      title: `Please upload your ${label} again`,
      body: note,
      data: { type: 'DOCUMENT_CHANGE_REQUESTED', documentId, docType: before.docType },
      priority: 'high',
    });
    this.realtime.emitProviderUpdated(before.providerId);
    return after;
  }

  async undoDocumentChange(documentId: string, admin: Admin) {
    const before = await this.prisma.providerDocument.findUnique({ where: { id: documentId } });
    if (!before) throw new NotFoundException({ code: 'DOCUMENT_NOT_FOUND', message: 'Document not found' });
    if (before.status !== ApprovalStatus.REJECTED) return before;
    const after = await this.prisma.providerDocument.update({ where: { id: documentId }, data: { status: ApprovalStatus.PENDING, note: null, reviewedBy: admin.id } });
    await this.audit.log({ actorId: admin.id, actorRole: admin.role, action: 'DOCUMENT_CHANGE_WITHDRAWN', entityType: 'PROVIDER_DOCUMENT', entityId: documentId, before: { status: before.status, note: before.note }, after: { status: after.status }, ip: admin.ip });
    this.realtime.emitProviderUpdated(before.providerId);
    return after;
  }

  async approve(providerId: string, admin: Admin) {
    const profile = await this.prisma.providerProfile.findUnique({ where: { userId: providerId }, include: { services: true, documents: true } });
    if (!profile) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Responder not found' });
    if (profile.onboardingStatus === OnboardingStatus.APPROVED) throw new ConflictException({ code: 'ALREADY_APPROVED', message: 'This responder is already approved' });
    if (profile.onboardingStatus !== OnboardingStatus.SUBMITTED) throw new BadRequestException({ code: 'NOT_SUBMITTED', message: 'The responder has not submitted their application yet' });
    const checks = this.checks(profile.reviewChecks);
    const missing = REVIEW_CHECKS.filter((check) => !checks[check]);
    if (missing.length) throw new BadRequestException({ code: 'REVIEW_CHECKS_INCOMPLETE', message: 'Tick every check before approving', details: { missing } });
    const waiting = profile.documents.filter((doc) => doc.status === ApprovalStatus.REJECTED);
    if (waiting.length) throw new BadRequestException({ code: 'DOCUMENTS_NEED_UPLOAD', message: 'Some documents are waiting for a new upload', details: { documentIds: waiting.map((doc) => doc.id) } });
    if (!profile.documents.some((doc) => doc.docType === DocumentType.NATIONAL_ID || doc.docType === DocumentType.DRIVERS_LICENCE)) throw new BadRequestException({ code: 'ID_DOCUMENT_REQUIRED', message: 'The responder has no identity document' });
    if (!profile.services.length) throw new BadRequestException({ code: 'ONE_SERVICE_REQUIRED', message: 'The responder has not chosen a service' });

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.providerDocument.updateMany({ where: { providerId, status: ApprovalStatus.PENDING }, data: { status: ApprovalStatus.APPROVED, reviewedBy: admin.id } }),
      this.prisma.providerService.updateMany({ where: { providerId }, data: { status: ApprovalStatus.APPROVED, approvedBy: admin.id, approvedAt: now, rejectionReason: null } }),
      this.prisma.providerProfile.update({ where: { userId: providerId }, data: { onboardingStatus: OnboardingStatus.APPROVED, reviewedBy: admin.id, reviewedAt: now, rejectionReason: null } }),
    ]);
    await this.audit.log({ actorId: admin.id, actorRole: admin.role, action: 'PROVIDER_APPROVED', entityType: 'PROVIDER_PROFILE', entityId: providerId, before: { onboardingStatus: profile.onboardingStatus }, after: { onboardingStatus: OnboardingStatus.APPROVED, checks }, ip: admin.ip });
    await this.notifications.send(providerId, { title: 'You are approved', body: 'Your RoadAid responder account is ready. Go online to start receiving jobs.', data: { type: 'PROVIDER_APPROVED' }, priority: 'high' });
    this.realtime.emitProviderUpdated(providerId);
    return { providerId, onboardingStatus: OnboardingStatus.APPROVED };
  }

  async reject(providerId: string, reason: string | undefined, admin: Admin) {
    const why = reason?.trim();
    if (!why || why.length < 3) throw new BadRequestException({ code: 'REASON_REQUIRED', message: 'Give the responder a reason' });
    const profile = await this.prisma.providerProfile.findUnique({ where: { userId: providerId } });
    if (!profile) throw new NotFoundException({ code: 'PROVIDER_NOT_FOUND', message: 'Responder not found' });
    if (profile.onboardingStatus === OnboardingStatus.APPROVED) throw new ConflictException({ code: 'USE_SUSPEND', message: 'This responder is already approved. Suspend them instead.' });
    await this.prisma.$transaction([
      this.prisma.providerService.updateMany({ where: { providerId }, data: { status: ApprovalStatus.REJECTED, approvedBy: admin.id, approvedAt: null, rejectionReason: why } }),
      this.prisma.providerProfile.update({ where: { userId: providerId }, data: { onboardingStatus: OnboardingStatus.REJECTED, availability: ProviderAvailability.OFFLINE, reviewedBy: admin.id, reviewedAt: new Date(), rejectionReason: why } }),
    ]);
    await this.audit.log({ actorId: admin.id, actorRole: admin.role, action: 'PROVIDER_REJECTED', entityType: 'PROVIDER_PROFILE', entityId: providerId, before: { onboardingStatus: profile.onboardingStatus }, after: { onboardingStatus: OnboardingStatus.REJECTED, rejectionReason: why }, ip: admin.ip });
    await this.notifications.send(providerId, { title: 'Your application was not approved', body: why, data: { type: 'PROVIDER_REJECTED' }, priority: 'high' });
    this.realtime.emitProviderUpdated(providerId);
    return { providerId, onboardingStatus: OnboardingStatus.REJECTED };
  }

  private checks(value: Prisma.JsonValue | null | undefined): Partial<Record<ReviewCheck, CheckRecord>> {
    return value && typeof value === 'object' && !Array.isArray(value) ? ({ ...(value as Record<string, CheckRecord>) } as Partial<Record<ReviewCheck, CheckRecord>>) : {};
  }
}
