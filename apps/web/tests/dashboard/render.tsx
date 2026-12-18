// Helpers for the game page component tests: a block rendered under the page's context, and a
// scripted `fetch`.
import type { MeResponse } from '@palabreo/shared';
import { render } from '@testing-library/react';
import type { ReactElement } from 'react';
import { vi } from 'vitest';
import { type DashboardContext, DashboardContextValue } from '../../src/features/dashboard/context';
import { initialDashboardState } from '../../src/features/dashboard/state';
import { initialGameViewState } from '../../src/features/game/state';

export const me: MeResponse = {
  id: '00000000-0000-4000-8000-000000000001',
  platform: 'dev',
  login: 'dev',
  displayName: 'Streamer de prueba',
  avatarUrl: null,
};

export function dashboardContext(overrides: Partial<DashboardContext> = {}): DashboardContext {
  return {
    me,
    logOut: vi.fn(() => Promise.resolve()),
    checkSession: vi.fn(),
    game: { ...initialDashboardState, game: { ...initialGameViewState, synced: true } },
    socketStatus: 'open',
    send: vi.fn(() => true),
    dismissRejection: vi.fn(),
    dismissToast: vi.fn(),
    ...overrides,
  };
}

/** Renders a block as the game page would, with `context` as the page's context. */
export function renderSection(section: ReactElement, context = dashboardContext()) {
  render(
    <DashboardContextValue.Provider value={context}>{section}</DashboardContextValue.Provider>,
  );
  return context;
}

export function jsonResponse(body: unknown, status = 200): Response {
  return new Response(body === undefined ? null : JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' },
  });
}

type Handler = (url: string, init: RequestInit | undefined) => Response | Promise<Response>;

function urlOf(input: RequestInfo | URL): string {
  if (typeof input === 'string') return input;
  return input instanceof URL ? input.href : input.url;
}

/** The parsed JSON body of a request (the API client always sends strings). */
export function bodyOf(init: RequestInit | undefined): unknown {
  return typeof init?.body === 'string' ? (JSON.parse(init.body) as unknown) : undefined;
}

/** Replaces `fetch` with `handler`; the returned mock records every call. */
export function mockFetch(handler: Handler) {
  const fetchMock = vi.fn((input: RequestInfo | URL, init?: RequestInit) =>
    Promise.resolve(handler(urlOf(input), init)),
  );
  vi.stubGlobal('fetch', fetchMock);
  return fetchMock;
}

/** The JSON bodies sent to `url` with `method`. */
export function sentBodies(fetchMock: ReturnType<typeof mockFetch>, url: string, method: string) {
  return fetchMock.mock.calls
    .filter(([input, init]) => urlOf(input) === url && init?.method === method)
    .map(([, init]) => bodyOf(init));
}
