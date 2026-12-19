import { copy } from '../../copy';
import { buttonClassName } from '../../design/Button';
import { RoomCodeField } from '../room/RoomCodeField';
import { newRoomUrl, roomUrl } from './appUrl';
import styles from './RoomButtons.module.css';

const text = copy.landing.ways;

export type RoomButtonsProps = {
  /** A button was used: the app may take a while to wake up (§12). */
  onLeave: () => void;
  /**
   * Goes to a room's page in the app: a full navigation by default, on purpose, since the landing
   * has no router (it's also a static site on its own domain). Tests pass their own.
   */
  goTo?: (url: string) => void;
};

const navigate = (url: string) => window.location.assign(url);

/**
 * "Con amigos" (§7.10, §13.2): "Crear una sala", and the join-by-code field. The landing is a
 * static site: the field only checks the code's format here, and a good one goes to the room's
 * page in the app, which says whether the room exists.
 */
export function RoomButtons({ onLeave, goTo = navigate }: RoomButtonsProps) {
  return (
    <div className={styles.room}>
      <a className={buttonClassName('primary', 'lg')} href={newRoomUrl()} onClick={onLeave}>
        {text.createRoom}
      </a>
      <div className={styles.join}>
        <p className={styles.prompt}>{copy.room.join.title}</p>
        <RoomCodeField
          onCode={(code) => {
            onLeave();
            goTo(roomUrl(code));
          }}
        />
      </div>
    </div>
  );
}
