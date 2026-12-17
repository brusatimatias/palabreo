import { cleanup, fireEvent, screen, waitFor, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../../src/copy';
import { AccountSection } from '../../src/features/dashboard/AccountSection';
import { GameSection } from '../../src/features/dashboard/GameSection';
import { OverlaySection } from '../../src/features/dashboard/OverlaySection';
import { type DashboardState, initialDashboardState } from '../../src/features/dashboard/state';
import { initialOverlayState, type OverlayState } from '../../src/features/overlay/state';
import { juli } from '../overlay/messages';
import { dashboardContext, jsonResponse, me, mockFetch, renderSection, sentBodies } from './render';

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function gameState(
  game: Partial<OverlayState>,
  extra: Partial<DashboardState> = {},
): DashboardState {
  return {
    ...initialDashboardState,
    ...extra,
    game: { ...initialOverlayState, synced: true, ...game },
  };
}

const controls = () => screen.getByRole('group', { name: copy.dashboard.game.controlsLabel });
const gameText = copy.dashboard.game;

describe('GameSection', () => {
  it('shows "Conectando…" until the snapshot arrives', () => {
    renderSection(<GameSection />, dashboardContext({ game: initialDashboardState }));
    expect(screen.getByText(copy.dashboard.connecting)).toBeTruthy();
    expect(screen.queryByRole('group', { name: gameText.controlsLabel })).toBeNull();
  });

  it('shows the chat status and sends the buttons of the current phase', () => {
    const context = renderSection(
      <GameSection />,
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
      <GameSection />,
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
      <GameSection />,
      dashboardContext({
        me: { ...me, platform: 'twitch' },
        game: gameState({ phase: 'idle', chat: 'error' }),
      }),
    );
    expect(screen.queryByRole('link')).toBeNull();
    cleanup();

    renderSection(<GameSection />, dashboardContext({ game: gameState({ chat: 'authError' }) }));
    expect(screen.queryByRole('link')).toBeNull();
  });

  it('disables the buttons while the game socket is down', () => {
    renderSection(
      <GameSection />,
      dashboardContext({ game: gameState({ phase: 'playing' }), socketStatus: 'offline' }),
    );
    for (const button of within(controls()).getAllByRole('button')) {
      expect(button).toHaveProperty('disabled', true);
    }
  });

  it('explains a rejected command', () => {
    renderSection(
      <GameSection />,
      dashboardContext({
        game: gameState(
          { phase: 'idle' },
          { rejection: { id: 1, command: 'game.start', reason: 'noSavedGame' } },
        ),
      }),
    );
    expect(screen.getByRole('alert').textContent).toBe(gameText.rejected.noSavedGame);
  });

  it('shows the ranking and the live overlay preview', () => {
    renderSection(
      <GameSection />,
      dashboardContext({
        game: gameState({ phase: 'idle' }, { ranking: [{ player: juli, points: 12, words: 2 }] }),
      }),
    );
    const row = screen.getByRole('row', { name: /@juli/ });
    expect(within(row).getByText('12')).toBeTruthy();
    expect(screen.getByTitle(gameText.preview).getAttribute('src')).toBe('/overlay/old-token');
  });

  it('sends simulated chat messages (development only)', async () => {
    const fetchMock = mockFetch((url) =>
      url === '/api/dev/chat' ? jsonResponse(undefined, 202) : jsonResponse({}, 404),
    );
    renderSection(<GameSection />, dashboardContext({ game: gameState({ phase: 'playing' }) }));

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
    renderSection(<GameSection />);
    fireEvent.change(screen.getByLabelText(gameText.simulator.message), {
      target: { value: 'camino' },
    });
    fireEvent.click(screen.getByRole('button', { name: gameText.simulator.send }));
    expect((await screen.findByRole('alert')).textContent).toBe(gameText.simulator.notConnected);
  });
});

describe('OverlaySection', () => {
  const text = copy.dashboard.overlay;

  it('hides the URL until "Mostrar"', () => {
    renderSection(<OverlaySection />);
    expect(screen.queryByDisplayValue(me.overlayUrl)).toBeNull();
    expect(screen.getByText(text.hidden)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: text.show }));
    expect(screen.getByDisplayValue(me.overlayUrl)).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: text.hide }));
    expect(screen.queryByDisplayValue(me.overlayUrl)).toBeNull();
  });

  it('copies the URL even while hidden', async () => {
    const writeText = vi.fn(() => Promise.resolve());
    vi.stubGlobal('navigator', { ...navigator, clipboard: { writeText } });
    renderSection(<OverlaySection />);
    fireEvent.click(screen.getByRole('button', { name: text.copy }));
    expect(await screen.findByRole('button', { name: text.copied })).toBeTruthy();
    expect(writeText).toHaveBeenCalledWith(me.overlayUrl);
  });

  it('lists the OBS steps', () => {
    renderSection(<OverlaySection />);
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual(text.steps);
  });

  it('regenerates the URL only after confirming', async () => {
    const newUrl = 'http://localhost:5173/overlay/new-token';
    const fetchMock = mockFetch(() => jsonResponse({ overlayUrl: newUrl }));
    const context = renderSection(<OverlaySection />);

    fireEvent.click(screen.getByRole('button', { name: text.regenerate }));
    expect(screen.getByRole('alertdialog').textContent).toContain(text.confirm);
    expect(document.activeElement?.textContent).toBe(text.confirmYes);
    fireEvent.click(screen.getByRole('button', { name: text.confirmNo }));
    expect(fetchMock).not.toHaveBeenCalled();

    fireEvent.click(screen.getByRole('button', { name: text.regenerate }));
    fireEvent.click(screen.getByRole('button', { name: text.confirmYes }));
    expect(await screen.findByText(text.regenerated)).toBeTruthy();
    expect(sentBodies(fetchMock, '/api/overlay-token/rotate', 'POST')).toEqual([undefined]);
    expect(context.updateMe).toHaveBeenCalledWith({ overlayUrl: newUrl });
  });

  it('says when regenerating failed', async () => {
    mockFetch(() => jsonResponse({ error: 'INTERNAL' }, 500));
    const context = renderSection(<OverlaySection />);
    fireEvent.click(screen.getByRole('button', { name: text.regenerate }));
    fireEvent.click(screen.getByRole('button', { name: text.confirmYes }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.regenerateFailed);
    expect(context.updateMe).not.toHaveBeenCalled();
  });
});

describe('AccountSection', () => {
  const text = copy.dashboard.account;

  it('falls back to the initial when the avatar cannot load', () => {
    renderSection(
      <AccountSection />,
      dashboardContext({ me: { ...me, avatarUrl: 'https://cdn.example/avatar.png' } }),
    );
    const avatar = document.querySelector('img');
    expect(avatar).not.toBeNull();
    fireEvent.error(avatar!);
    expect(document.querySelector('img')).toBeNull();
    expect(screen.getByText('S')).toBeTruthy();
  });

  it('shows who is logged in and logs out', async () => {
    const context = renderSection(<AccountSection />);
    expect(screen.getByText(me.displayName)).toBeTruthy();
    expect(screen.getByText(text.connectedWith(text.platform.dev))).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: text.logOut }));
    await waitFor(() => expect(context.logOut).toHaveBeenCalled());
  });

  it('says when logging out failed', async () => {
    const context = dashboardContext({ logOut: vi.fn(() => Promise.reject(new Error('down'))) });
    renderSection(<AccountSection />, context);
    fireEvent.click(screen.getByRole('button', { name: text.logOut }));
    expect((await screen.findByRole('alert')).textContent).toBe(text.logOutFailed);
  });
});
