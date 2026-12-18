import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../../src/copy';
import { AccountBar } from '../../src/features/dashboard/AccountBar';
import { ChatSimulator } from '../../src/features/dashboard/ChatSimulator';
import { ControlsSection } from '../../src/features/dashboard/ControlsSection';
import { Ranking } from '../../src/features/dashboard/Ranking';
import { type DashboardState, initialDashboardState } from '../../src/features/dashboard/state';
import { initialGameViewState, type GameViewState } from '../../src/features/game/state';
import { juli } from '../game/messages';
import { dashboardContext, jsonResponse, me, mockFetch, renderSection, sentBodies } from './render';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function gameState(
  game: Partial<GameViewState>,
  extra: Partial<DashboardState> = {},
): DashboardState {
  return {
    ...initialDashboardState,
    ...extra,
    game: { ...initialGameViewState, synced: true, ...game },
  };
}

const controls = () => screen.getByRole('group', { name: copy.dashboard.game.controlsLabel });
const gameText = copy.dashboard.game;

describe('ControlsSection', () => {
  it('shows "Conectando…" until the snapshot arrives', () => {
    renderSection(<ControlsSection />, dashboardContext({ game: initialDashboardState }));
    expect(screen.getByText(copy.dashboard.connecting)).toBeTruthy();
    expect(screen.queryByRole('group', { name: gameText.controlsLabel })).toBeNull();
  });

  it('shows the chat status and sends the buttons of the current phase', () => {
    const context = renderSection(
      <ControlsSection />,
      dashboardContext({ game: gameState({ phase: 'idle', chat: 'connected' }) }),
    );
    expect(screen.getByText(gameText.chat.connected)).toBeTruthy();
    expect(screen.getByText(gameText.phase.idle)).toBeTruthy();

    fireEvent.click(within(controls()).getByRole('button', { name: gameText.controls.start }));
    expect(context.dismissRejection).toHaveBeenCalled();
    expect(context.send).toHaveBeenCalledWith({ type: 'game.start', from: 'new' });
  });

  it('offers to reconnect the account when the platform rejected it', () => {
    renderSection(
      <ControlsSection />,
      dashboardContext({
        me: { ...me, platform: 'twitch' },
        game: gameState({ phase: 'idle', chat: 'authError' }),
      }),
    );
    expect(screen.getByText(gameText.chat.authError)).toBeTruthy();
    const link = screen.getByRole('link', { name: gameText.reconnect('Twitch') });
    expect(link.getAttribute('href')).toBe('/auth/twitch/login');
  });

  it('offers no reconnect while the chat works, nor for the dev login', () => {
    renderSection(
      <ControlsSection />,
      dashboardContext({
        me: { ...me, platform: 'twitch' },
        game: gameState({ phase: 'idle', chat: 'error' }),
      }),
    );
    expect(screen.queryByRole('link')).toBeNull();
    cleanup();

    renderSection(
      <ControlsSection />,
      dashboardContext({ game: gameState({ chat: 'authError' }) }),
    );
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('disables the buttons while the game socket is down', () => {
    renderSection(
      <ControlsSection />,
      dashboardContext({ game: gameState({ phase: 'playing' }), socketStatus: 'offline' }),
    );
    for (const button of within(controls()).getAllByRole('button')) {
      expect(button).toHaveProperty('disabled', true);
    }
  });

  it('explains a rejected command', () => {
    renderSection(
      <ControlsSection />,
      dashboardContext({
        game: gameState(
          { phase: 'idle' },
          { rejection: { id: 1, command: 'game.start', reason: 'noSavedGame' } },
        ),
      }),
    );
    expect(screen.getByRole('alert').textContent).toBe(gameText.rejected.noSavedGame);
  });

  it('shows the ranking', () => {
    renderSection(<Ranking ranking={[{ player: juli, points: 12, words: 2 }]} />);
    const row = screen.getByRole('row', { name: /@juli/ });
    expect(within(row).getByText('12')).toBeTruthy();
  });

  it('sends simulated chat messages (development only)', async () => {
    const fetchMock = mockFetch((url) =>
      url === '/api/dev/chat' ? jsonResponse(undefined, 202) : jsonResponse({}, 404),
    );
    renderSection(<ChatSimulator />);

    fireEvent.change(screen.getByLabelText(gameText.simulator.user), { target: { value: 'pepe' } });
    fireEvent.change(screen.getByLabelText(gameText.simulator.message), {
      target: { value: ' camino ' },
    });
    fireEvent.click(screen.getByRole('button', { name: gameText.simulator.send }));

    await waitFor(() =>
      expect(sentBodies(fetchMock, '/api/dev/chat', 'POST')).toEqual([
        { username: 'pepe', text: 'camino' },
      ]),
    );
    await waitFor(() =>
      expect(screen.getByLabelText(gameText.simulator.message)).toHaveProperty('value', ''),
    );
  });

  it('says when the simulated chat is not connected', async () => {
    mockFetch(() => jsonResponse({ error: 'CHAT_NOT_CONNECTED' }, 409));
    renderSection(<ChatSimulator />);
    fireEvent.change(screen.getByLabelText(gameText.simulator.message), {
      target: { value: 'camino' },
    });
    fireEvent.click(screen.getByRole('button', { name: gameText.simulator.send }));
    expect((await screen.findByRole('alert')).textContent).toBe(gameText.simulator.notConnected);
  });
});

describe('AccountBar', () => {
  const text = copy.dashboard.account;

  it('falls back to the initial when the avatar cannot load', () => {
    renderSection(
      <AccountBar />,
      dashboardContext({ me: { ...me, avatarUrl: 'https://cdn.example/avatar.png' } }),
    );
    const avatar = document.querySelector('img');
    expect(avatar).not.toBeNull();
    fireEvent.error(avatar!);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('S')).toBeTruthy();
  });

  it('shows who is logged in and logs out', async () => {
    const context = renderSection(<AccountBar />);
    expect(screen.getByText(me.displayName)).toBeTruthy();
    expect(screen.getByText(text.connectedWith(text.platform.dev))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: text.logOut }));
    await waitFor(() => expect(context.logOut).toHaveBeenCalled());
  });

  it('says when logging out failed', async () => {
    const context = dashboardContext({ logOut: vi.fn(() => Promise.reject(new Error('down'))) });
    renderSection(<AccountBar />, context);
    fireEvent.click(screen.getByRole('button', { name: text.logOut }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.logOutFailed);
  });
});
