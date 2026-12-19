import type { RoomResponse } from '@palabreo/shared';
import { copy } from '../../copy';
import { sharedSoundPlayer } from '../game/sounds';
import { joinRoom } from './api';
import { isRoomGone, roomErrorMessage } from './errors';
import { PlayerNameForm } from './PlayerNameForm';
import styles from './RoomEntry.module.css';
import screen from './RoomScreen.module.css';

const text = copy.room.entry;

export type RoomEntryProps = {
  code: string;
  /** Joined: the room as the new player sees it. */
  onJoined: (room: RoomResponse) => void;
  /** The room expired or was deleted meanwhile. */
  onGone: () => void;
};

/**
 * `/sala/:code` without a valid cookie (§13.6). Guests may not have seen the landing, so this
 * screen explains the game in three lines before asking for a name.
 */
export function RoomEntry({ code, onJoined, onGone }: RoomEntryProps) {
  async function join(name: string): Promise<string | null> {
    // Still inside the tap: browsers only let audio start from a gesture (§13.6).
    sharedSoundPlayer().unlock();
    try {
      onJoined(await joinRoom(code, name));
      return null;
    } catch (error) {
      if (isRoomGone(error)) {
        onGone();
        return null;
      }
      return roomErrorMessage(error);
    }
  }

  return (
    <>
      <h1 className={screen.title}>{text.title}</h1>
      <ol className={styles.howTo}>
        {text.howTo.map((line, index) => (
          <li key={line} className={styles.step}>
            <span className={styles.number} aria-hidden="true">
              {index + 1}
            </span>
            {line}
          </li>
        ))}
      </ol>
      <PlayerNameForm submitLabel={text.submit} busyLabel={text.busy} onSubmit={join} />
    </>
  );
}
