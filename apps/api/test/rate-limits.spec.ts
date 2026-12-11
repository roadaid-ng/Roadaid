import { Controller, Get, INestApplication, Post } from '@nestjs/common';
import { APP_GUARD } from '@nestjs/core';
import { Test } from '@nestjs/testing';
import { SkipThrottle, ThrottlerModule } from '@nestjs/throttler';
import * as jwt from 'jsonwebtoken';
import * as request from 'supertest';
import { AppThrottlerGuard } from '../src/common/guards/app-throttler.guard';
import { HttpExceptionFilter } from '../src/common/filters/http-exception.filter';
import { HOUR, Limit, LimitPerIp, LimitShared, MINUTE, emailTracker, refreshTokenTracker, throttlerOptions } from '../src/common/throttling/rate-limits';

const secret = 'test_jwt_access_secret_key_minimum_32_characters_long';
const tokenFor = (userId: string) => `Bearer ${jwt.sign({ userId, role: 'CUSTOMER' }, secret)}`;

@Controller('probe')
class ProbeController {
  @Get('default') everyday() { return { ok: true }; }
  @Limit(2, MINUTE) @Get('tight') tight() { return { ok: true }; }
  @LimitPerIp(2, HOUR) @Post('sign-in') signIn() { return { ok: true }; }
  @Limit(2, MINUTE, emailTracker) @Post('admin-login') adminLogin() { return { ok: true }; }
  @SkipThrottle() @Get('health') health() { return { ok: true }; }
  @Limit(2, MINUTE, refreshTokenTracker) @Post('refresh') refresh() { return { ok: true }; }
}

@Controller('maps-probe')
@LimitShared('maps', 3, HOUR)
class MapsProbeController {
  @Post('route') route() { return { ok: true }; }
  @Post('autocomplete') autocomplete() { return { ok: true }; }
}

describe('Rate limiting (SPEC §10)', () => {
  let app: INestApplication;
  const previousSecret = process.env.JWT_ACCESS_SECRET;

  beforeEach(async () => {
    process.env.JWT_ACCESS_SECRET = secret;
    const options = throttlerOptions();
    // Keep the global ceiling small so the default throttler can be exercised quickly.
    (options as { throttlers: Array<{ name?: string; limit: number }> }).throttlers[0].limit = 5;
    const moduleRef = await Test.createTestingModule({
      imports: [ThrottlerModule.forRoot(options)],
      controllers: [ProbeController, MapsProbeController],
      providers: [{ provide: APP_GUARD, useClass: AppThrottlerGuard }],
    }).compile();
    app = moduleRef.createNestApplication();
    app.useGlobalFilters(new HttpExceptionFilter());
    await app.init();
  });

  afterEach(async () => {
    await app.close();
    process.env.JWT_ACCESS_SECRET = previousSecret;
  });

  it('refuses the call after the limit with 429 RATE_LIMITED and Retry-After', async () => {
    const server = app.getHttpServer();
    await request(server).get('/probe/tight').set('Authorization', tokenFor('user-a')).expect(200);
    await request(server).get('/probe/tight').set('Authorization', tokenFor('user-a')).expect(200);
    const refused = await request(server).get('/probe/tight').set('Authorization', tokenFor('user-a')).expect(429);
    expect(refused.body).toMatchObject({ code: 'RATE_LIMITED', details: { retryAfterSeconds: expect.any(Number) } });
    expect(Number(refused.headers['retry-after'])).toBeGreaterThan(0);
  });

  it('counts signed-in users separately even when they share one IP (carrier NAT)', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 2; i += 1) await request(server).get('/probe/tight').set('Authorization', tokenFor('user-a')).expect(200);
    await request(server).get('/probe/tight').set('Authorization', tokenFor('user-a')).expect(429);
    await request(server).get('/probe/tight').set('Authorization', tokenFor('user-b')).expect(200);
  });

  it('applies the global ceiling to every route, and counts an invalid token against the IP', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 5; i += 1) await request(server).get('/probe/default').set('Authorization', 'Bearer forged').expect(200);
    await request(server).get('/probe/default').expect(429); // no token: same IP, same budget
    await request(server).get('/probe/default').set('Authorization', tokenFor('user-c')).expect(200);
  });

  it('limits sign-in routes per IP whatever account is used', async () => {
    const server = app.getHttpServer();
    await request(server).post('/probe/sign-in').send({ phone: '+2348010000001' }).expect(201);
    await request(server).post('/probe/sign-in').send({ phone: '+2348010000002' }).expect(201);
    await request(server).post('/probe/sign-in').send({ phone: '+2348010000003' }).expect(429);
  });

  it('caps password guesses per admin email, regardless of letter case', async () => {
    const server = app.getHttpServer();
    await request(server).post('/probe/admin-login').send({ email: 'ops@roadaid.ng' }).expect(201);
    await request(server).post('/probe/admin-login').send({ email: 'OPS@roadaid.ng' }).expect(201);
    await request(server).post('/probe/admin-login').send({ email: 'ops@roadaid.ng ' }).expect(429);
    await request(server).post('/probe/admin-login').send({ email: 'finance@roadaid.ng' }).expect(201);
  });

  it('shares one budget across every route of a group (all maps calls together)', async () => {
    const server = app.getHttpServer();
    const auth = tokenFor('user-d');
    await request(server).post('/maps-probe/route').set('Authorization', auth).expect(201);
    await request(server).post('/maps-probe/autocomplete').set('Authorization', auth).expect(201);
    await request(server).post('/maps-probe/route').set('Authorization', auth).expect(201);
    await request(server).post('/maps-probe/autocomplete').set('Authorization', auth).expect(429);
    await request(server).post('/maps-probe/route').set('Authorization', tokenFor('user-e')).expect(201);
  });

  it('counts refreshes per refresh token, so phones sharing a carrier address do not block each other', async () => {
    const server = app.getHttpServer();
    await request(server).post('/probe/refresh').send({ refreshToken: 'token-1' }).expect(201);
    await request(server).post('/probe/refresh').send({ refreshToken: 'token-1' }).expect(201);
    await request(server).post('/probe/refresh').send({ refreshToken: 'token-1' }).expect(429);
    await request(server).post('/probe/refresh').send({ refreshToken: 'token-2' }).expect(201);
  });

  it('never limits a route marked SkipThrottle (health checks)', async () => {
    const server = app.getHttpServer();
    for (let i = 0; i < 8; i += 1) await request(server).get('/probe/health').expect(200);
  });
});

