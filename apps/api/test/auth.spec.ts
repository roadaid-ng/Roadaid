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
      $queryRaw: jest.fn().mockResolvedValue([{ pg_advisory_xact_lock: '' }]),
      otpCode: {
        count: jest.fn().mockResolvedValue(0),
        findMany: jest.fn().mockResolvedValue([]),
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
        updateMany: jest.fn().mockResolvedValue({ count: 1 }),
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
      $transaction: jest.fn(async (arg: unknown) => (typeof arg === 'function' ? (arg as (tx: unknown) => unknown)(prisma) : [])),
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
    it('allows an SMS code while the number has had fewer than 3 in 24 hours', async () => {
      prisma.otpCode.findMany.mockResolvedValue([{ createdAt: new Date(Date.now() - 3 * 3_600_000) }]);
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

    it('refuses a 4th SMS code to the same number within 24 hours and says when to try again', async () => {
      const oldest = new Date('2026-12-11T09:32:00.000Z'); // 10:32 in Lagos
      prisma.otpCode.findMany.mockResolvedValue([{ createdAt: oldest }, { createdAt: new Date(oldest.getTime() + 60_000) }, { createdAt: new Date(oldest.getTime() + 120_000) }]);
      await expect(authService.requestOtp('+2348012345678')).rejects.toMatchObject({
        status: 400,
        response: { code: 'OTP_DAILY_LIMIT_REACHED', details: { retryAt: '2026-12-12T09:32:00.000Z' }, message: expect.stringContaining('10:32') },
      });
      expect(prisma.otpCode.create).not.toHaveBeenCalled();
      expect(smsService.sendOtp).not.toHaveBeenCalled();
      const query = prisma.otpCode.findMany.mock.calls[0][0];
      expect(query.where.phone).toBe('+2348012345678');
      const windowStart = query.where.createdAt.gte as Date;
      expect(Date.now() - windowStart.getTime()).toBeGreaterThanOrEqual(24 * 3_600_000 - 1000);
      expect(Date.now() - windowStart.getTime()).toBeLessThanOrEqual(24 * 3_600_000 + 1000);
    });

    it('counts the codes for a number under a lock, so parallel requests cannot send a 4th', async () => {
      prisma.otpCode.create.mockResolvedValue({ id: 'otp-1' });
      await authService.requestOtp('+2348012345678');
      const lockSql = (prisma.$queryRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
      expect(lockSql).toContain('pg_advisory_xact_lock');
      expect(prisma.$queryRaw.mock.invocationCallOrder[0]).toBeLessThan(prisma.otpCode.findMany.mock.invocationCallOrder[0]);
      expect(prisma.otpCode.findMany.mock.invocationCallOrder[0]).toBeLessThan(prisma.otpCode.create.mock.invocationCallOrder[0]);
    });

    it('says "tomorrow" when the next code is a day away, so the time does not look already past', async () => {
      const justNow = { createdAt: new Date() };
      prisma.otpCode.findMany.mockResolvedValue([justNow, justNow, justNow]);
      await expect(authService.requestOtp('+2348012345678')).rejects.toMatchObject({
        response: { message: expect.stringMatching(/Try again after \d\d:\d\d tomorrow, or call/) },
      });
    });

    it('refuses a 4th SMS code to the same phone (install ID) within 24 hours, whatever number is typed', async () => {
      const oldest = new Date('2026-12-11T09:32:00.000Z');
      prisma.otpCode.findMany.mockImplementation(async ({ where }: any) =>
        where.deviceId === 'install-aaaaaaaaaaaa' ? [{ createdAt: oldest }, { createdAt: oldest }, { createdAt: oldest }] : []);
      await expect(authService.requestOtp('+2348099999999', 'install-aaaaaaaaaaaa')).rejects.toMatchObject({
        status: 400,
        response: { code: 'OTP_DEVICE_DAILY_LIMIT_REACHED', details: { retryAt: '2026-12-12T09:32:00.000Z' }, message: expect.stringContaining('10:32') },
      });
      expect(smsService.sendOtp).not.toHaveBeenCalled();
      expect(prisma.otpCode.create).not.toHaveBeenCalled();
    });

    it('saves the install ID with the code so later requests from that phone are counted', async () => {
      prisma.otpCode.create.mockResolvedValue({ id: 'otp-1' });
      await authService.requestOtp('+2348012345678', 'install-bbbbbbbbbbbb');
      expect(prisma.otpCode.create.mock.calls[0][0].data.deviceId).toBe('install-bbbbbbbbbbbb');
      const deviceQuery = prisma.otpCode.findMany.mock.calls.find(([q]: any) => q.where.deviceId)?.[0];
      expect(deviceQuery.where.createdAt.gte).toBeInstanceOf(Date);
    });

    it('stops SMS codes to new numbers once 600 have gone to new numbers in 24 hours, and logs it', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ sent: 600 }]);
      const logged = jest.spyOn((authService as any).logger, 'error').mockImplementation(() => undefined);
      await expect(authService.requestOtp('+2348012345678', 'install-cccccccccccc')).rejects.toMatchObject({
        status: 503,
        response: { code: 'OTP_DAILY_CEILING_REACHED', message: expect.stringContaining('new numbers') },
      });
      expect(smsService.sendOtp).not.toHaveBeenCalled();
      expect(prisma.otpCode.create).not.toHaveBeenCalled();
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('600'));
      const countCall = prisma.$queryRaw.mock.calls[1];
      expect((countCall[0] as TemplateStringsArray).join('?')).toMatch(/NOT EXISTS \(SELECT 1 FROM users u WHERE u\.phone = o\.phone\)/);
      const since = countCall[1] as Date;
      expect(Math.abs(Date.now() - since.getTime() - 24 * 3_600_000)).toBeLessThan(1000);
    });

    it('QA X1: a number that already has an account still gets a code when the new-number ceiling is reached', async () => {
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1' });
      prisma.$queryRaw.mockResolvedValue([{ sent: 600 }]);
      prisma.otpCode.create.mockResolvedValue({ id: 'otp-known' });
      await expect(authService.requestOtp('+2348012345678')).resolves.toMatchObject({ success: true });
      expect(smsService.sendOtp).toHaveBeenCalled();
      expect(prisma.$queryRaw).toHaveBeenCalledTimes(1); // only the lock: no ceiling count for known accounts
    });

    it('QA X1: logs an early warning once codes to new numbers reach half the ceiling', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ sent: 300 }]);
      prisma.otpCode.create.mockResolvedValue({ id: 'otp-300' });
      const logged = jest.spyOn((authService as any).logger, 'error').mockImplementation(() => undefined);
      await expect(authService.requestOtp('+2348012345678')).resolves.toMatchObject({ success: true });
      expect(logged).toHaveBeenCalledWith(expect.stringContaining('half the daily ceiling'));
    });

    it('still sends code 600 itself (the ceiling counts codes already sent)', async () => {
      prisma.$queryRaw.mockResolvedValueOnce([]).mockResolvedValueOnce([{ sent: 599 }]);
      prisma.otpCode.create.mockResolvedValue({ id: 'otp-600' });
      await expect(authService.requestOtp('+2348012345678')).resolves.toMatchObject({ success: true });
    });

    it('takes one lock for all code requests, so the per-number, per-phone and overall counts cannot be raced', async () => {
      prisma.otpCode.create.mockResolvedValue({ id: 'otp-1' });
      await authService.requestOtp('+2348012345678', 'install-dddddddddddd');
      const lockSql = (prisma.$queryRaw.mock.calls[0][0] as TemplateStringsArray).join('?');
      expect(lockSql).toContain("hashtext('roadaid-otp-request')");
    });

    it('does not cap store-review numbers, which send no SMS', async () => {
      process.env.STORE_REVIEW_LOGINS = '+2348000000001:482913';
      try {
        prisma.otpCode.findMany.mockResolvedValue([{ createdAt: new Date() }, { createdAt: new Date() }, { createdAt: new Date() }]);
        prisma.otpCode.count.mockResolvedValue(600);
        prisma.otpCode.create.mockResolvedValue({ id: 'otp-review' });
        await expect(authService.requestOtp('+2348000000001')).resolves.toMatchObject({ success: true });
      } finally {
        delete process.env.STORE_REVIEW_LOGINS;
      }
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
      expect(prisma.otpCode.updateMany).toHaveBeenCalledWith({
        where: { id: 'otp-1', consumedAt: null, attempts: { lt: 5 } },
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
      prisma.user.findUnique.mockResolvedValueOnce(customer()).mockResolvedValueOnce({ pinFailedAttempts: 1 });
      await expect(authService.pinLogin(phone, '000111', deviceKey)).rejects.toMatchObject({ response: { code: 'INVALID_PIN', details: { attemptsLeft: PIN_MAX_ATTEMPTS - 1 } } });
      prisma.user.findUnique.mockResolvedValueOnce(customer({ pinFailedAttempts: PIN_MAX_ATTEMPTS - 1 })).mockResolvedValueOnce({ pinFailedAttempts: PIN_MAX_ATTEMPTS });
      await expect(authService.pinLogin(phone, '000111', deviceKey)).rejects.toMatchObject({ response: { code: 'PIN_LOCKED' } });
      expect(prisma.user.updateMany).toHaveBeenCalledWith({ where: { id: 'user-1', pinFailedAttempts: { lt: PIN_MAX_ATTEMPTS } }, data: { pinFailedAttempts: { increment: 1 } } });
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
  describe('QA hardening (A2, A3, A10)', () => {
    const phone = '+2348012345678';
    const deviceKey = 'b'.repeat(64);

    /** A database counter that, like PostgreSQL's row lock, lets one conditional increment through at a time. */
    const conditionalCounter = (limit: number, start = 0) => {
      let value = start;
      return jest.fn(async () => {
        await new Promise((resolve) => setImmediate(resolve));
        if (value >= limit) return { count: 0 };
        value += 1;
        return { count: 1 };
      });
    };

    it('A2: parallel wrong OTP guesses cannot get more than 5 tries at one code', async () => {
      const codeHash = await argon2.hash('482915');
      // Every concurrent request reads the record before any increment lands.
      prisma.otpCode.findFirst.mockResolvedValue({ id: 'otp-1', phone, codeHash, attempts: 0, expiresAt: new Date(Date.now() + 100000) });
      prisma.otpCode.updateMany = conditionalCounter(5);
      prisma.otpCode.update.mockResolvedValue({});
      const guesses = Array.from({ length: 12 }, (_, index) => String(100000 + index));
      const results = await Promise.allSettled(guesses.map((code) => authService.verifyOtp(phone, code)));
      const codes = results.map((result) => (result as PromiseRejectedResult).reason?.response?.code);
      expect(codes.filter((code) => code === 'INVALID_OTP_CODE')).toHaveLength(5);
      expect(codes.filter((code) => code === 'OTP_MAX_ATTEMPTS_EXCEEDED')).toHaveLength(7);
    });

    it('A3: parallel wrong PINs cannot get more than 5 tries', async () => {
      const pinHash = await argon2.hash('482915');
      prisma.user.findUnique.mockResolvedValue({ id: 'user-1', phone, role: Role.CUSTOMER, status: UserStatus.ACTIVE, pinHash, pinFailedAttempts: 0 });
      prisma.trustedDevice.findUnique.mockResolvedValue({ id: 'dev-1', userId: 'user-1', revokedAt: null });
      prisma.user.updateMany = conditionalCounter(PIN_MAX_ATTEMPTS);
      prisma.user.update.mockResolvedValue({ pinFailedAttempts: 1 });
      const guesses = Array.from({ length: 12 }, (_, index) => String(200000 + index * 7));
      const results = await Promise.allSettled(guesses.map((pin) => authService.pinLogin(phone, pin, deviceKey)));
      const codes = results.map((result) => (result as PromiseRejectedResult).reason?.response?.code);
      expect(codes.filter((code) => code === 'INVALID_PIN' || code === 'PIN_LOCKED').length).toBe(12);
      // Only five guesses may reach the PIN check; the rest are refused as locked without one.
      expect(prisma.user.updateMany).toHaveBeenCalledTimes(12);
      expect(codes.filter((code) => code === 'PIN_LOCKED').length).toBeGreaterThanOrEqual(7);
    });

    it('A10: a missing or non-string refresh token is a 401, not a crash', async () => {
      for (const bad of [undefined, '', 123, { token: 'x' }] as unknown[]) {
        await expect(authService.refreshToken(bad as string)).rejects.toMatchObject({ response: { code: 'INVALID_REFRESH_TOKEN' } });
        await expect(authService.logout(bad as string)).resolves.toEqual({ success: true });
      }
    });
  });
});
