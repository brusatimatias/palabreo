// Chat rate limits (§8): more than 5 messages per second from one chat user, or 30 from one
// channel, are dropped silently before they reach the engine.

export const USER_MESSAGES_PER_SECOND = 5;
export const CHANNEL_MESSAGES_PER_SECOND = 30;
const WINDOW_MS = 1000;
/** Forget idle keys every so many checks, so the maps don't grow with every chatter ever seen. */
const SWEEP_EVERY = 1000;

/** Sliding one-second window: at most `limit` events per key in any 1000 ms. */
export class SlidingWindowLimiter {
  private readonly hits = new Map<string, number[]>();
  private checks = 0;

  constructor(private readonly limit: number) {}

  /** Records the event and says whether it fits; a rejected event isn't counted. */
  allow(key: string, now: number): boolean {
    if (++this.checks % SWEEP_EVERY === 0) this.sweep(now);
    const recent = (this.hits.get(key) ?? []).filter((at) => now - at < WINDOW_MS);
    if (recent.length >= this.limit) {
      this.hits.set(key, recent);
      return false;
    }
    recent.push(now);
    this.hits.set(key, recent);
    return true;
  }

  size(): number {
    return this.hits.size;
  }

  private sweep(now: number): void {
    for (const [key, times] of this.hits) {
      if (times.every((at) => now - at >= WINDOW_MS)) this.hits.delete(key);
    }
  }
}

/** Both limits of §8: per chat user (within a channel) and per channel. */
export class ChatRateLimiter {
  private readonly users = new SlidingWindowLimiter(USER_MESSAGES_PER_SECOND);
  private readonly channels = new SlidingWindowLimiter(CHANNEL_MESSAGES_PER_SECOND);

  allow(channelId: string, userId: string, now: number): boolean {
    return this.users.allow(`${channelId}\n${userId}`, now) && this.channels.allow(channelId, now);
  }
}
