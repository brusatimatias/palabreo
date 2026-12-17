// Streamers: the channel owners. The id travels in the session cookie and identifies the
// channel everywhere; the overlay token grants read-only access to its game (§5.3, §8).
import { randomBytes } from 'node:crypto';
import { eq } from 'drizzle-orm';
import type { Database } from '../client';
import { streamers } from '../schema';

export type Streamer = typeof streamers.$inferSelect;

/** 32 random bytes in base64url: 43 characters. */
export const OVERLAY_TOKEN_PATTERN = /^[A-Za-z0-9_-]{43}$/;

/** Long and random: it is the only credential of the overlay URL (§5.3). */
export function generateOverlayToken(): string {
  return randomBytes(32).toString('base64url');
}

export async function findStreamerById(db: Database, id: string): Promise<Streamer | null> {
  const [row] = await db.select().from(streamers).where(eq(streamers.id, id));
  return row ?? null;
}

export async function findStreamerByOverlayToken(
  db: Database,
  overlayToken: string,
): Promise<Streamer | null> {
  const [row] = await db.select().from(streamers).where(eq(streamers.overlayToken, overlayToken));
  return row ?? null;
}

/** The fake `dev` streamer used by the development login; created the first time. */
export async function upsertDevStreamer(db: Database): Promise<Streamer> {
  const [row] = await db
    .insert(streamers)
    .values({
      platform: 'dev',
      platformUserId: 'dev-streamer',
      login: 'dev',
      displayName: 'Streamer de prueba',
      overlayToken: generateOverlayToken(),
    })
    // Already there: touch a column so the row comes back, keeping its id and overlay token.
    .onConflictDoUpdate({
      target: [streamers.platform, streamers.platformUserId],
      set: { login: 'dev' },
    })
    .returning();
  if (!row) throw new Error('Upserting the dev streamer returned no row');
  return row;
}

/** A new overlay token; the old URL stops working (§7.9 "Regenerar URL"). */
export async function rotateOverlayToken(db: Database, id: string): Promise<string> {
  const overlayToken = generateOverlayToken();
  const [row] = await db
    .update(streamers)
    .set({ overlayToken })
    .where(eq(streamers.id, id))
    .returning({ overlayToken: streamers.overlayToken });
  if (!row) throw new Error(`No streamer ${id}`);
  return row.overlayToken;
}

/** A streamer as the platform's login returns it, with its tokens already encrypted. */
export type PlatformStreamer = {
  platform: 'twitch' | 'kick';
  platformUserId: string;
  login: string;
  displayName: string;
  avatarUrl: string | null;
  /** Encrypted with the token cipher (§8): never plaintext here. */
  accessToken: string;
  refreshToken: string;
  tokenExpiresAt: Date;
};

/**
 * Creates the streamer on its first login, or refreshes its profile and tokens on the next ones,
 * keeping its id (the channel id) and overlay token.
 */
export async function upsertPlatformStreamer(
  db: Database,
  streamer: PlatformStreamer,
): Promise<Streamer> {
  const { platform, platformUserId, ...profile } = streamer;
  const [row] = await db
    .insert(streamers)
    .values({ platform, platformUserId, ...profile, overlayToken: generateOverlayToken() })
    .onConflictDoUpdate({ target: [streamers.platform, streamers.platformUserId], set: profile })
    .returning();
  if (!row) throw new Error('Upserting a platform streamer returned no row');
  return row;
}

/** A streamer's stored OAuth tokens, still encrypted. Null when it has none (`dev`). */
export async function findStreamerTokens(
  db: Database,
  id: string,
): Promise<{ accessToken: string; refreshToken: string; tokenExpiresAt: Date } | null> {
  const [row] = await db
    .select({
      accessToken: streamers.accessToken,
      refreshToken: streamers.refreshToken,
      tokenExpiresAt: streamers.tokenExpiresAt,
    })
    .from(streamers)
    .where(eq(streamers.id, id));
  if (!row?.accessToken || !row.refreshToken || !row.tokenExpiresAt) return null;
  return {
    accessToken: row.accessToken,
    refreshToken: row.refreshToken,
    tokenExpiresAt: row.tokenExpiresAt,
  };
}

/** Stores refreshed tokens (encrypted by the caller); the refresh token may have changed. */
export async function updateStreamerTokens(
  db: Database,
  id: string,
  tokens: { accessToken: string; refreshToken: string; tokenExpiresAt: Date },
): Promise<void> {
  await db.update(streamers).set(tokens).where(eq(streamers.id, id));
}
