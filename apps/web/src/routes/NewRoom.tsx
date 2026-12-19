import { useNavigate } from 'react-router';
import { copy } from '../copy';
import { sharedSoundPlayer } from '../features/game/sounds';
import { createRoom } from '../features/room/api';
import { roomErrorMessage } from '../features/room/errors';
import { PlayerNameForm } from '../features/room/PlayerNameForm';
import { RoomCodeField } from '../features/room/RoomCodeField';
import { RoomScreen } from '../features/room/RoomScreen';
import screen from '../features/room/RoomScreen.module.css';

const text = copy.room.create;

/** `/sala/nueva` (§13.2): create a room with your name, or join one with its code. */
export function NewRoom() {
  const navigate = useNavigate();

  async function create(name: string): Promise<string | null> {
    // Still inside the tap: browsers only let audio start from a gesture (§13.6).
    sharedSoundPlayer().unlock();
    try {
      const code = await createRoom(name);
      void navigate(`/sala/${code}`);
      return null;
    } catch (error) {
      return roomErrorMessage(error);
    }
  }

  return (
    <RoomScreen>
      <h1 className={screen.title}>{text.title}</h1>
      <p className={screen.lead}>{text.lead}</p>
      <PlayerNameForm submitLabel={text.submit} busyLabel={text.busy} onSubmit={create} />
      <section className={screen.divider} aria-labelledby="join-by-code">
        <h2 id="join-by-code" className={screen.subtitle}>
          {copy.room.join.title}
        </h2>
        <RoomCodeField onCode={(code) => void navigate(`/sala/${code}`)} />
      </section>
    </RoomScreen>
  );
}
