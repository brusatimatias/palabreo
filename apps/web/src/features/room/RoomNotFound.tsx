import { Link } from 'react-router';
import { copy } from '../../copy';
import { buttonClassName } from '../../design/Button';
import screen from './RoomScreen.module.css';

const text = copy.room.notFound;

/** A room that doesn't exist or expired (§13.6, §13.7). */
export function RoomNotFound() {
  return (
    <>
      <h1 className={screen.title}>{text.title}</h1>
      <p className={screen.lead}>{text.text}</p>
      <Link className={buttonClassName('primary', 'lg')} to="/sala/nueva">
        {text.create}
      </Link>
    </>
  );
}
