import { formatRoomCode, type RoomPlayer } from '@palabreo/shared';
import { copy } from '../../copy';
import { RoomScreen } from './RoomScreen';
import screen from './RoomScreen.module.css';

export type RoomViewProps = {
  code: string;
  me: RoomPlayer;
};

/** The room once inside (§13.6). */
export function RoomView({ code, me }: RoomViewProps) {
  return (
    <RoomScreen>
      <h1 className={screen.title}>{copy.room.hello(me.name)}</h1>
      <p className={screen.lead}>{copy.room.codeLabel(formatRoomCode(code))}</p>
    </RoomScreen>
  );
}
