import { sha256Hex } from './billCardHelpers.js';

export interface RateLimitResult {
  allowed: boolean;
  remaining: number;
  retryAfterSeconds: number;
}

interface RateLimitBucket {
  count: number;
  resetAtMs: number;
}

const DEFAULT_WINDOW_MS = 60_000;
const DEFAULT_MAX_REQUESTS = 60;
const MAX_BUCKETS = 2_000;

export class InMemoryRateLimiter {
  private readonly buckets = new Map<string, RateLimitBucket>();

  constructor(
    private readonly maxRequests: number = DEFAULT_MAX_REQUESTS,
    private readonly windowMs: number = DEFAULT_WINDOW_MS,
  ) {}

  check(hashedKey: string, nowMs: number = Date.now()): RateLimitResult {
    this.pruneIfNeeded(nowMs);

    const existing = this.buckets.get(hashedKey);
    if (!existing || existing.resetAtMs <= nowMs) {
      this.buckets.set(hashedKey, {
        count: 1,
        resetAtMs: nowMs + this.windowMs,
      });
      return {
        allowed: true,
        remaining: Math.max(0, this.maxRequests - 1),
        retryAfterSeconds: Math.ceil(this.windowMs / 1000),
      };
    }

    if (existing.count >= this.maxRequests) {
      const retryAfterSeconds = Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000));
      return {
        allowed: false,
        remaining: 0,
        retryAfterSeconds,
      };
    }

    existing.count += 1;
    return {
      allowed: true,
      remaining: Math.max(0, this.maxRequests - existing.count),
      retryAfterSeconds: Math.max(1, Math.ceil((existing.resetAtMs - nowMs) / 1000)),
    };
  }

  reset(): void {
    this.buckets.clear();
  }

  private pruneIfNeeded(nowMs: number): void {
    if (this.buckets.size < MAX_BUCKETS) {
      return;
    }
    for (const [key, bucket] of this.buckets.entries()) {
      if (bucket.resetAtMs <= nowMs) {
        this.buckets.delete(key);
      }
    }
    if (this.buckets.size >= MAX_BUCKETS) {
      this.buckets.clear();
    }
  }
}

export const publicBillRateLimiter = new InMemoryRateLimiter(
  DEFAULT_MAX_REQUESTS,
  DEFAULT_WINDOW_MS,
);

export function getClientIpFromRequest(request: Request): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) {
      return first;
    }
  }
  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) {
    return realIp;
  }
  return 'unknown';
}

/**
 * Computes a privacy-preserving rate-limit key from hashed IP and hashed token.
 * Raw tokens and raw IP addresses are never stored as map keys.
 */
export async function buildHashedRateLimitKey(
  scope: 'bill-card' | 'bill-og',
  ip: string,
  token: string | null,
): Promise<string> {
  const tokenSeed = token ? token.trim() : 'missing';
  const [ipHash, tokenHash] = await Promise.all([sha256Hex(ip), sha256Hex(tokenSeed)]);
  return `${scope}:${ipHash.slice(0, 16)}:${tokenHash.slice(0, 16)}`;
}
