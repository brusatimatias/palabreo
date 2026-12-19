import { parseRoomCode, type RoomPlayer, type RoomResponse } from '@palabreo/shared';
import { useCallback, useEffect, useState } from 'react';
import { Navigate, useParams } from 'react-router';
import { copy } from '../copy';
import { fetchRoom } from '../features/room/api';
import { isRoomGone } from '../features/room/errors';
import { RoomEntry } from '../features/room/RoomEntry';
import { RoomNotFound } from '../features/room/RoomNotFound';
import { RoomScreen } from '../features/room/RoomScreen';
import screen from '../features/room/RoomScreen.module.css';
import { RoomView } from '../features/room/RoomView';

type View =
  | { kind: 'loading' }
  | { kind: 'gone' }
  | { kind: 'failed' }
  | { kind: 'entry' }
  | { kind: 'in'; me: RoomPlayer };

function viewOf(room: RoomResponse): View {
  return room.me ? { kind: 'in', me: room.me } : { kind: 'entry' };
}

/**
 * `/sala/:code` (§13.6): the room for a player with its cookie, the entry screen without one,
 * or "no existe o ya venció". A code typed any other way (lowercase, with the dash) is
 * redirected to its canonical link first.
 */
export function Room() {
  const param = useParams().code ?? '';
  const code = parseRoomCode(param);
  if (code && code !== param) return <Navigate to={`/sala/${code}`} replace />;
  if (!code) {
    return (
      <RoomScreen>
        <RoomNotFound />
      </RoomScreen>
    );
  }
  return <RoomByCode key={code} code={code} />;
}

function RoomByCode({ code }: { code: string }) {
  const [view, setView] = useState<View>({ kind: 'loading' });

  useEffect(() => {
    const controller = new AbortController();
    fetchRoom(code, controller.signal)
      .then((room) => setView(viewOf(room)))
      .catch((error: unknown) => {
        if (controller.signal.aborted) return;
        setView({ kind: isRoomGone(error) ? 'gone' : 'failed' });
      });
    return () => controller.abort();
  }, [code]);

  // The room socket keeps failing: the room may be gone, or the cookie no longer valid (expired,
  // or refused after a kick); a network failure leaves the room view reconnecting.
  const recheck = useCallback(() => {
    fetchRoom(code)
      .then((room) => {
        if (!room.me) setView({ kind: 'entry' });
      })
      .catch((error: unknown) => {
        if (isRoomGone(error)) setView({ kind: 'gone' });
      });
  }, [code]);

  if (view.kind === 'in') return <RoomView code={code} me={view.me} onRecheck={recheck} />;
  return (
    <RoomScreen>
      {view.kind === 'loading' && <p className={screen.lead}>{copy.room.loading}</p>}
      {view.kind === 'failed' && (
        <p role="alert" className={screen.lead}>
          {copy.room.failed}
        </p>
      )}
      {view.kind === 'gone' && <RoomNotFound />}
      {view.kind === 'entry' && (
        <RoomEntry
          code={code}
          onJoined={(room) => setView(viewOf(room))}
          onGone={() => setView({ kind: 'gone' })}
        />
      )}
    </RoomScreen>
  );
}