describe('Rate limits on the real endpoints', () => {
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const load = (path: string, name: string) => require(path)[name];
  const limitOf = (controller: any, handler: string, throttler: 'default' | 'ip' | 'shared') => {
    const target = handler ? controller.prototype[handler] : controller;
    const read = (key: string) => Reflect.getMetadata(`THROTTLER:${key}${throttler}`, target) ?? Reflect.getMetadata(`THROTTLER:${key}${throttler}`, controller);
    const limit = read('LIMIT');
    return { limit: typeof limit === 'function' ? limit() : limit, ttl: read('TTL') };
  };

  it.each([
    ['../src/auth/auth.controller', 'AuthController', 'verifyOtp', 'ip', 20, 10 * MINUTE],
    ['../src/auth/auth.controller', 'AuthController', 'pinLogin', 'ip', 20, 10 * MINUTE],
    ['../src/auth/auth.controller', 'AuthController', 'refresh', 'default', 30, MINUTE],
    ['../src/auth/auth.controller', 'AuthController', 'refresh', 'ip', 300, MINUTE],
    ['../src/auth/auth.controller', 'AuthController', 'setPin', 'default', 10, 15 * MINUTE],
    ['../src/auth/auth.controller', 'AuthController', 'deleteAccount', 'default', 5, HOUR],
    ['../src/auth/auth.controller', 'AdminAuthController', 'adminLogin', 'default', 5, 15 * MINUTE],
    ['../src/auth/auth.controller', 'AdminAuthController', 'adminLogin', 'ip', 20, 15 * MINUTE],
    ['../src/maps/maps.controller', 'MapsController', 'route', 'default', 40, MINUTE],
    ['../src/maps/maps.controller', 'MapsController', 'autocomplete', 'default', 30, MINUTE],
    ['../src/maps/maps.controller', 'MapsController', 'place', 'default', 20, MINUTE],
    ['../src/maps/maps.controller', 'MapsController', 'reverse', 'default', 20, MINUTE],
    ['../src/maps/maps.controller', 'MapsController', '', 'shared', 600, HOUR],
    ['../src/pricing/pricing.controller', 'PricingController', 'quote', 'default', 30, MINUTE],
    ['../src/requests/requests.controller', 'RequestsController', 'create', 'default', 10, MINUTE],
    ['../src/providers/providers.controller', 'ProvidersController', 'uploadDocument', 'default', 30, HOUR],
    ['../src/payments/payments.controller', 'PaymentsController', 'initialize', 'default', 10, MINUTE],
    ['../src/support/support.controller', 'SupportController', 'create', 'default', 10, HOUR],
    ['../src/waitlist/waitlist.controller', 'PublicWaitlistController', 'join', 'ip', 20, HOUR],
  ] as const)('%s %s.%s has its %s limit', (path, controllerName, handler, throttler, limit, ttl) => {
    expect(limitOf(load(path, controllerName), handler, throttler)).toEqual({ limit, ttl });
  });

  it('QA X1: has a loose per-IP limit on SMS code requests (30 an hour), on top of the per-number caps', () => {
    const auth = load('../src/auth/auth.controller', 'AuthController');
    expect(limitOf(auth, 'requestOtp', 'ip')).toEqual({ limit: 30, ttl: HOUR });
  });

  it('does not rate limit Paystack webhooks or health checks', () => {
    const webhooks = load('../src/payments/payments.controller', 'WebhooksController');
    const health = load('../src/health/health.controller', 'HealthController');
    expect(Reflect.getMetadata('THROTTLER:SKIPdefault', webhooks)).toBe(true);
    expect(Reflect.getMetadata('THROTTLER:SKIPdefault', health)).toBe(true);
  });
});

