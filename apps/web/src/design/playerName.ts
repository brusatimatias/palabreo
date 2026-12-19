// How a player's name is shown (§7.5): with the chat's `@` on the streamer's game page, as is
// in a room, where nobody writes from a chat. Every component that shows a name reads it here.
import { createContext, useContext } from 'react';
import { copy } from '../copy';

export type NameFormat = (name: string) => string;

/** The chat's `@name`, the default everywhere but in rooms. */
export const chatName: NameFormat = copy.locks.name;

/** A room's player name, without `@`. */
export const roomName: NameFormat = (name) => name;

export const PlayerNameFormat = createContext<NameFormat>(chatName);

export function usePlayerName(): NameFormat {
  return useContext(PlayerNameFormat);
}
