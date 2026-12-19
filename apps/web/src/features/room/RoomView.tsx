import type { RoomPlayer } from '@palabreo/shared';
import { useCallback, useEffect } from 'react';
import { copy } from '../../copy';
import { PlayerNameFormat, roomName } from '../../design/playerName';
import { Ranking } from '../dashboard/Ranking';
import { GameStage } from '../game/GameStage';
import type { GameViewState } from '../game/state';
import type { SocketStatus } from '../../realtime/socket';
import { AgainBar } from './AgainBar';
import { GuessBar } from './GuessBar';
import { PlayersPanel } from './PlayersPanel';
import { RoomClosed } from './RoomClosed';
import { RoomHeader } from './RoomHeader';
import { RoomLobby } from './RoomLobby';
import { useRoomGame } from './useRoomGame';
import styles from './RoomView.module.css';

export type RoomViewProps = {
  code: string;
  me: RoomPlayer;
  /** The socket keeps failing: read the room again (expired room, lost or refused cookie). */
  onRecheck: () => void;
};

/** Why the guess field is off, or null while a round runs (§13.5). */
function guessDisabledReason(game: GameViewState, status: SocketStatus): string | null {
  const text = copy.room.guess;
  if (status !== 'open') return text.offline;
  switch (game.phase) {
    case 'playing':
      return null;
    case 'paused':
      return text.paused;
    case 'levelEnd':
      return text.ended;
    default:
      return text.waiting;
  }
}

/**
 * The room once inside (§13.6): one view for everyone, the host with the controls besides. The
 * game area is the game page's, with names without `@`; the waiting room takes its place before
 * a game, and the field to send words sits under it.
 */
export function RoomView({ code, me, onRecheck }: RoomViewProps) {
  const room = useRoomGame(code);
  const { state, status, exit, send, playSound } = room;
  const game = state.page.game;
  const tick = useCallback(() => playSound('tick'), [playSound]);

  useEffect(() => {
    if (status === 'offline') onRecheck();
  }, [status, onRecheck]);

  const guess = useCallback((text: string) => send({ type: 'guess', text }), [send]);
  const start = useCallback(
    (from: 'new' | 'saved') => void send({ type: 'game.start', from }),
    [send],
  );

  if (exit) return <RoomClosed exit={exit} onPlayHere={room.reconnect} />;

  const open = status === 'open';
  const restarting = game.chat === 'restarting';
  const lobby = game.synced && !restarting && game.phase === 'idle';
  const over = game.synced && !restarting && game.phase === 'gameOver';

  return (
    <PlayerNameFormat.Provider value={roomName}>
      <div className={styles.page}>
        <RoomHeader code={code} soundOn={room.soundOn} onSoundChange={room.setSoundOn} />
        <main className={styles.main}>
          <div className={styles.stage}>
            {lobby ? (
              <RoomLobby
                code={code}
                players={state.players}
                isHost={me.isHost}
                resumable={state.page.resumable}
                onStart={open ? start : null}
              />
            ) : (
              <GameStage
                game={game}
                socketStatus={status}
                onToastDone={room.dismissToast}
                onCountdownTick={tick}
              />
            )}
          </div>
          {over ? (
            <AgainBar isHost={me.isHost} onStart={open ? () => start('new') : null} />
          ) : (
            <GuessBar disabledReason={guessDisabledReason(game, status)} onGuess={guess} />
          )}
        </main>
        <aside className={styles.side}>
          <PlayersPanel players={state.players} meId={me.id} />
          <Ranking ranking={state.page.ranking} />
        </aside>
      </div>
    </PlayerNameFormat.Provider>
  );
}
