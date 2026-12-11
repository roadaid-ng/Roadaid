import { applyDecorators, ExecutionContext, SetMetadata } from '@nestjs/common';
import { DEFAULT_IPV6_SUBNET_PREFIX, normalizeIp, Throttle, ThrottlerModuleOptions } from '@nestjs/throttler';
import { createHash } from 'crypto';
import * as jwt from 'jsonwebtoken';

/**
 * Rate limits (SPEC §10: global throttler limits, OTP per IP, location 1 req/s).
 *
 * Three named throttlers run on every HTTP route:
 * - `default`: per signed-in user (taken from a valid Bearer token), otherwise per client IP. Routes tighten
 *   it with `@Limit`. Per user, not per IP, because Nigerian mobile networks put many phones behind one
 *   shared address (carrier-grade NAT).
 * - `ip`: per client IP, only on routes marked `@LimitPerIp` (code request and check, PIN and admin sign-in, where
 *   there is no user yet). SMS code requests are also capped per number, per install and overall in AuthService.
 * - `shared`: one budget across every route of a group, per user, only where `@LimitShared` is set
 *   (all Google-backed maps calls together).
 *
 * Counters live in memory: the API runs as one instance (SPEC §19.8). A second instance would need a
 * shared store. A refused call returns 429 `RATE_LIMITED` with `Retry-After`.
 */

export const SECOND = 1_000;
export const MINUTE = 60 * SECOND;
export const HOUR = 60 * MINUTE;

/** Every route, per user or IP. The apps poll every 2.5–5 s and stay far below this. */
export const DEFAULT_LIMIT = { limit: 300, ttl: MINUTE };

const IP_LIMIT_FLAG = 'roadaid:ip-limit';
const SHARED_GROUP = 'roadaid:shared-limit-group';
const NO_CEILING = Number.MAX_SAFE_INTEGER; // a named throttler is only active where a route sets its limit

function accessSecret() {
  return process.env.JWT_ACCESS_SECRET || 'development_jwt_access_secret_key_minimum_32_characters_long_for_security';
}

/**
 * The client address. Behind Caddy, `trust proxy` (TRUST_PROXY_HOPS) makes Express read it from X-Forwarded-For.
 * IPv6 addresses count per /64 network: one phone or home can cycle through addresses inside it.
 */
export function clientIp(req: Record<string, any>): string {
  const address = String(req.ip || req.socket?.remoteAddress || 'unknown');
  return address.includes(':') ? normalizeIp(address, DEFAULT_IPV6_SUBNET_PREFIX) : address;
}

/** The signed-in user when the request carries a valid access token, else the client IP. */
export function userOrIpTracker(req: Record<string, any>): string {
  const header = req.headers?.authorization;
  if (typeof header === 'string' && header.startsWith('Bearer ')) {
    try {
      const decoded = jwt.verify(header.slice(7), accessSecret()) as { userId?: unknown };
      if (typeof decoded?.userId === 'string') return `user:${decoded.userId}`;
    } catch {
      // Expired or forged token: count it against the address it came from.
    }
  }
  return `ip:${clientIp(req)}`;
}

export function ipTracker(req: Record<string, any>): string {
  return `ip:${clientIp(req)}`;
}

/** Per lower-cased email in the body (admin sign-in), so guessing one account's password is capped from any address. */
export function emailTracker(req: Record<string, any>): string {
  const email = typeof req.body?.email === 'string' ? req.body.email.trim().toLowerCase() : '';
  return email ? `email:${email}` : `ip:${clientIp(req)}`;
}

/**
 * Per refresh token: a phone refreshes about every 15 minutes, and thousands of phones can share one
 * carrier address, so counting refreshes per IP would refuse real users. (Only a hash is used as the key.)
 */
export function refreshTokenTracker(req: Record<string, any>): string {
  const token = req.body?.refreshToken;
  return typeof token === 'string' && token ? `refresh:${createHash('sha256').update(token).digest('hex')}` : `ip:${clientIp(req)}`;
}

function metadata<T>(context: ExecutionContext, key: string): T | undefined {
  return Reflect.getMetadata(key, context.getHandler()) ?? Reflect.getMetadata(key, context.getClass());
}

export function throttlerOptions(): ThrottlerModuleOptions {
  return {
    throttlers: [
      { name: 'default', ...DEFAULT_LIMIT, getTracker: userOrIpTracker },
      { name: 'ip', limit: NO_CEILING, ttl: MINUTE, getTracker: ipTracker, skipIf: (context) => !metadata<boolean>(context, IP_LIMIT_FLAG) },
      {
        name: 'shared',
        limit: NO_CEILING,
        ttl: HOUR,
        getTracker: userOrIpTracker,
        skipIf: (context) => !metadata<string>(context, SHARED_GROUP),
        generateKey: (context, tracker, name) => `${name}:${metadata<string>(context, SHARED_GROUP)}:${tracker}`,
      },
    ],
  };
}

/** Tighter per-user (or per-IP when signed out) limit for one route. `getTracker` changes who is counted. */
export const Limit = (limit: number | (() => number), ttl: number, getTracker?: (req: Record<string, any>) => string) =>
  Throttle({ default: { limit, ttl, blockDuration: ttl, ...(getTracker ? { getTracker } : {}) } });

/** Per-IP limit for routes used before sign-in (on top of the route's default limit). */
export const LimitPerIp = (limit: number | (() => number), ttl: number) =>
  applyDecorators(SetMetadata(IP_LIMIT_FLAG, true), Throttle({ ip: { limit, ttl, blockDuration: ttl } }));

/** One budget shared by every route in `group`, per user. */
export const LimitShared = (group: string, limit: number, ttl: number) =>
  applyDecorators(SetMetadata(SHARED_GROUP, group), Throttle({ shared: { limit, ttl, blockDuration: ttl } }));

