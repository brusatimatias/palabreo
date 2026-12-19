import { type Command, isRunningPhase, type RoomPlayer } from '@palabreo/shared';
import { useCallback, useEffect, useMemo } from 'react';
import { copy } from '../../copy';
import { PlayerNameFormat, roomName } from '../../design/playerName';
import { Ranking } from '../dashboard/Ranking';
import { SettingsPanel } from '../dashboard/SettingsSection';
import { GameStage } from '../game/GameStage';
import { SlotsLayoutContext } from '../game/slotsLayout';
import type { GameViewState } from '../game/state';
import type { SocketStatus } from '../../realtime/socket';
import { AgainBar } from './AgainBar';
import { roomSettings } from './api';
import { GuessBar } from './GuessBar';
import { PlayersPanel } from './PlayersPanel';
import { RoomControls } from './RoomControls';
import { RoomClosed } from './RoomClosed';
import { RoomHeader } from './RoomHeader';
import { RoomLobby } from './RoomLobby';
import { useRoomGame } from './useRoomGame';
import { useVisibleHeight } from './useVisibleHeight';
import styles from './RoomView.module.css';

/** How often a room whose socket is offline is read again. */
export const RECHECK_EVERY_MS = 30_000;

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
 * The room once inside (§13.6): one view for everyone; the host also gets the game controls,
 * the settings and the kick. The
 * game area is the game page's, with names without `@`; the waiting room takes its place before
 * a game, and the field to send words sits under it.
 */
export function RoomView({ code, me, onRecheck }: RoomViewProps) {
  const room = useRoomGame(code);
  const { state, status, exit, send, playSound } = room;
  const game = state.page.game;
  const tick = useCallback(() => playSound('tick'), [playSound]);
  useVisibleHeight();

  // While the socket can't get back, read the room again now and then: it may have expired, or
  // the cookie may be gone, and then reconnecting would never work (§13.7).
  useEffect(() => {
    if (status !== 'offline') return;
    onRecheck();
    const timer = setInterval(onRecheck, RECHECK_EVERY_MS);
    return () => clearInterval(timer);
  }, [status, onRecheck]);

  const guess = useCallback((text: string) => send({ type: 'guess', text }), [send]);
  const start = useCallback(
    (from: 'new' | 'saved') => void send({ type: 'game.start', from }),
    [send],
  );
  const { dismissRejection } = room;
  const command = useCallback(
    (next: Command) => {
      dismissRejection();
      send(next);
    },
    [dismissRejection, send],
  );
  const kick = useCallback(
    (playerId: string) => void send({ type: 'room.kick', playerId }),
    [send],
  );
  // Kept across renders: the settings form loads once per source.
  const settingsSource = useMemo(() => roomSettings(code), [code]);

  if (exit) return <RoomClosed exit={exit} onPlayHere={room.reconnect} />;

  const open = status === 'open';
  const restarting = game.chat === 'restarting';
  const lobby = game.synced && !restarting && game.phase === 'idle';
  const over = game.synced && !restarting && game.phase === 'gameOver';

  return (
    <PlayerNameFormat.Provider value={roomName}>
      <SlotsLayoutContext.Provider value="scroll">
        <div className={styles.page}>
          {/* On a phone, header and game take exactly the visible height, keyboard included. */}
          <div className={styles.screen}>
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
                <AgainBar
                  isHost={me.isHost}
                  onStart={open ? () => command({ type: 'game.restart' }) : null}
                />
              ) : (
                <GuessBar disabledReason={guessDisabledReason(game, status)} onGuess={guess} />
              )}
            </main>
          </div>
          <aside className={styles.side}>
            {/* The host's controls first: on a phone the column is under the game (§13.6). */}
            {me.isHost && <RoomControls page={state.page} disabled={!open} onCommand={command} />}
            <PlayersPanel
              players={state.players}
              meId={me.id}
              onKick={me.isHost ? kick : undefined}
            />
            <Ranking ranking={state.page.ranking} />
            {me.isHost && (
              <SettingsPanel
                running={game.synced && isRunningPhase(game.phase)}
                onUnauthorized={onRecheck}
                source={settingsSource}
                withSound={false}
              />
            )}
          </aside>
        </div>
      </SlotsLayoutContext.Provider>
    </PlayerNameFormat.Provider>
  );
}
