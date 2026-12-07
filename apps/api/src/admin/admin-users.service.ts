import { BadRequestException, ConflictException, Injectable, NotFoundException } from '@nestjs/common';
import * as argon2 from 'argon2';
import { z } from 'zod';
import { AdminRole, phoneSchema, Role, UserStatus } from '@roadaid/shared';
import { PrismaService } from '../prisma/prisma.service';
import { AuditService } from '../audit/audit.service';
import { RealtimeGateway } from '../realtime/realtime.gateway';

type Actor = { id: string; role: string; ip?: string };

export const createAdminUserSchema = z
  .object({
    fullName: z.string().trim().min(2, 'Enter the full name').max(255),
    email: z.string().trim().toLowerCase().email('Enter a valid email address').max(255),
    phone: phoneSchema,
    adminRole: z.nativeEnum(AdminRole),
    password: z.string().min(10, 'The password must be at least 10 characters').max(128),
  })
  .strict();
export type CreateAdminUserDto = z.infer<typeof createAdminUserSchema>;
export const adminPasswordSchema = z.object({ password: createAdminUserSchema.shape.password }).strict();

const PUBLIC_FIELDS = { id: true, fullName: true, email: true, phone: true, adminRole: true, status: true, lastLoginAt: true, createdAt: true } as const;

/** Lets a super admin add staff to the admin portal, change their role, reset their password and turn their access off or on. */
@Injectable()
export class AdminUsersService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly audit: AuditService,
    private readonly realtime: RealtimeGateway,
  ) {}

  list() {
    return this.prisma.user.findMany({ where: { role: Role.ADMIN, status: { not: UserStatus.DELETED } }, select: PUBLIC_FIELDS, orderBy: { createdAt: 'asc' } });
  }

  async create(dto: CreateAdminUserDto, actor: Actor) {
    const clash = await this.prisma.user.findFirst({ where: { OR: [{ email: dto.email }, { phone: dto.phone }] }, select: { email: true } });
    if (clash) throw new ConflictException({ code: 'ADMIN_USER_EXISTS', message: clash.email === dto.email ? 'Someone already uses this email address' : 'Someone already uses this phone number' });
    const passwordHash = await argon2.hash(dto.password, { type: argon2.argon2id });
    const user = await this.prisma.user.create({
      data: { role: Role.ADMIN, adminRole: dto.adminRole, fullName: dto.fullName, email: dto.email, phone: dto.phone, passwordHash, status: UserStatus.ACTIVE },
      select: PUBLIC_FIELDS,
    });
    await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'ADMIN_USER_CREATED', entityType: 'USER', entityId: user.id, after: { email: user.email, adminRole: user.adminRole }, ip: actor.ip });
    return user;
  }

  async setRole(userId: string, adminRole: AdminRole, actor: Actor) {
    if (!Object.values(AdminRole).includes(adminRole)) throw new BadRequestException({ code: 'INVALID_ADMIN_ROLE', message: 'Choose Super admin, Operations or Finance' });
    const before = await this.findAdmin(userId);
    if (userId === actor.id) throw new BadRequestException({ code: 'CANNOT_CHANGE_SELF', message: 'You cannot change your own role' });
    if (before.adminRole === AdminRole.SUPER_ADMIN && adminRole !== AdminRole.SUPER_ADMIN) await this.ensureAnotherSuperAdmin(userId);
    const after = await this.prisma.user.update({ where: { id: userId }, data: { adminRole }, select: PUBLIC_FIELDS });
    await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'ADMIN_USER_ROLE_CHANGED', entityType: 'USER', entityId: userId, before: { adminRole: before.adminRole }, after: { adminRole }, ip: actor.ip });
    return after;
  }

  async setActive(userId: string, active: boolean, actor: Actor) {
    const before = await this.findAdmin(userId);
    if (userId === actor.id) throw new BadRequestException({ code: 'CANNOT_CHANGE_SELF', message: 'You cannot turn off your own access' });
    if (!active && before.adminRole === AdminRole.SUPER_ADMIN && before.status === UserStatus.ACTIVE) await this.ensureAnotherSuperAdmin(userId);
    const status = active ? UserStatus.ACTIVE : UserStatus.SUSPENDED;
    const after = await this.prisma.user.update({ where: { id: userId }, data: { status }, select: PUBLIC_FIELDS });
    if (!active) await this.signOut(userId);
    await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: active ? 'ADMIN_USER_ENABLED' : 'ADMIN_USER_DISABLED', entityType: 'USER', entityId: userId, before: { status: before.status }, after: { status }, ip: actor.ip });
    return after;
  }

  async resetPassword(userId: string, password: string, actor: Actor) {
    await this.findAdmin(userId);
    const passwordHash = await argon2.hash(password, { type: argon2.argon2id });
    await this.prisma.user.update({ where: { id: userId }, data: { passwordHash } });
    if (userId !== actor.id) await this.signOut(userId);
    await this.audit.log({ actorId: actor.id, actorRole: actor.role, action: 'ADMIN_USER_PASSWORD_RESET', entityType: 'USER', entityId: userId, ip: actor.ip });
    return { success: true };
  }

  private async signOut(userId: string) {
    await this.prisma.refreshToken.updateMany({ where: { userId, revokedAt: null }, data: { revokedAt: new Date() } });
    this.realtime.disconnectUser(userId);
  }

  private async findAdmin(userId: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { id: true, role: true, adminRole: true, status: true } });
    if (!user || user.role !== Role.ADMIN || user.status === UserStatus.DELETED) throw new NotFoundException({ code: 'ADMIN_USER_NOT_FOUND', message: 'Admin user not found' });
    return user;
  }

  /** The portal must always keep at least one working super admin, or nobody could manage access again. */
  private async ensureAnotherSuperAdmin(excludingId: string) {
    const others = await this.prisma.user.count({ where: { role: Role.ADMIN, adminRole: AdminRole.SUPER_ADMIN, status: UserStatus.ACTIVE, id: { not: excludingId } } });
    if (!others) throw new BadRequestException({ code: 'LAST_SUPER_ADMIN', message: 'Add another super admin first. The portal needs at least one.' });
  }
}
