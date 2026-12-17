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
