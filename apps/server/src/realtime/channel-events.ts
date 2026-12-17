// In-process fan-out of channel events: the engine publishes, the WebSocket hub subscribes.
// Keeps the engine unaware of sockets (§5.2) and lets routes notify the hub too.
import type { EngineEvent } from '../engine';

/** Something the realtime layer must react to besides game events. */
export type ChannelNotice =
  /** Settings that change what the overlay shows (layout, sound): push a fresh snapshot (§5.3). */
  | { type: 'settings.changed' }
  /** A dashboard command reset the game (start, restart, stop): push a fresh snapshot. */
  | { type: 'game.reset' }
  /** The overlay token was regenerated: close the overlays opened with the old one (§8). */
  | { type: 'overlay.tokenRotated' };

export type ChannelMessage =
  { kind: 'events'; events: EngineEvent[] } | { kind: 'notice'; notice: ChannelNotice };

type Listener = (channelId: string, message: ChannelMessage) => void;

export class ChannelEvents {
  private readonly listeners = new Set<Listener>();

  subscribe(listener: Listener): () => void {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  }

  publishEvents(channelId: string, events: EngineEvent[]): void {
    this.publish(channelId, { kind: 'events', events });
  }

  notify(channelId: string, notice: ChannelNotice): void {
    this.publish(channelId, { kind: 'notice', notice });
  }

  private publish(channelId: string, message: ChannelMessage): void {
    for (const listener of this.listeners) listener(channelId, message);
  }
}
