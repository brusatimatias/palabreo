// Server clock (§5.3): deadlines travel as server epoch ms next to `serverNow`. The client
// keeps `offset = serverNow - receivedAt` and converts with it, so a wrong local clock never
// moves the timer. One-way latency is ignored: it is a few ms, far below what a second shows.

/** Offset estimated from one server timestamp. */
export function clockOffset(serverNow: number, receivedAt: number): number {
  return serverNow - receivedAt;
}

/** The server's "now" given a local time and the offset. */
export function serverTime(localNow: number, offset: number): number {
  return localNow + offset;
}

/** Milliseconds left until a server deadline, never negative. */
export function msUntil(deadline: number, localNow: number, offset: number): number {
  return Math.max(0, deadline - serverTime(localNow, offset));
}
