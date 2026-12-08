import {
  Injectable,
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
  Logger,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import * as jwt from 'jsonwebtoken';
import type { SignOptions } from 'jsonwebtoken';
import * as crypto from 'crypto';
import { PrismaService } from '../prisma/prisma.service';
import { SmsService } from './sms/sms.service';
import { parseStoreReviewLogins } from './store-review-logins';

export { parseStoreReviewLogins } from './store-review-logins';
import { Role, UserStatus, DeviceTokenDto } from '@roadaid/shared';

/** Wrong PINs allowed before PIN sign-in stops and an SMS code is needed. */
export const PIN_MAX_ATTEMPTS = 5;
/** How long after rotation the previous refresh token may still be exchanged (concurrent refresh, lost response). */
export const REFRESH_ROTATION_GRACE_MS = 2 * 60 * 1000;


@Injectable()
export class AuthService {
  private readonly logger = new Logger(AuthService.name);

  constructor(
    private readonly prisma: PrismaService,
    private readonly smsService: SmsService,
  ) {}

  // Request OTP
  async requestOtp(phone: string): Promise<{ success: boolean; message: string }> {
    const now = new Date();
    const tenMinutesAgo = new Date(now.getTime() - 10 * 60 * 1000);

    // Rate-limit: 3 requests per 10 min per phone
    const recentCount = await this.prisma.otpCode.count({
      where: {
        phone,
        createdAt: { gte: tenMinutesAgo },
      },
    });

    if (recentCount >= 3) {
      throw new BadRequestException({
        code: 'OTP_RATE_LIMIT_EXCEEDED',
        message: 'Too many OTP requests. Please wait 10 minutes before requesting again.',
      });
    }

    // Determine code
    const reviewCode = parseStoreReviewLogins(process.env.STORE_REVIEW_LOGINS).get(phone);
    const isDev = process.env.NODE_ENV !== 'production';
    const devFixedCode = process.env.OTP_DEV_FIXED_CODE || '123456';
    const otp = reviewCode ?? (isDev ? devFixedCode : crypto.randomInt(100000, 1000000).toString());

    const codeHash = await argon2.hash(otp);
    const ttlSeconds = parseInt(process.env.OTP_TTL_SECONDS || '600', 10);
    const expiresAt = new Date(now.getTime() + ttlSeconds * 1000);

    const otpRecord = await this.prisma.otpCode.create({
      data: {
        phone,
        codeHash,
        purpose: 'LOGIN',
        expiresAt,
        attempts: 0,
      },
    });

    // A store-review number has no phone behind it: its code is in the review notes, so send nothing.
    if (reviewCode) {
      this.logger.log('OTP requested for a store-review number; no SMS sent');
      return { success: true, message: 'OTP sent successfully' };
    }

    const delivered = await this.smsService.sendOtp(phone, otp);
    if (!delivered) {
      await this.prisma.otpCode.delete({ where: { id: otpRecord.id } });
      throw new ServiceUnavailableException({
        code: 'OTP_DELIVERY_FAILED',
        message: 'We could not send a verification code right now. Please try again shortly.',
      });
    }

    return {
      success: true,
      message: 'OTP sent successfully',
    };
  }

  // Verify OTP
  async verifyOtp(phone: string, code: string, deviceInfo?: string) {
    const now = new Date();

    const otpRecord = await this.prisma.otpCode.findFirst({
      where: {
        phone,
        purpose: 'LOGIN',
        consumedAt: null,
      },
      orderBy: { createdAt: 'desc' },
    });

    if (!otpRecord) {
      throw new BadRequestException({
        code: 'NO_PENDING_OTP',
        message: 'No pending OTP found for this phone number. Please request a new code.',
      });
    }

    if (otpRecord.attempts >= 5) {
      throw new BadRequestException({
        code: 'OTP_MAX_ATTEMPTS_EXCEEDED',
        message: 'Maximum OTP verification attempts exceeded. Please request a new code.',
      });
    }

    if (now > otpRecord.expiresAt) {
      throw new BadRequestException({
        code: 'OTP_EXPIRED',
        message: 'OTP code has expired. Please request a new code.',
      });
    }

    const isValid = await argon2.verify(otpRecord.codeHash, code);
    if (!isValid) {
      await this.prisma.otpCode.update({
        where: { id: otpRecord.id },
        data: { attempts: { increment: 1 } },
      });
      throw new UnauthorizedException({
        code: 'INVALID_OTP_CODE',
        message: 'Incorrect verification code. Please try again.',
      });
    }

    // Atomically consume the code so concurrent verification attempts cannot both succeed.
    const consumed = await this.prisma.otpCode.updateMany({
      where: { id: otpRecord.id, consumedAt: null },
      data: { consumedAt: now },
    });
    if (consumed.count !== 1) {
      throw new UnauthorizedException({
        code: 'OTP_ALREADY_CONSUMED',
        message: 'This verification code has already been used. Please request a new code.',
      });
    }

    // Find or create user
    let user = await this.prisma.user.findUnique({
      where: { phone },
    });

    let isNewUser = false;
    if (!user) {
      isNewUser = true;
      user = await this.prisma.user.create({
        data: {
          phone,
          role: Role.CUSTOMER,
          status: UserStatus.ACTIVE,
        },
      });
    } else {
      if (user.status !== UserStatus.ACTIVE) {
        throw new UnauthorizedException({
          code: 'ACCOUNT_SUSPENDED',
          message: 'This account is suspended or inactive.',
        });
      }
      // A code from the phone itself also unlocks a PIN locked by wrong guesses.
      await this.prisma.user.update({
        where: { id: user.id },
        data: { lastLoginAt: now, pinFailedAttempts: 0 },
      });
    }

    const tokens = await this.generateTokens(user.id, user.role, user.adminRole, deviceInfo);
    const deviceKey = await this.trustDevice(user.id, deviceInfo);

    return {
      ...tokens,
      deviceKey,
      isNewUser,
      user: {
        id: user.id,
        phone: user.phone,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        adminRole: user.adminRole,
        avatarUrl: user.avatarUrl,
        status: user.status,
        hasPin: Boolean(user.pinHash),
      },
    };
  }

  /** Sets or replaces the signed-in customer's or provider's PIN. A forgotten PIN is reset by signing in with an SMS code and setting a new one. */
  async setPin(userId: string, pin: string) {
    const user = await this.prisma.user.findUnique({ where: { id: userId }, select: { role: true } });
    if (!user || user.role === Role.ADMIN) {
      throw new BadRequestException({ code: 'PIN_NOT_AVAILABLE', message: 'Administrators sign in with email and password' });
    }
    await this.prisma.user.update({
      where: { id: userId },
      data: { pinHash: await argon2.hash(pin), pinSetAt: new Date(), pinFailedAttempts: 0 },
    });
    return { hasPin: true };
  }

  /**
   * PIN sign-in. Only works on a phone that proved the number with an SMS code before (its device key),
   * and stops after PIN_MAX_ATTEMPTS wrong PINs until the person signs in with an SMS code again.
   */
  async pinLogin(phone: string, pin: string, deviceKey: string, deviceInfo?: string) {
    const unavailable = () =>
      new UnauthorizedException({
        code: 'PIN_LOGIN_UNAVAILABLE',
        message: 'Sign in with a code sent to your phone.',
      });
    const user = await this.prisma.user.findUnique({ where: { phone } });
    if (!user || user.role === Role.ADMIN || !user.pinHash) throw unavailable();
    const device = await this.prisma.trustedDevice.findUnique({ where: { keyHash: this.sha256(deviceKey) } });
    if (!device || device.userId !== user.id || device.revokedAt) throw unavailable();
    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException({ code: 'ACCOUNT_SUSPENDED', message: 'This account is suspended or inactive.' });
    }
    if (user.pinFailedAttempts >= PIN_MAX_ATTEMPTS) throw this.pinLocked();

    if (!(await argon2.verify(user.pinHash, pin))) {
      const updated = await this.prisma.user.update({
        where: { id: user.id },
        data: { pinFailedAttempts: { increment: 1 } },
        select: { pinFailedAttempts: true },
      });
      if (updated.pinFailedAttempts >= PIN_MAX_ATTEMPTS) throw this.pinLocked();
      const attemptsLeft = PIN_MAX_ATTEMPTS - updated.pinFailedAttempts;
      throw new UnauthorizedException({
        code: 'INVALID_PIN',
        message: `Wrong PIN. ${attemptsLeft} ${attemptsLeft === 1 ? 'try' : 'tries'} left.`,
        details: { attemptsLeft },
      });
    }

    const now = new Date();
    await this.prisma.$transaction([
      this.prisma.user.update({ where: { id: user.id }, data: { lastLoginAt: now, pinFailedAttempts: 0 } }),
      this.prisma.trustedDevice.update({ where: { id: device.id }, data: { lastUsedAt: now } }),
    ]);
    const tokens = await this.generateTokens(user.id, user.role, user.adminRole, deviceInfo);
    return {
      ...tokens,
      isNewUser: false,
      user: {
        id: user.id,
        phone: user.phone,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        adminRole: user.adminRole,
        avatarUrl: user.avatarUrl,
        status: user.status,
        hasPin: true,
      },
    };
  }

  private pinLocked() {
    return new UnauthorizedException({
      code: 'PIN_LOCKED',
      message: 'Too many wrong PINs. Tap "Forgot PIN" to get a code by SMS and choose a new PIN.',
    });
  }

  /** Remembers this phone so the next sign-in can use the PIN. Returns the raw key once; only its hash is stored. */
  private async trustDevice(userId: string, deviceInfo?: string) {
    const deviceKey = crypto.randomBytes(32).toString('hex');
    await this.prisma.trustedDevice.create({
      data: { userId, keyHash: this.sha256(deviceKey), deviceInfo: deviceInfo?.slice(0, 255) || 'unknown', lastUsedAt: new Date() },
    });
    return deviceKey;
  }

  private sha256(value: string) {
    return crypto.createHash('sha256').update(value).digest('hex');
  }

  // Admin login
  async adminLogin(email: string, password: string, deviceInfo?: string) {
    const user = await this.prisma.user.findUnique({
      where: { email },
    });

    if (!user || user.role !== Role.ADMIN || !user.passwordHash) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid administrative email or password',
      });
    }

    if (user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_SUSPENDED',
        message: 'Administrator account is suspended or inactive',
      });
    }

    const validPassword = await argon2.verify(user.passwordHash, password);
    if (!validPassword) {
      throw new UnauthorizedException({
        code: 'INVALID_CREDENTIALS',
        message: 'Invalid administrative email or password',
      });
    }

    await this.prisma.user.update({
      where: { id: user.id },
      data: { lastLoginAt: new Date() },
    });

    const tokens = await this.generateTokens(user.id, user.role, user.adminRole, deviceInfo);

    return {
      ...tokens,
      user: {
        id: user.id,
        email: user.email,
        fullName: user.fullName,
        role: user.role,
        adminRole: user.adminRole,
        avatarUrl: user.avatarUrl,
      },
    };
  }

  // Token refresh with reuse detection
  async refreshToken(rawRefreshToken: string, deviceInfo?: string) {
    const now = new Date();
    const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');

    const tokenRecord = await this.prisma.refreshToken.findFirst({
      where: { tokenHash },
      include: { user: true },
    });

    if (!tokenRecord) {
      throw new UnauthorizedException({
        code: 'INVALID_REFRESH_TOKEN',
        message: 'Invalid refresh token',
      });
    }

    // Two parts of the same app (the screens and the background location task) can refresh with the same
    // token at the same moment, and a response can be lost while the API restarts. A token that was
    // rotated (not signed out) moments ago is that race, not theft: give it a new pair.
    if (this.isRecentRotation(tokenRecord, now)) {
      this.logger.log(`Refresh token reused within the rotation grace period for user ${tokenRecord.userId}`);
      return this.issueAfterChecks(tokenRecord, now, deviceInfo);
    }

    // Reuse detection: if already revoked, revoke all tokens for this user!
    if (tokenRecord.revokedAt !== null) {
      this.logger.warn(`Potential refresh token reuse attack detected for user ${tokenRecord.userId}! Revoking all tokens.`);
      await this.prisma.refreshToken.updateMany({
        where: { userId: tokenRecord.userId },
        data: { revokedAt: now },
      });
      throw new UnauthorizedException({
        code: 'TOKEN_REUSE_DETECTED',
        message: 'Token reuse detected. All sessions revoked for security.',
      });
    }

    // Rotate: only one caller can revoke the live token. A caller that loses the race takes the grace path.
    const rotated = await this.prisma.refreshToken.updateMany({
      where: { id: tokenRecord.id, revokedAt: null },
      data: { revokedAt: now, rotatedAt: now },
    });
    if (rotated.count === 0) {
      const current = await this.prisma.refreshToken.findFirst({ where: { id: tokenRecord.id }, include: { user: true } });
      if (!current || !this.isRecentRotation(current, now)) {
        throw new UnauthorizedException({ code: 'INVALID_REFRESH_TOKEN', message: 'Invalid refresh token' });
      }
    }
    return this.issueAfterChecks(tokenRecord, now, deviceInfo);
  }

  /** A token revoked by rotation (not by sign-out) within the grace period. */
  private isRecentRotation(record: { revokedAt: Date | null; rotatedAt?: Date | null }, now: Date) {
    return Boolean(record.revokedAt && record.rotatedAt && now.getTime() - record.rotatedAt.getTime() <= REFRESH_ROTATION_GRACE_MS);
  }

  /** Expiry and account checks, then a new token pair. */
  private async issueAfterChecks(
    tokenRecord: { expiresAt: Date; user: { id: string; role: string; adminRole: string | null; status: string } },
    now: Date,
    deviceInfo?: string,
  ) {
    if (now > tokenRecord.expiresAt) {
      throw new UnauthorizedException({
        code: 'REFRESH_TOKEN_EXPIRED',
        message: 'Refresh token has expired. Please log in again.',
      });
    }

    if (tokenRecord.user.status !== UserStatus.ACTIVE) {
      throw new UnauthorizedException({
        code: 'ACCOUNT_SUSPENDED',
        message: 'This account is suspended or inactive.',
      });
    }

    return this.generateTokens(
      tokenRecord.user.id,
      tokenRecord.user.role,
      tokenRecord.user.adminRole,
      deviceInfo,
    );
  }

  // Logout
  async logout(rawRefreshToken: string) {
    if (!rawRefreshToken) return { success: true };
    const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');
    await this.prisma.refreshToken.updateMany({
      where: { tokenHash, revokedAt: null },
      data: { revokedAt: new Date() },
    });
    return { success: true };
  }

  // Register device push token
  async registerDevice(userId: string, dto: DeviceTokenDto) {
    return this.prisma.deviceToken.upsert({
      where: { token: dto.token },
      update: {
        userId,
        platform: dto.platform,
        app: dto.app,
        lastSeenAt: new Date(),
      },
      create: {
        userId,
        platform: dto.platform,
        token: dto.token,
        app: dto.app,
      },
    });
  }

  // Helper: Token generation
  private async generateTokens(
    userId: string,
    role: string,
    adminRole?: string | null,
    deviceInfo?: string,
  ) {
    const accessSecret = process.env.JWT_ACCESS_SECRET || 'development_jwt_access_secret_key_minimum_32_characters_long_for_security';
    const accessTtl = (process.env.JWT_ACCESS_TTL || '15m') as SignOptions['expiresIn'];

    const accessToken = jwt.sign(
      {
        userId,
        role,
        adminRole,
      },
      accessSecret,
      { expiresIn: accessTtl },
    );

    const rawRefreshToken = crypto.randomBytes(40).toString('hex');
    const tokenHash = crypto.createHash('sha256').update(rawRefreshToken).digest('hex');

    const refreshTtlDays = 30;
    const expiresAt = new Date(Date.now() + refreshTtlDays * 24 * 60 * 60 * 1000);

    await this.prisma.refreshToken.create({
      data: {
        userId,
        tokenHash,
        deviceInfo: deviceInfo || 'unknown',
        expiresAt,
      },
    });

    return {
      accessToken,
      refreshToken: rawRefreshToken,
    };
  }
}
