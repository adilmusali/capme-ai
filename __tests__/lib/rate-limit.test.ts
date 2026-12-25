import { checkRateLimit, resetRateLimitStore } from '@/lib/rate-limit';

describe('rate-limit', () => {
  beforeEach(() => {
    resetRateLimitStore();
  });

  it('allows requests up to the limit and blocks excess requests inside the window', async () => {
    const start = 1_700_000_000_000;

    const first = await checkRateLimit('upload:1.2.3.4', 2, 10_000, start);
    const second = await checkRateLimit('upload:1.2.3.4', 2, 10_000, start + 1_000);
    const third = await checkRateLimit('upload:1.2.3.4', 2, 10_000, start + 2_000);

    expect(first.allowed).toBe(true);
    expect(first.remaining).toBe(1);

    expect(second.allowed).toBe(true);
    expect(second.remaining).toBe(0);

    expect(third.allowed).toBe(false);
    expect(third.remaining).toBe(0);
    expect(third.retryAfterSeconds).toBeGreaterThanOrEqual(1);
  });

  it('allows requests again after the sliding window expires', async () => {
    const start = 1_700_000_000_000;

    await checkRateLimit('scan:9.8.7.6', 1, 5_000, start);
    const blocked = await checkRateLimit('scan:9.8.7.6', 1, 5_000, start + 2_000);
    const allowedAgain = await checkRateLimit('scan:9.8.7.6', 1, 5_000, start + 5_001);

    expect(blocked.allowed).toBe(false);
    expect(allowedAgain.allowed).toBe(true);
  });
});
