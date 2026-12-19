import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { createMemoryRouter, RouterProvider } from 'react-router';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { copy } from '../../src/copy';
import { routes } from '../../src/router';
import { jsonResponse, me, mockFetch, sentBodies } from './render';

/** The dashboard socket never opens here: these tests are about the session gate. */
class SilentWebSocket {
  static readonly CONNECTING = 0;
  static readonly OPEN = 1;
  readyState = 0;
  onopen = null;
  onmessage = null;
  onclose = null;
  onerror = null;
  send() {}
  close() {}
}

beforeEach(() => vi.stubGlobal('WebSocket', SilentWebSocket));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function renderAt(path: string) {
  render(<RouterProvider router={createMemoryRouter(routes, { initialEntries: [path] })} />);
}

const login = copy.dashboard.login;
const sections = copy.dashboard.sections;

describe('/dashboard', () => {
  it('shows the login screen without a session, then the dashboard after the dev login', async () => {
    let loggedIn = false;
    const fetchMock = mockFetch((url, init) => {
      if (url === '/auth/dev/login' && init?.method === 'POST') {
        loggedIn = true;
        return jsonResponse({ ok: true });
      }
      if (url === '/api/me')
        return loggedIn ? jsonResponse(me) : jsonResponse({ error: 'UNAUTHORIZED' }, 401);
      return jsonResponse({ error: 'NOT_FOUND' }, 404);
    });
    renderAt('/dashboard');

    expect(await screen.findByRole('heading', { name: login.title })).toBeTruthy();
    // Both platforms are plain navigations to the server's OAuth logins.
    expect(screen.getByRole('link', { name: login.twitch }).getAttribute('href')).toBe(
      '/auth/twitch/login',
    );
    expect(screen.getByRole('link', { name: login.kick }).getAttribute('href')).toBe(
      '/auth/kick/login',
    );
    // Each carries its platform's logo, hidden from the accessible name.
    for (const [name, platform] of [
      [login.twitch, 'twitch'],
      [login.kick, 'kick'],
    ] as const) {
      const logo = screen.getByRole('link', { name }).querySelector('svg');
      expect(logo?.dataset.platform).toBe(platform);
      expect(logo?.getAttribute('aria-hidden')).toBe('true');
    }

    fireEvent.click(screen.getByRole('button', { name: login.dev }));
    expect(await screen.findByRole('heading', { name: sections.controls })).toBeTruthy();
    expect(screen.getByRole('region', { name: copy.game.label })).toBeTruthy();
    expect(sentBodies(fetchMock, '/auth/dev/login', 'POST')).toHaveLength(1);
  });

  it('explains why a platform login came back without a session', async () => {
    mockFetch(() => jsonResponse({ error: 'UNAUTHORIZED' }, 401));
    renderAt('/dashboard?login=denied');
    expect((await screen.findByRole('alert')).textContent).toBe(login.failure.denied);
  });

  it('shows everything on one page, and sends old section URLs to it', async () => {
    mockFetch(() => jsonResponse(me));
    renderAt('/dashboard/configuracion');
    expect(await screen.findByRole('heading', { name: sections.controls })).toBeTruthy();
    expect(screen.getByRole('heading', { name: sections.settings })).toBeTruthy();
    expect(screen.getByRole('heading', { name: sections.help })).toBeTruthy();
    expect(screen.getByRole('group', { name: copy.dashboard.account.title })).toBeTruthy();
    expect(screen.getByRole('region', { name: copy.game.label })).toBeTruthy();
    // OBS captures the window itself: no embedded preview, nothing framed (§7.13).
    expect(document.querySelector('iframe')).toBeNull();
  });

  it('goes back to the home page after logging out', async () => {
    const fetchMock = mockFetch((url) =>
      url === '/auth/logout' ? jsonResponse(undefined, 204) : jsonResponse(me),
    );
    renderAt('/dashboard');
    fireEvent.click(await screen.findByRole('button', { name: copy.dashboard.account.logOut }));
    expect(await screen.findByRole('heading', { level: 1, name: copy.landing.title })).toBeTruthy();
    expect(screen.queryByRole('heading', { name: login.title })).toBeNull();
    expect(sentBodies(fetchMock, '/auth/logout', 'POST')).toHaveLength(1);
  });

  it('offers to retry when the server cannot be reached', async () => {
    let up = false;
    mockFetch(() => {
      if (!up) throw new TypeError('Failed to fetch');
      return jsonResponse(me);
    });
    renderAt('/dashboard');
    expect(await screen.findByText(copy.dashboard.unavailable.text)).toBeTruthy();
    up = true;
    fireEvent.click(screen.getByRole('button', { name: copy.dashboard.unavailable.retry }));
    expect(await screen.findByRole('heading', { name: sections.controls })).toBeTruthy();
  });
});