describe('Rate-limit settings', () => {
  it('counts IPv6 clients per /64 network and IPv4 clients per address', () => {
    // eslint-disable-next-line @typescript-eslint/no-var-requires
    const { clientIp } = require('../src/common/throttling/rate-limits');
    expect(clientIp({ ip: '2c0f:f5c0:abcd:1234::1' })).toBe(clientIp({ ip: '2c0f:f5c0:abcd:1234:ffff::9' }));
    expect(clientIp({ ip: '2c0f:f5c0:abcd:1234::1' })).not.toBe(clientIp({ ip: '2c0f:f5c0:abcd:9999::1' }));
    expect(clientIp({ ip: '102.89.1.2' })).toBe('102.89.1.2');
    // Express reports IPv4 clients on a dual-stack socket as IPv4-mapped IPv6: they must not share one bucket.
    expect(clientIp({ ip: '::ffff:102.89.1.2' })).toBe('102.89.1.2');
    expect(clientIp({ ip: '::ffff:41.58.9.9' })).not.toBe(clientIp({ ip: '::ffff:102.89.1.2' }));
  });

  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { envSchema } = require('../src/config/env.config');
  // eslint-disable-next-line @typescript-eslint/no-var-requires
  const { otpDailyLimit } = require('../src/auth/auth.service');
  const base = { DATABASE_URL: 'postgresql://x', JWT_ACCESS_SECRET: 'a'.repeat(32), JWT_REFRESH_SECRET: 'b'.repeat(32) };

  it('trusts one proxy (Caddy) by default and treats an empty OTP override as unset', () => {
    const parsed = envSchema.parse({ ...base, OTP_MAX_PER_NUMBER_PER_DAY: '' });
    expect(parsed.TRUST_PROXY_HOPS).toBe(1);
    expect(parsed.OTP_MAX_PER_NUMBER_PER_DAY).toBeUndefined();
    expect(envSchema.safeParse({ ...base, TRUST_PROXY_HOPS: '9' }).success).toBe(false);
  });

  it('allows 3 SMS codes per number a day unless overridden', () => {
    const previous = process.env.OTP_MAX_PER_NUMBER_PER_DAY;
    delete process.env.OTP_MAX_PER_NUMBER_PER_DAY;
    expect(otpDailyLimit()).toBe(3);
    process.env.OTP_MAX_PER_NUMBER_PER_DAY = '5';
    expect(otpDailyLimit()).toBe(5);
    process.env.OTP_MAX_PER_NUMBER_PER_DAY = 'abc';
    expect(otpDailyLimit()).toBe(3);
    if (previous === undefined) delete process.env.OTP_MAX_PER_NUMBER_PER_DAY; else process.env.OTP_MAX_PER_NUMBER_PER_DAY = previous;
  });
});
