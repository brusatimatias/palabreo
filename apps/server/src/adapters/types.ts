// Chat adapters (§5.1): each platform turns its chat into normalized ChatMessages.
import type { ChatMessage, ConnectionStatus, Platform } from '@palabreo/shared';

/** A streamer's channel, as an adapter needs it to listen to the chat. */
export type ConnectedChannel = {
  /** Streamer id in our database: the channel id everywhere. */
  channelId: string;
  platform: Platform;
  /** User id of the streamer on the platform. */
  platformUserId: string;
  login: string;
};

export interface ChatAdapter {
  platform: Platform;
  connect(channel: ConnectedChannel): Promise<void>;
  disconnect(channelId: string): Promise<void>;
  onMessage(handler: (message: ChatMessage) => void): void;
  /**
   * Status changes the adapter detects on its own after `connect` (a dropped EventSub session,
   * a revoked token), shown on the dashboard (§7.9). Optional: the dev adapter has none.
   */
  onStatusChange?(handler: (channelId: string, status: ConnectionStatus) => void): void;
}
