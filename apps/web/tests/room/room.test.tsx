// The room pages (§13.2, §13.3, §13.5, §13.6): creating, joining by link or code, the entry
// screen and its errors, and the room view for the host and for a guest over a fake socket.
import {
  DEFAULT_SETTINGS,
  ROOM_REPLACED_CLOSE,
  type RoomPlayerState,
  type RoomResponse,
  type RoomServerMessage,
} from '@palabreo/shared';
import { act, cleanup, fireEvent, render, screen, within } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../../src/copy';
import { RECHECK_EVERY_MS } from '../../src/features/room/RoomView';
import { SOUND_STORAGE_KEY } from '../../src/features/room/useSoundPreference';
import { routes } from '../../src/router';
import { jsonResponse, mockFetch, sentBodies } from '../dashboard/render';
import { juli, roundStarted, snapshot } from '../game/messages';

const CODE = 'K7Q2M9XD';
const SHOWN = 'K7Q2-M9XD';
const HOST: RoomPlayerState = {
  id: '3f0c8b5e-2a4d-4c7e-9a1b-5d6e7f8a9b0c',
  name: 'Juli',
  isHost: true,
  online: true,
};
const GUEST: RoomPlayerState = {
  id: '7a1b2c3d-4e5f-4a6b-8c7d-9e0f1a2b3c4d',
  name: 'Tomi',
  isHost: false,
  online: true,
};

/** A WebSocket the test plays the server of. */
class FakeWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  static readonly CLOSING = 2;
  static readonly CLOSED = 3;
  static instances: FakeWebSocket[] = [];

  readyState = FakeWebSocket.CONNECTING;
  sent: unknown[] = [];
  onopen: ((event: Event) => void) | null = null;
  onmessage: ((event: MessageEvent) => void) | null = null;
  onclose: ((event: CloseEvent) => void) | null = null;
  onerror: ((event: Event) => void) | null = null;

  constructor(readonly url: string) {
    FakeWebSocket.instances.push(this);
  }

  send(data: string) {
    this.sent.push(JSON.parse(data));
  }
  close() {
    this.readyState = FakeWebSocket.CLOSED;
  }
  /** The server accepts and sends its first messages. */
  serve(...messages: RoomServerMessage[]) {
    act(() => {
      if (this.readyState === FakeWebSocket.CONNECTING) {
        this.readyState = FakeWebSocket.OPEN;
        this.onopen?.(new Event('open'));
      }
      for (const message of messages) {
        this.onmessage?.({ data: JSON.stringify(message) } as MessageEvent);
      }
    });
  }
  drop(code: number) {
    act(() => {
      this.readyState = FakeWebSocket.CLOSED;
      this.onclose?.({ code } as CloseEvent);
    });
  }
}

const socket = () => FakeWebSocket.instances.at(-1)!;

/** The room view opens its socket in an effect, a moment after it shows up. */
const socketOpened = () =>
  vi.waitFor(() => expect(FakeWebSocket.instances.length).toBeGreaterThan(0));

