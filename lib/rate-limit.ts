import { NextResponse, type NextRequest } from 'next/server';

export interface RateLimitOptions {
  /** Logical name for the protected route or action, e.g. 'guest-upload'. */
  bucket: string;
  /** Maximum number of requests allowed inside the time window. */
  limit: number;
  /** Sliding time window length in milliseconds. */
  windowMs: number;
  /** Optional extra key part, such as an event ID. */
  keySuffix?: string;
}

export interface RateLimitDecision {
  allowed: boolean;
  limit: number;
  remaining: number;
  resetAtMs: number;
  retryAfterSeconds: number;
}

export interface RateLimitStore {
  consume(key: string, limit: number, windowMs: number, nowMs?: number): Promise<RateLimitDecision>;
  reset(): void;
}

const MAX_BUCKETS_BEFORE_SWEEP = 2000;

/**
 * In-memory sliding-window rate limiter.
 * Behind the RateLimitStore interface so a shared store (like Redis) can replace it later.
 */
class InMemoryRateLimitStore implements RateLimitStore {
  private readonly hits = new Map<string, number[]>();

  async consume(
    key: string,
    limit: number,
    windowMs: number,
    nowMs: number = Date.now()
  ): Promise<RateLimitDecision> {
    const safeLimit = Math.max(1, Math.floor(limit));
    const safeWindow = Math.max(1000, Math.floor(windowMs));
    const cutoff = nowMs - safeWindow;

    if (this.hits.size >= MAX_BUCKETS_BEFORE_SWEEP) {
      this.sweepExpired(cutoff);
    }

    const existing = this.hits.get(key) ?? [];
    const recent = existing.filter((ts) => ts > cutoff);

    if (recent.length >= safeLimit) {
      const oldestInWindow = recent[0] ?? nowMs;
      const resetAtMs = oldestInWindow + safeWindow;
      const retryAfterSeconds = Math.max(1, Math.ceil((resetAtMs - nowMs) / 1000));
      this.hits.set(key, recent);
      return {
        allowed: false,
        limit: safeLimit,
        remaining: 0,
        resetAtMs,
        retryAfterSeconds,
      };
    }

    recent.push(nowMs);
    this.hits.set(key, recent);
    const oldestInWindow = recent[0] ?? nowMs;
    const resetAtMs = oldestInWindow + safeWindow;

    return {
      allowed: true,
      limit: safeLimit,
      remaining: Math.max(0, safeLimit - recent.length),
      resetAtMs,
      retryAfterSeconds: 0,
    };
  }

  reset(): void {
    this.hits.clear();
  }

  private sweepExpired(cutoff: number): void {
    this.hits.forEach((timestamps, key) => {
      const active = timestamps.filter((ts) => ts > cutoff);
      if (active.length === 0) {
        this.hits.delete(key);
      } else {
        this.hits.set(key, active);
      }
    });
  }
}

let activeStore: RateLimitStore = new InMemoryRateLimitStore();

/** Swap the underlying rate limit store (for example, to plug in Redis or a test mock). */
export function setRateLimitStore(store: RateLimitStore): void {
  activeStore = store;
}

/** Clear all stored counters (useful in automated tests). */
export function resetRateLimitStore(): void {
  activeStore.reset();
}

/** Extract the caller's best-effort IP address from standard proxy headers. */
export function getClientIp(request: NextRequest): string {
  const forwarded = request.headers.get('x-forwarded-for');
  if (forwarded) {
    const first = forwarded.split(',')[0]?.trim();
    if (first) return first;
  }

  const realIp = request.headers.get('x-real-ip')?.trim();
  if (realIp) return realIp;

  const cfIp = request.headers.get('cf-connecting-ip')?.trim();
  if (cfIp) return cfIp;

  return 'unknown';
}

/** Check and record one hit against a custom rate-limit key. */
export async function checkRateLimit(
  key: string,
  limit: number,
  windowMs: number,
  nowMs?: number
): Promise<RateLimitDecision> {
  return activeStore.consume(key, limit, windowMs, nowMs);
}

/**
 * Enforces a rate limit for a Next.js API request.
 * Returns a 429 Too Many Requests response when blocked, or null when allowed.
 */
export async function enforceRateLimit(
  request: NextRequest,
  options: RateLimitOptions
): Promise<NextResponse | null> {
  const ip = getClientIp(request);
  const keyParts = [options.bucket, ip];
  if (options.keySuffix) {
    keyParts.push(options.keySuffix);
  }
  const key = keyParts.join(':');

  const decision = await checkRateLimit(key, options.limit, options.windowMs);
  if (decision.allowed) {
    return null;
  }

  return NextResponse.json(
    { error: 'Too many requests. Please wait and try again.' },
    {
      status: 429,
      headers: {
        'Retry-After': String(decision.retryAfterSeconds),
        'X-RateLimit-Limit': String(decision.limit),
        'X-RateLimit-Remaining': '0',
        'X-RateLimit-Reset': String(Math.ceil(decision.resetAtMs / 1000)),
      },
    }
  );
}
