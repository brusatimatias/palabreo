import { describe, expect, it } from 'vitest';
import {
  CHANNEL_MESSAGES_PER_SECOND,
  ChatRateLimiter,
  SlidingWindowLimiter,
  USER_MESSAGES_PER_SECOND,
} from '../../src/adapters/rate-limit';

const T0 = 1_000_000;

describe('SlidingWindowLimiter', () => {
  it('allows up to the limit in any 1000 ms and drops the rest', () => {
    const limiter = new SlidingWindowLimiter(3);
    const results = [0, 100, 200, 300, 999].map((t) => limiter.allow('k', T0 + t));
    expect(results).toEqual([true, true, true, false, false]);
    // The first hit leaves the window at T0 + 1000.
    expect(limiter.allow('k', T0 + 1000)).toBe(true);
    expect(limiter.allow('k', T0 + 1001)).toBe(false);
  });

  it("doesn't count rejected events", () => {
    const limiter = new SlidingWindowLimiter(1);
    expect(limiter.allow('k', T0)).toBe(true);
    for (let t = 1; t < 1000; t += 100) expect(limiter.allow('k', T0 + t)).toBe(false);
    expect(limiter.allow('k', T0 + 1000)).toBe(true);
  });

  it('keeps keys apart and forgets idle ones', () => {
    const limiter = new SlidingWindowLimiter(1);
    expect(limiter.allow('a', T0)).toBe(true);
    expect(limiter.allow('b', T0)).toBe(true);
    // 1000 checks later, at a time when every key is idle, they are swept.
    for (let i = 0; i < 1000; i++) limiter.allow(`other-${i % 2}`, T0 + 10_000 + i * 2000);
    expect(limiter.size()).toBeLessThanOrEqual(2);
  });
});

describe('ChatRateLimiter (§8)', () => {
  it('drops a chat user past 5 messages per second', () => {
    const limiter = new ChatRateLimiter();
    const allowed = Array.from({ length: 7 }, (_, i) => limiter.allow('c1', 'ana', T0 + i));
    expect(allowed.filter(Boolean)).toHaveLength(USER_MESSAGES_PER_SECOND);
    // Other users, and the same user in another channel, are not affected.
    expect(limiter.allow('c1', 'beto', T0 + 10)).toBe(true);
    expect(limiter.allow('c2', 'ana', T0 + 10)).toBe(true);
  });

  it('drops a channel past 30 messages per second', () => {
    const limiter = new ChatRateLimiter();
    const allowed = Array.from({ length: 40 }, (_, i) => limiter.allow('c1', `user-${i}`, T0 + i));
    expect(allowed.filter(Boolean)).toHaveLength(CHANNEL_MESSAGES_PER_SECOND);
    expect(limiter.allow('c2', 'user-0', T0 + 50)).toBe(true);
  });
});
