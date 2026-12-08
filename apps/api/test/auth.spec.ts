import { Test, TestingModule } from '@nestjs/testing';
import {
  BadRequestException,
  ServiceUnavailableException,
  UnauthorizedException,
} from '@nestjs/common';
import * as argon2 from 'argon2';
import { createHash } from 'crypto';
import { AuthService, parseStoreReviewLogins, PIN_MAX_ATTEMPTS } from '../src/auth/auth.service';
import { PrismaService } from '../src/prisma/prisma.service';
import { SmsService } from '../src/auth/sms/sms.service';
import { pinSchema, Role, UserStatus } from '@roadaid/shared';

describe('AuthService (Phase 1)', () => {
  let authService: AuthService;
  let prisma: any;
  let smsService: any;

  beforeEach(async () => {
    process.env.OTP_TTL_SECONDS = '600';
    prisma = {
      otpCode: {
        count: jest.fn(),
        create: jest.fn(),
        delete: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
      },
      user: {
        findUnique: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      refreshToken: {
        create: jest.fn(),
        findFirst: jest.fn(),
        update: jest.fn(),
        updateMany: jest.fn(),
      },
      deviceToken: {
        upsert: jest.fn(),
      },
      trustedDevice: {
        create: jest.fn(),
        findUnique: jest.fn(),
        update: jest.fn(),
      },
      $transaction: jest.fn().mockResolvedValue([]),
    };

    smsService = {
      sendOtp: jest.fn().mockResolvedValue(true),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        AuthService,
        { provide: PrismaService, useValue: prisma },
        { provide: SmsService, useValue: smsService },
      ],
    }).compile();

    authService = module.get<AuthService>(AuthService);
  });

  describe('OTP Request & Rate Limiting', () => {
    it('allows OTP request when within rate limit (< 3 per 10m)', async () => {
      prisma.otpCode.count.mockResolvedValue(1);
      prisma.otpCode.create.mockResolvedValue({ id: 'otp-1' });

      const result = await authService.requestOtp('+2348012345678');
      expect(result.success).toBe(true);
      expect(smsService.sendOtp).toHaveBeenCalledWith('+2348012345678', '123456');
      expect(prisma.otpCode.create).toHaveBeenCalledWith({
        data: expect.objectContaining({
          expiresAt: expect.any(Date),
        }),
      });
      const expiresAt = prisma.otpCode.create.mock.calls[0][0].data.expiresAt as Date;
      expect(expiresAt.getTime()).toBeGreaterThanOrEqual(Date.now() + 599_000);
      expect(expiresAt.getTime()).toBeLessThanOrEqual(Date.now() + 601_000);
    });

    it('rejects a failed SMS delivery and removes the unusable OTP', async () => {
      prisma.otpCode.count.mockResolvedValue(0);
      prisma.otpCode.create.mockResolvedValue({ id: 'otp-failed' });
      smsService.sendOtp.mockResolvedValue(false);

      await expect(authService.requestOtp('+2348012345678')).rejects.toThrow(
        ServiceUnavailableException,
      );
      expect(prisma.otpCode.delete).toHaveBeenCalledWith({
        where: { id: 'otp-failed' },
      });
    });

    it('uses the listed code for a store-review number and sends no SMS', async () => {
      process.env.STORE_REVIEW_LOGINS = '+2348000000001:482913';
      try {
        prisma.otpCode.count.mockResolvedValue(0);
        prisma.otpCode.create.mockResolvedValue({ id: 'otp-review' });

        await expect(authService.requestOtp('+2348000000001')).resolves.toMatchObject({ success: true });
        expect(smsService.sendOtp).not.toHaveBeenCalled();
        const { codeHash } = prisma.otpCode.create.mock.calls[0][0].data;
        await expect(argon2.verify(codeHash, '482913')).resolves.toBe(true);

        // Any other number still gets a normal SMS.
        await authService.requestOtp('+2348012345678');
        expect(smsService.sendOtp).toHaveBeenCalledWith('+2348012345678', '123456');
      } finally {
        delete process.env.STORE_REVIEW_LOGINS;
      }
    });

    it('refuses badly formed or guessable store-review codes', () => {
      expect(parseStoreReviewLogins(' +2348000000001:482913 , +2348000000002:735204 ').get('+2348000000002')).toBe('735204');
      expect(parseStoreReviewLogins(undefined).size).toBe(0);
      for (const bad of ['08000000001:482913', '+2348000000001:4829', '+2348000000001:111111', '+2348000000001:123456', '+2348000000001'])
        expect(() => parseStoreReviewLogins(bad)).toThrow(/STORE_REVIEW_LOGINS/);
    });

    it('rejects OTP request when rate limit exceeded (>= 3 per 10m)', async () => {
      prisma.otpCode.count.mockResolvedValue(3);

      await expect(authService.requestOtp('+2348012345678')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('OTP Verification & Attempt Limits', () => {
    it('verifies valid OTP, creates new customer user, and issues tokens', async () => {
      const codeHash = await argon2.hash('123456');
      prisma.otpCode.findFirst.mockResolvedValue({
        id: 'otp-1',
        phone: '+2348012345678',
        codeHash,
        attempts: 0,
        expiresAt: new Date(Date.now() + 100000),
      });

      prisma.user.findUnique.mockResolvedValue(null); // New user
      prisma.user.create.mockResolvedValue({
        id: 'user-new-1',
        phone: '+2348012345678',
        role: Role.CUSTOMER,
        status: UserStatus.ACTIVE,
      });

      const result = await authService.verifyOtp('+2348012345678', '123456');
      expect(result.isNewUser).toBe(true);
      expect(result.accessToken).toBeDefined();
      expect(result.refreshToken).toBeDefined();
      expect(result.user.role).toBe(Role.CUSTOMER);
      expect(prisma.otpCode.updateMany).toHaveBeenCalledWith(
        expect.objectContaining({
          where: { id: 'otp-1', consumedAt: null },
          data: expect.objectContaining({ consumedAt: expect.any(Date) }),
        }),
      );
    });

    it('rejects expired OTP', async () => {
      const codeHash = await argon2.hash('123456');
      prisma.otpCode.findFirst.mockResolvedValue({
        id: 'otp-1',
        phone: '+2348012345678',
        codeHash,
        attempts: 0,
        expiresAt: new Date(Date.now() - 5000), // expired
      });

      await expect(authService.verifyOtp('+2348012345678', '123456')).rejects.toThrow(
        BadRequestException,
      );
    });

    it('increments attempts on wrong code and rejects', async () => {
      const codeHash = await argon2.hash('123456');
      prisma.otpCode.findFirst.mockResolvedValue({
        id: 'otp-1',
        phone: '+2348012345678',
        codeHash,
        attempts: 1,
        expiresAt: new Date(Date.now() + 100000),
      });

      await expect(authService.verifyOtp('+2348012345678', '999999')).rejects.toThrow(
        UnauthorizedException,
      );
      expect(prisma.otpCode.update).toHaveBeenCalledWith({
        where: { id: 'otp-1' },
        data: { attempts: { increment: 1 } },
      });
    });

    it('rejects if OTP attempts exceed limit (>= 5)', async () => {
      prisma.otpCode.findFirst.mockResolvedValue({
        id: 'otp-1',
        phone: '+2348012345678',
        attempts: 5,
        expiresAt: new Date(Date.now() + 100000),
      });

      await expect(authService.verifyOtp('+2348012345678', '123456')).rejects.toThrow(
        BadRequestException,
      );
    });
  });

  describe('Refresh Token Rotation & Reuse Detection', () => {
    it('revokes all user tokens if an already revoked token is re-submitted (reuse attack)', async () => {
      prisma.refreshToken.findFirst.mockResolvedValue({
        id: 'token-old',
        userId: 'user-1',
        revokedAt: new Date(Date.now() - 10000), // already revoked
        expiresAt: new Date(Date.now() + 100000),
        user: { id: 'user-1', role: Role.CUSTOMER },
      });

      await expect(authService.refreshToken('replayed-token')).rejects.toThrow(
        UnauthorizedException,
      );

      // Verify all user tokens were revoked
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { userId: 'user-1' },
        data: expect.objectContaining({ revokedAt: expect.any(Date) }),
      });
    });
  });

  describe('Refresh rotation grace period', () => {
    const live = (extra: object = {}) => ({
      id: 'token-1',
      userId: 'user-1',
      revokedAt: null,
      rotatedAt: null,
      expiresAt: new Date(Date.now() + 100000),
      user: { id: 'user-1', role: Role.PROVIDER, adminRole: null, status: 'ACTIVE' },
      ...extra,
    });

    it('rotates a live token: revokes it with rotatedAt and returns a new pair', async () => {
      prisma.refreshToken.findFirst.mockResolvedValue(live());
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 1 });
      const result = await authService.refreshToken('live-token');
      expect(result.refreshToken).toBeDefined();
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({
        where: { id: 'token-1', revokedAt: null },
        data: { revokedAt: expect.any(Date), rotatedAt: expect.any(Date) },
      });
    });

    it('gives a new pair, without revoking other sessions, for a token rotated moments ago (concurrent refresh)', async () => {
      const at = new Date(Date.now() - 20_000);
      prisma.refreshToken.findFirst.mockResolvedValue(live({ revokedAt: at, rotatedAt: at }));
      const result = await authService.refreshToken('same-token-second-caller');
      expect(result.accessToken).toBeDefined();
      expect(prisma.refreshToken.updateMany).not.toHaveBeenCalledWith(expect.objectContaining({ where: { userId: 'user-1' } }));
    });

    it('lets the caller that loses the rotation race in when the winner rotated it just now', async () => {
      const at = new Date();
      prisma.refreshToken.findFirst
        .mockResolvedValueOnce(live())
        .mockResolvedValueOnce(live({ revokedAt: at, rotatedAt: at }));
      prisma.refreshToken.updateMany.mockResolvedValue({ count: 0 });
      await expect(authService.refreshToken('raced-token')).resolves.toHaveProperty('accessToken');
    });

    it('still treats reuse after the grace period as theft and revokes all sessions', async () => {
      const at = new Date(Date.now() - 10 * 60_000);
      prisma.refreshToken.findFirst.mockResolvedValue(live({ revokedAt: at, rotatedAt: at }));
      await expect(authService.refreshToken('old-token')).rejects.toThrow(UnauthorizedException);
      expect(prisma.refreshToken.updateMany).toHaveBeenCalledWith({ where: { userId: 'user-1' }, data: expect.objectContaining({ revokedAt: expect.any(Date) }) });
    });

    it('does not let a signed-out token back in during the grace period', async () => {
      prisma.refreshToken.findFirst.mockResolvedValue(live({ revokedAt: new Date(), rotatedAt: null }));
      await expect(authService.refreshToken('signed-out-token')).rejects.toThrow(UnauthorizedException);
    });

    it('refuses a suspended account even inside the grace period', async () => {
      const at = new Date();
      prisma.refreshToken.findFirst.mockResolvedValue(live({ revokedAt: at, rotatedAt: at, user: { id: 'user-1', role: Role.PROVIDER, adminRole: null, status: 'SUSPENDED' } }));
      await expect(authService.refreshToken('suspended')).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('Admin Login', () => {
    it('authenticates admin with valid argon2 password', async () => {
      const passwordHash = await argon2.hash('AdminSecret123!');
      prisma.user.findUnique.mockResolvedValue({
        id: 'admin-1',
        email: 'ops@roadaid.ng',
        role: Role.ADMIN,
        adminRole: 'OPERATIONS',
        status: UserStatus.ACTIVE,
        passwordHash,
      });

      const result = await authService.adminLogin('ops@roadaid.ng', 'AdminSecret123!');
      expect(result.accessToken).toBeDefined();
      expect(result.user.role).toBe(Role.ADMIN);
    });

    it('rejects non-admin or incorrect password', async () => {
      prisma.user.findUnique.mockResolvedValue(null);

      await expect(
        authService.adminLogin('unknown@roadaid.ng', 'password'),
      ).rejects.toThrow(UnauthorizedException);
    });
  });

  describe('PIN sign-in', () => {
    const phone = '+2348012345678';
    const deviceKey = 'a'.repeat(64);
    const keyHash = createHash('sha256').update(deviceKey).digest('hex');
    let pinHash: string;
    beforeAll(async () => { pinHash = await argon2.hash('482915'); });
    const customer = (extra: Record<string, unknown> = {}) => ({ id: 'user-1', phone, role: Role.CUSTOMER, status: UserStatus.ACTIVE, pinHash, pinFailedAttempts: 0, ...extra });

    it('trusts the phone after an SMS code and reports whether a PIN exists', async () => {
      const codeHash = await argon2.hash('123456');
      prisma.otpCode.findFirst.mockResolvedValue({ id: 'otp-1', phone, codeHash, attempts: 0, expiresAt: new Date(Date.now() + 100000) });
      prisma.user.findUnique.mockResolvedValue(customer({ pinFailedAttempts: 5 }));
      const result = await authService.verifyOtp(phone, '123456', 'okhttp');
      expect(result.deviceKey).toMatch(/^[0-9a-f]{64}$/);
      expect(result.user.hasPin).toBe(true);
      const stored = prisma.trustedDevice.create.mock.calls[0][0].data;
      expect(stored.userId).toBe('user-1');
      expect(stored.keyHash).not.toBe(result.deviceKey); // only the hash is kept
      // An SMS code also clears a PIN locked by wrong guesses.
      expect(prisma.user.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ pinFailedAttempts: 0 }) }));
    });

    it('signs in with the right PIN on a trusted phone', async () => {
      prisma.user.findUnique.mockResolvedValue(customer());
      prisma.trustedDevice.findUnique.mockResolvedValue({ id: 'dev-1', userId: 'user-1', keyHash, revokedAt: null });
      const result = await authService.pinLogin(phone, '482915', deviceKey);
      expect(result.accessToken).toBeDefined();
      expect(result.user.hasPin).toBe(true);
      expect(prisma.trustedDevice.findUnique).toHaveBeenCalledWith({ where: { keyHash } });
    });

    it('refuses a phone that never proved the number with an SMS code', async () => {
      prisma.user.findUnique.mockResolvedValue(customer());
      prisma.trustedDevice.findUnique.mockResolvedValue(null);
      await expect(authService.pinLogin(phone, '482915', deviceKey)).rejects.toMatchObject({ response: { code: 'PIN_LOGIN_UNAVAILABLE' } });
    });

    it("refuses another account's trusted phone", async () => {
      prisma.user.findUnique.mockResolvedValue(customer());
      prisma.trustedDevice.findUnique.mockResolvedValue({ id: 'dev-2', userId: 'someone-else', revokedAt: null });
      await expect(authService.pinLogin(phone, '482915', deviceKey)).rejects.toMatchObject({ response: { code: 'PIN_LOGIN_UNAVAILABLE' } });
    });

    it('counts wrong PINs and locks after the limit', async () => {
      prisma.user.findUnique.mockResolvedValue(customer());
      prisma.trustedDevice.findUnique.mockResolvedValue({ id: 'dev-1', userId: 'user-1', revokedAt: null });
      prisma.user.update.mockResolvedValueOnce({ pinFailedAttempts: 1 });
      await expect(authService.pinLogin(phone, '000111', deviceKey)).rejects.toMatchObject({ response: { code: 'INVALID_PIN', details: { attemptsLeft: PIN_MAX_ATTEMPTS - 1 } } });
      prisma.user.update.mockResolvedValueOnce({ pinFailedAttempts: PIN_MAX_ATTEMPTS });
      await expect(authService.pinLogin(phone, '000111', deviceKey)).rejects.toMatchObject({ response: { code: 'PIN_LOCKED' } });
    });

    it('stays locked even with the right PIN until an SMS code is used', async () => {
      prisma.user.findUnique.mockResolvedValue(customer({ pinFailedAttempts: PIN_MAX_ATTEMPTS }));
      prisma.trustedDevice.findUnique.mockResolvedValue({ id: 'dev-1', userId: 'user-1', revokedAt: null });
      await expect(authService.pinLogin(phone, '482915', deviceKey)).rejects.toMatchObject({ response: { code: 'PIN_LOCKED' } });
    });

    it('refuses suspended accounts and administrators', async () => {
      prisma.trustedDevice.findUnique.mockResolvedValue({ id: 'dev-1', userId: 'user-1', revokedAt: null });
      prisma.user.findUnique.mockResolvedValue(customer({ status: UserStatus.SUSPENDED }));
      await expect(authService.pinLogin(phone, '482915', deviceKey)).rejects.toMatchObject({ response: { code: 'ACCOUNT_SUSPENDED' } });
      prisma.user.findUnique.mockResolvedValue(customer({ role: Role.ADMIN }));
      await expect(authService.pinLogin(phone, '482915', deviceKey)).rejects.toMatchObject({ response: { code: 'PIN_LOGIN_UNAVAILABLE' } });
      prisma.user.findUnique.mockResolvedValue({ role: Role.ADMIN });
      await expect(authService.setPin('admin-1', '482915')).rejects.toMatchObject({ response: { code: 'PIN_NOT_AVAILABLE' } });
    });

    it('stores only a hash of a new PIN and clears earlier failures', async () => {
      prisma.user.findUnique.mockResolvedValue({ role: Role.PROVIDER });
      await authService.setPin('user-1', '482915');
      const data = prisma.user.update.mock.calls[0][0].data;
      expect(data.pinHash).not.toBe('482915');
      expect(await argon2.verify(data.pinHash, '482915')).toBe(true);
      expect(data.pinFailedAttempts).toBe(0);
    });

    it('rejects easy-to-guess PINs', () => {
      for (const pin of ['111111', '123456', '654321', '12345', 'abcdef']) expect(pinSchema.safeParse(pin).success).toBe(false);
      expect(pinSchema.safeParse('482915').success).toBe(true);
    });
  });
});
