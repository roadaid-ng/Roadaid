import { BadRequestException, ConflictException, Inject, Injectable, Logger, NotFoundException } from '@nestjs/common';
import * as crypto from 'crypto';
import { Role, UserStatus } from '@roadaid/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import type { StorageService } from '../storage/storage.interface';

/** Requests still in progress: the account cannot be deleted until they finish or are cancelled. */
const ACTIVE_REQUEST_STATUSES = ['REQUESTED', 'SEARCHING', 'ASSIGNED', 'EN_ROUTE', 'ARRIVED', 'IN_PROGRESS', 'ESCALATED'] as const;
/** A provider holding an offer or on a job cannot leave mid-dispatch. */
const BUSY_AVAILABILITY = ['RESERVED', 'BUSY'] as const;

/**
 * In-app account deletion (App Store guideline 5.1.1(v), Google Play account deletion policy, NDPA).
 *
 * Personal data is erased: name, phone number, email, PIN, sessions, remembered phones, push tokens, saved
 * vehicles, notifications, and for providers the business details, documents (files included), bank accounts
 * and location history. Completed requests, payments, ledger entries, payouts and support cases stay as
 * financial and service records, tied to an anonymous user, with the contact details on them removed.
 * The phone number is freed, so signing up again with it creates a new, empty account.
 */
@Injectable()
export class AccountDeletionService {
  private readonly logger = new Logger(AccountDeletionService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    @Inject('STORAGE_SERVICE') private readonly storage: StorageService,
  ) {}

  /** `admin` is set when Operations deletes an account on request (email to the privacy address). */
  async deleteAccount(userId: string, ip?: string, admin?: { id: string; role: string }) {
    const user = await this.prisma.user.findUnique({
      where: { id: userId },
      select: { id: true, role: true, status: true, phone: true, providerProfile: { select: { availability: true } } },
    });
    if (!user || user.status === UserStatus.DELETED) throw new NotFoundException({ code: 'USER_NOT_FOUND', message: 'Account not found' });
    if (user.role === Role.ADMIN)
      throw new BadRequestException({ code: 'ADMIN_ACCOUNT', message: 'Admin accounts are removed by a super admin, not from the app' });

    const active = await this.prisma.serviceRequest.count({
      where: { OR: [{ customerId: userId }, { providerId: userId }], status: { in: [...ACTIVE_REQUEST_STATUSES] } },
    });
    const availability = user.providerProfile?.availability;
    if (active > 0 || (availability && (BUSY_AVAILABILITY as readonly string[]).includes(availability)))
      throw new ConflictException({
        code: 'ACCOUNT_HAS_ACTIVE_REQUEST',
        message: 'Finish or cancel your current request before deleting your account.',
      });

    const documents = user.providerProfile
      ? await this.prisma.providerDocument.findMany({ where: { providerId: userId }, select: { storageKey: true } })
      : [];
    // Fits users.phone (20 chars), never a real E.164 number, and keeps the unique index happy.
    const placeholderPhone = `deleted-${crypto.randomBytes(6).toString('hex')}`;

    await this.prisma.$transaction(async (tx) => {
      await tx.refreshToken.deleteMany({ where: { userId } });
      await tx.trustedDevice.deleteMany({ where: { userId } });
      await tx.deviceToken.deleteMany({ where: { userId } });
      await tx.notification.deleteMany({ where: { userId } });
      await tx.otpCode.deleteMany({ where: { phone: user.phone } });
      // Past requests keep their vehicle snapshot; the saved vehicles themselves go.
      await tx.serviceRequest.updateMany({ where: { customerId: userId }, data: { vehicleId: null, pickupNote: null, beneficiaryName: null, beneficiaryPhone: null, shareToken: null } });
      await tx.customerVehicle.deleteMany({ where: { customerId: userId } });
      if (user.providerProfile) {
        await tx.providerDocument.deleteMany({ where: { providerId: userId } });
        await tx.providerBankAccount.deleteMany({ where: { providerId: userId } });
        await tx.providerLocation.deleteMany({ where: { providerId: userId } });
        await tx.providerLocationHistory.deleteMany({ where: { providerId: userId } });
        await tx.providerProfile.update({
          where: { userId },
          data: { availability: 'OFFLINE', businessName: null, address: null, vehicleMake: null, vehicleModel: null, vehiclePlate: null, equipmentNotes: null },
        });
      }
      await tx.user.update({
        where: { id: userId },
        data: { status: UserStatus.DELETED, phone: placeholderPhone, email: null, fullName: null, avatarUrl: null, pinHash: null, pinSetAt: null, pinFailedAttempts: 0, marketingOptIn: false, marketingOptInAt: null },
      });
    });

    // Files after the database: a failed file delete must not leave the account half-deleted.
    for (const doc of documents) {
      await this.storage.delete(doc.storageKey).catch((error: Error) => this.logger.warn(`Could not delete a document file: ${error.message}`));
    }
    await this.audit.log({ actorId: admin?.id ?? userId, actorRole: admin?.role ?? user.role, action: 'ACCOUNT_DELETED', entityType: 'USER', entityId: userId, after: { by: admin ? 'ADMIN' : 'SELF' }, ip });
    return { success: true };
  }
}
