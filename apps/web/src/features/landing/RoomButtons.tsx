import { copy } from '../../copy';
import { buttonClassName } from '../../design/Button';
import { RoomCodeField } from '../room/RoomCodeField';
import { newRoomUrl, roomUrl } from './appUrl';
import styles from './RoomButtons.module.css';

const text = copy.landing.ways;

export type RoomButtonsProps = {
  /** A button was used: the app may take a while to wake up (§12). */
  onLeave: () => void;
};

/**
 * "Con amigos" (§7.10, §13.2): "Crear una sala", and the join-by-code field. The landing is a
 * static site: the field only checks the code's format here, and a good one goes to the room's
 * page in the app, which says whether the room exists.
 */
export function RoomButtons({ onLeave }: RoomButtonsProps) {
  return (
    <div className={styles.room}>
      <a className={buttonClassName('primary', 'lg')} href={newRoomUrl()} onClick={onLeave}>
        {text.createRoom}
      </a>
      <div className={styles.join}>
        <p className={styles.prompt}>{text.joinPrompt}</p>
        <RoomCodeField
          onCode={(code) => {
            onLeave();
            window.location.assign(roomUrl(code));
          }}
        />
      </div>
    </div>
  );
}
