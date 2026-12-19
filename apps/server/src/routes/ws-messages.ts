// What the game page socket and the room socket handle alike (§5.5): reading their JSON
// messages, and applying a game command with its rejection sent back to the socket.
import type { Command } from '@palabreo/shared';
import type { WebSocket } from '@fastify/websocket';
import type { FastifyBaseLogger } from 'fastify';
import type { z } from 'zod';
import { CommandRejectedError, type GameEngine } from '../engine';
import type { ChannelEvents } from '../realtime/channel-events';
import type { RealtimeHub } from '../realtime/hub';

/** Reads JSON messages, validates them and drops anything else silently. */
export function onMessages<S extends z.ZodType>(
  socket: WebSocket,
  schema: S,
  handle: (message: z.infer<S>) => void,
): void {
  socket.on('message', (data, isBinary) => {
    // Text frames arrive as a Buffer (ws' default binaryType); anything else is not ours.
    if (isBinary || !Buffer.isBuffer(data)) return;
    let json: unknown;
    try {
      json = JSON.parse(data.toString('utf8'));
    } catch {
      return;
    }
    const parsed = schema.safeParse(json);
    if (parsed.success) handle(parsed.data);
  });
}

/** Commands after which the game was replaced or cleared: clients need a fresh snapshot. */
const RESETTING_COMMANDS = new Set<Command['type']>(['game.start', 'game.restart', 'game.stop']);

export type GameCommandContext = {
  engine: Pick<GameEngine, 'handleCommand'>;
  channelEvents: ChannelEvents;
  hub: Pick<RealtimeHub, 'reply'>;
  log: FastifyBaseLogger;
};

/** Applies a game command from an authorized socket; a rejection goes back to that socket. */
export function runGameCommand(
  { engine, channelEvents, hub, log }: GameCommandContext,
  channelId: string,
  socket: WebSocket,
  command: Command,
): void {
  engine
    .handleCommand(channelId, command)
    .then(() => {
      if (RESETTING_COMMANDS.has(command.type)) {
        channelEvents.notify(channelId, { type: 'game.reset' });
      }
    })
    .catch((error: unknown) => {
      // Only a closed set of reasons reaches the client; details stay in the logs.
      const rejected = error instanceof CommandRejectedError;
      const entry = { err: error, channelId, command: command.type };
      if (rejected) log.info(entry, 'command rejected');
      else log.error(entry, 'command failed');
      hub.reply(socket, {
        type: 'command.rejected',
        command: command.type,
        reason: rejected ? error.reason : 'internal',
      });
    });
}
