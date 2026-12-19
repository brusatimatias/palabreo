import { Link } from 'react-router';
import { copy } from '../../copy';
import { Button, buttonClassName } from '../../design/Button';
import { RoomScreen } from './RoomScreen';
import screen from './RoomScreen.module.css';
import type { RoomExit } from './useRoomGame';

const text = copy.room.closed;

export type RoomClosedProps = {
  exit: RoomExit;
  /** Only after `replaced`: take the room back on this page. */
  onPlayHere: () => void;
};

/** The room page left for good, without reconnecting (§13.6): kicked, or opened elsewhere. */
export function RoomClosed({ exit, onPlayHere }: RoomClosedProps) {
  const kicked = exit === 'kicked';
  return (
    <RoomScreen>
      <h1 className={screen.title}>{kicked ? text.kickedTitle : text.replacedTitle}</h1>
      <p className={screen.lead}>{kicked ? text.kickedText : text.replacedText}</p>
      {kicked ? (
        <Link className={buttonClassName('primary', 'lg')} to="/">
          {text.home}
        </Link>
      ) : (
        <Button size="lg" onClick={onPlayHere}>
          {text.playHere}
        </Button>
      )}
    </RoomScreen>
  );
}