beforeEach(() => {
  FakeWebSocket.instances = [];
  vi.stubGlobal('WebSocket', FakeWebSocket);
  window.localStorage.clear();
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  render(<RouterProvider router={router} />);
  return router;
}

const room = (me: RoomPlayerState | null): RoomResponse => ({
  code: CODE,
  me: me && { id: me.id, name: me.name, isHost: me.isHost },
  settings: me?.isHost ? DEFAULT_SETTINGS : null,
});

/** The room's snapshot, idle unless told otherwise. */
function roomSnapshot(
  overrides: Partial<Extract<RoomServerMessage, { type: 'state.snapshot' }>> = {},
): RoomServerMessage {
  const page = snapshot();
  return {
    type: 'state.snapshot',
    serverNow: page.serverNow,
    phase: page.phase,
    connection: 'connected',
    round: page.round,
    levelEnd: null,
    gameOver: null,
    ranking: [],
    resumable: null,
    players: [HOST, GUEST],
    ...overrides,
  };
}

/** A round in progress, from the game view fixtures. */
const playing = () => {
  const page = snapshot({ phase: 'playing' });
  return roomSnapshot({ phase: 'playing', round: page.round });
};

describe('/sala/nueva (§13.2)', () => {
  it('checks the name before it travels', async () => {
    const fetchMock = mockFetch(() => jsonResponse({ error: 'NOT_FOUND' }, 404));
    renderAt('/sala/nueva');
    fireEvent.change(screen.getByLabelText(copy.room.name.label), { target: { value: '🙂' } });
    fireEvent.click(screen.getByRole('button', { name: copy.room.create.submit }));
    expect((await screen.findByRole('alert')).textContent).toBe(copy.room.name.invalid);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('creates the room and lands in it as the host', async () => {
    const fetchMock = mockFetch((url, init) => {
      if (url === '/api/rooms' && init?.method === 'POST') return jsonResponse({ code: CODE }, 201);
      if (url === `/api/rooms/${CODE}`) return jsonResponse(room(HOST));
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });
    const router = renderAt('/sala/nueva');
    expect(screen.getByRole('heading', { name: copy.room.create.title })).toBeTruthy();
    fireEvent.change(screen.getByLabelText(copy.room.name.label), {
      target: { value: '  Juli  ' },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.room.create.submit }));

    expect(await screen.findByText(SHOWN)).toBeTruthy();
    expect(router.state.location.pathname).toBe(`/sala/${CODE}`);
    expect(sentBodies(fetchMock, '/api/rooms', 'POST')).toEqual([{ name: 'Juli' }]);
    await socketOpened();
    expect(socket().url).toBe(`ws://localhost:3000/ws/room/${CODE}`);
  });

  it('says so when creating is rate limited', async () => {
    mockFetch(() => jsonResponse({ error: 'RATE_LIMITED' }, 429));
    renderAt('/sala/nueva');
    fireEvent.change(screen.getByLabelText(copy.room.name.label), { target: { value: 'Juli' } });
    fireEvent.click(screen.getByRole('button', { name: copy.room.create.submit }));
    expect((await screen.findByRole('alert')).textContent).toBe(copy.room.rateLimited);
  });

  it('joins by code: dash while typing, inline error, then the room', async () => {
    mockFetch(() => jsonResponse(room(null)));
    const router = renderAt('/sala/nueva');
    const field = screen.getByLabelText(copy.room.join.label);
    expect(field.getAttribute('autocapitalize')).toBe('characters');

    fireEvent.change(field, { target: { value: 'k7q2' } });
    fireEvent.change(field, { target: { value: 'k7q2m9x' } });
    expect((field as HTMLInputElement).value).toBe('K7Q2-M9X');
    fireEvent.click(screen.getByRole('button', { name: copy.room.join.submit }));
    expect((await screen.findByRole('alert')).textContent).toBe(copy.room.join.invalid);
    expect(router.state.location.pathname).toBe('/sala/nueva');

    // Crockford's look-alikes are fixed: O → 0, I and L → 1.
    fireEvent.change(field, { target: { value: 'k7q2-moxl' } });
    fireEvent.click(screen.getByRole('button', { name: copy.room.join.submit }));
    expect(await screen.findByRole('heading', { name: copy.room.entry.title })).toBeTruthy();
    expect(router.state.location.pathname).toBe('/sala/K7Q2M0X1');
  });

  it('takes a pasted invite link', async () => {
    mockFetch(() => jsonResponse(room(null)));
    const router = renderAt('/sala/nueva');
    fireEvent.change(screen.getByLabelText(copy.room.join.label), {
      target: { value: `https://palabreo.app/sala/${CODE}` },
    });
    fireEvent.click(screen.getByRole('button', { name: copy.room.join.submit }));
    await screen.findByRole('heading', { name: copy.room.entry.title });
    expect(router.state.location.pathname).toBe(`/sala/${CODE}`);
  });
});

describe('/sala/:code (§13.6)', () => {
  it('sends a code typed any other way to its canonical link', async () => {
    const fetchMock = mockFetch(() => jsonResponse(room(null)));
    const router = renderAt('/sala/k7q2-m9xd');
    await screen.findByRole('heading', { name: copy.room.entry.title });
    expect(router.state.location.pathname).toBe(`/sala/${CODE}`);
    expect(fetchMock.mock.calls[0]?.[0]).toBe(`/api/rooms/${CODE}`);
  });

  it('says a room is gone, with the way to create another', async () => {
    mockFetch(() => jsonResponse({ error: 'ROOM_NOT_FOUND' }, 404));
    renderAt(`/sala/${CODE}`);
    expect(await screen.findByRole('heading', { name: copy.room.notFound.title })).toBeTruthy();
    expect(screen.getByRole('link', { name: copy.room.notFound.create }).getAttribute('href')).toBe(
      '/sala/nueva',
    );
  });

  it('explains the game, then joins; a taken name or a full room is said next to the field', async () => {
    let attempts = 0;
    const fetchMock = mockFetch((url, init) => {
      if (url === `/api/rooms/${CODE}/players` && init?.method === 'POST') {
        attempts += 1;
        if (attempts === 1) return jsonResponse({ error: 'NAME_TAKEN' }, 409);
        if (attempts === 2) return jsonResponse({ error: 'ROOM_FULL' }, 409);
        return jsonResponse(room(GUEST), 201);
      }
      return jsonResponse(room(null));
    });
    renderAt(`/sala/${CODE}`);
    expect(await screen.findByRole('heading', { name: copy.room.entry.title })).toBeTruthy();
    for (const line of copy.room.entry.howTo) expect(screen.getByText(line)).toBeTruthy();

    const name = screen.getByLabelText(copy.room.name.label);
    const enter = () =>
      fireEvent.click(screen.getByRole('button', { name: copy.room.entry.submit }));
    fireEvent.change(name, { target: { value: 'Juli' } });
    enter();
    expect((await screen.findByRole('alert')).textContent).toBe(copy.room.name.taken);
    fireEvent.change(name, { target: { value: 'Tomi' } });
    enter();
    expect((await screen.findByRole('alert')).textContent).toBe(copy.room.entry.full);
    enter();
    expect(await screen.findByText(SHOWN)).toBeTruthy();
    expect(sentBodies(fetchMock, `/api/rooms/${CODE}/players`, 'POST').at(-1)).toEqual({
      name: 'Tomi',
    });
  });
});

describe('the room view', () => {
  async function enterAs(me: RoomPlayerState) {
    const fetchMock = mockFetch((url) => {
      if (url === `/api/rooms/${CODE}`) return jsonResponse(room(me));
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });
    renderAt(`/sala/${CODE}`);
    await screen.findByText(SHOWN);
    await socketOpened();
    return fetchMock;
  }

  it('shows the host the waiting room with Iniciar, the controls and the settings', async () => {
    await enterAs(HOST);
    socket().serve(roomSnapshot());
    const lobby = screen.getByRole('heading', { name: copy.room.lobby.title }).parentElement!;
    expect(within(lobby).getByText(copy.room.lobby.hostHint)).toBeTruthy();
    expect(within(lobby).getByText('Tomi')).toBeTruthy();

    fireEvent.click(within(lobby).getByRole('button', { name: copy.room.lobby.start }));
    expect(socket().sent).toContainEqual({ type: 'game.start', from: 'new' });
    expect(screen.getByRole('heading', { name: copy.dashboard.sections.controls })).toBeTruthy();
    // The room's settings, without the sound (each device's own, §13.6).
    expect(
      await screen.findByRole('heading', { name: copy.dashboard.sections.settings }),
    ).toBeTruthy();
    expect(screen.queryByText(copy.dashboard.settings.sound)).toBeNull();
  });

  it('shows a guest the waiting room without any of the host controls', async () => {
    await enterAs(GUEST);
    socket().serve(roomSnapshot());
    expect(screen.getByText(copy.room.lobby.guestHint)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.room.lobby.start })).toBeNull();
    expect(screen.queryByRole('heading', { name: copy.dashboard.sections.controls })).toBeNull();
    expect(screen.queryByRole('heading', { name: copy.dashboard.sections.settings })).toBeNull();
    expect(screen.queryByRole('button', { name: copy.room.players.kickLabel('Juli') })).toBeNull();
  });

  it('sends words while a round runs: Enter, emptied, focus kept (§13.5)', async () => {
    await enterAs(GUEST);
    socket().serve(roomSnapshot());
    const field = screen.getByLabelText<HTMLInputElement>(copy.room.guess.label);
    expect(field.disabled).toBe(true);
    expect(field.placeholder).toBe(copy.room.guess.waiting);
    expect(field.getAttribute('enterkeyhint')).toBe('send');
    expect(field.getAttribute('autocapitalize')).toBe('off');
    expect(field.maxLength).toBe(30);

    socket().serve(playing());
    expect(field.disabled).toBe(false);
    field.focus();
    fireEvent.change(field, { target: { value: ' camión ' } });
    fireEvent.submit(field.closest('form')!);
    expect(socket().sent).toContainEqual({ type: 'guess', text: 'camión' });
    expect(field.value).toBe('');
    expect(document.activeElement).toBe(field);

    socket().serve(roomSnapshot({ phase: 'paused' }));
    expect(field.placeholder).toBe(copy.room.guess.paused);
  });

  it('shows names without @ (§7.5)', async () => {
    await enterAs(GUEST);
    socket().serve(roomSnapshot(), roundStarted(), {
      type: 'word.found',
      slotIndex: 0,
      word: 'mar',
      player: juli,
      points: 3,
      isFullWord: false,
    });
    const ranking = screen.getByRole('table');
    expect(within(ranking).getByText('juli')).toBeTruthy();
    expect(within(ranking).queryByText('@juli')).toBeNull();
    expect(screen.getByRole('status').textContent).toContain(copy.toast.lead('juli'));
  });

  it('kicks a guest after a confirmation (§13.3)', async () => {
    await enterAs(HOST);
    socket().serve(roomSnapshot());
    fireEvent.click(screen.getByRole('button', { name: copy.room.players.kickLabel('Tomi') }));
    expect(socket().sent).not.toContainEqual(expect.objectContaining({ type: 'room.kick' }));
    fireEvent.click(screen.getByRole('button', { name: copy.room.players.kickYes }));
    expect(socket().sent).toContainEqual({ type: 'room.kick', playerId: GUEST.id });
    // The host can't be kicked: no button on their own row.
    expect(screen.queryByRole('button', { name: copy.room.players.kickLabel('Juli') })).toBeNull();
  });

  it('leaves the room when kicked, without reconnecting', async () => {
    await enterAs(GUEST);
    socket().serve(roomSnapshot(), { type: 'room.closed', reason: 'kicked' });
    expect(screen.getByRole('heading', { name: copy.room.closed.kickedTitle })).toBeTruthy();
    expect(FakeWebSocket.instances).toHaveLength(1);
  });

  it('gives the room back to this tab after another one took it', async () => {
    await enterAs(GUEST);
    socket().serve(roomSnapshot());
    socket().drop(ROOM_REPLACED_CLOSE);
    expect(screen.getByRole('heading', { name: copy.room.closed.replacedTitle })).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: copy.room.closed.playHere }));
    expect(FakeWebSocket.instances).toHaveLength(2);
    socket().serve(roomSnapshot());
    expect(screen.getByText(copy.room.lobby.guestHint)).toBeTruthy();
  });

  it("keeps this device's sound preference in localStorage (§13.6)", async () => {
    await enterAs(GUEST);
    const sound = screen.getByRole('button', { name: copy.room.header.sound });
    expect(sound.getAttribute('aria-pressed')).toBe('true');
    fireEvent.click(sound);
    expect(window.localStorage.getItem(SOUND_STORAGE_KEY)).toBe('off');
    expect(sound.getAttribute('aria-pressed')).toBe('false');
  });

  it('goes back to the entry screen when the cookie stops working', async () => {
    let refused = false;
    mockFetch((url) => {
      if (url === `/api/rooms/${CODE}`) return jsonResponse(room(refused ? null : GUEST));
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });
    renderAt(`/sala/${CODE}`);
    await screen.findByText(SHOWN);
    await socketOpened();
    socket().serve(roomSnapshot());
    refused = true;
    socket().drop(1006);
    expect(await screen.findByRole('heading', { name: copy.room.entry.title })).toBeTruthy();
  });

  it('after a game over, offers the host another game and tells guests to wait', async () => {
    const over = roomSnapshot({
      phase: 'gameOver',
      gameOver: { reason: 'goalMissed', level: 2, topPlayers: [] },
    });
    await enterAs(HOST);
    socket().serve(over);
    fireEvent.click(screen.getByRole('button', { name: copy.room.lobby.startAgain }));
    expect(socket().sent).toContainEqual({ type: 'game.restart' });
    cleanup();

    await enterAs(GUEST);
    socket().serve(over);
    expect(screen.getByText(copy.room.lobby.again)).toBeTruthy();
    expect(screen.queryByRole('button', { name: copy.room.lobby.startAgain })).toBeNull();
  });

  it('keeps reading the room while offline, until it turns out gone (§13.7)', async () => {
    vi.useFakeTimers({ shouldAdvanceTime: true });
    let reads = 0;
    let gone = false;
    mockFetch((url) => {
      if (url !== `/api/rooms/${CODE}`) return jsonResponse({ error: 'NOT_FOUND' }, 404);
      reads += 1;
      return gone ? jsonResponse({ error: 'ROOM_NOT_FOUND' }, 404) : jsonResponse(room(GUEST));
    });
    renderAt(`/sala/${CODE}`);
    await screen.findByText(SHOWN);
    await socketOpened();
    socket().serve(roomSnapshot());
    socket().drop(1006);
    await vi.waitFor(() => expect(reads).toBe(2));

    gone = true;
    await act(() => vi.advanceTimersByTimeAsync(RECHECK_EVERY_MS));
    expect(await screen.findByRole('heading', { name: copy.room.notFound.title })).toBeTruthy();
    vi.useRealTimers();
  });
});
