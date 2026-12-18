// A stand-in for Twitch's HTTP APIs: answers by method and URL (without the query string) and
// records every request, so tests can check what was sent without touching the network.

export type FakeResponse = { status?: number; body?: unknown };
type Route = FakeResponse | ((request: RecordedRequest) => FakeResponse);

export type RecordedRequest = {
  method: string;
  url: string;
  headers: Record<string, string>;
  /** Form fields or JSON body, parsed. */
  body: Record<string, unknown> | null;
};

export function json(body: unknown, status = 200): FakeResponse {
  return { status, body };
}

function parseBody(body: RequestInit['body']): Record<string, unknown> | null {
  if (body instanceof URLSearchParams) return Object.fromEntries(body);
  if (typeof body === 'string') return JSON.parse(body) as Record<string, unknown>;
  return null;
}

export function fakeFetch(routes: Record<string, Route> = {}) {
  const table = new Map(Object.entries(routes));
  const requests: RecordedRequest[] = [];

  const fetchImpl = (input: string | URL | Request, init: RequestInit = {}): Promise<Response> => {
    const url =
      input instanceof URL ? input.toString() : typeof input === 'string' ? input : input.url;
    const method = init.method ?? 'GET';
    const request: RecordedRequest = {
      method,
      url,
      headers: Object.fromEntries(new Headers(init.headers).entries()),
      body: parseBody(init.body),
    };
    requests.push(request);
    const route = table.get(`${method} ${url.split('?')[0]}`);
    if (!route) return Promise.reject(new Error(`Unexpected request ${method} ${url}`));
    const { status = 200, body = {} } = typeof route === 'function' ? route(request) : route;
    return Promise.resolve(
      new Response(status === 204 ? null : JSON.stringify(body), {
        status,
        headers: { 'Content-Type': 'application/json' },
      }),
    );
  };

  return {
    fetch: fetchImpl,
    requests,
    /** Replaces (or adds) the answer for `METHOD url`. */
    on(key: string, route: Route) {
      table.set(key, route);
    },
    to: (key: string) => requests.filter((r) => `${r.method} ${r.url.split('?')[0]}` === key),
  };
}

// Twitch's answers, shaped as documented on dev.twitch.tv.

export const TOKEN_URL = 'POST https://id.twitch.tv/oauth2/token';
export const VALIDATE_URL = 'GET https://id.twitch.tv/oauth2/validate';
export const USERS_URL = 'GET https://api.twitch.tv/helix/users';
export const SUBSCRIPTIONS_URL = 'POST https://api.twitch.tv/helix/eventsub/subscriptions';

export function tokenBody(
  access = 'access-1',
  refresh = 'refresh-1',
  { expiresIn = 14_400, scope = ['user:read:chat'] } = {},
) {
  return {
    access_token: access,
    refresh_token: refresh,
    expires_in: expiresIn,
    scope,
    token_type: 'bearer',
  };
}

export const USER_BODY = {
  data: [
    {
      id: '141981764',
      login: 'twitchdev',
      display_name: 'TwitchDev',
      type: '',
      broadcaster_type: 'partner',
      description: 'Supporting third-party developers.',
      profile_image_url: 'https://static-cdn.jtvnw.net/jtv_user_pictures/twitchdev-profile.png',
      offline_image_url: '',
      view_count: 0,
      created_at: '2016-12-14T20:32:28Z',
    },
  ],
};

export const VALIDATE_BODY = {
  client_id: 'client-id',
  login: 'twitchdev',
  scopes: ['user:read:chat'],
  user_id: '141981764',
  expires_in: 5520838,
};

// Kick's answers, shaped as documented on docs.kick.com.

export const KICK_TOKEN_URL = 'POST https://id.kick.com/oauth/token';
export const KICK_INTROSPECT_URL = 'POST https://id.kick.com/oauth/token/introspect';
export const KICK_USERS_URL = 'GET https://api.kick.com/public/v1/users';
export const KICK_PUBLIC_KEY_URL = 'GET https://api.kick.com/public/v1/public-key';
export const KICK_SUBSCRIPTIONS = 'https://api.kick.com/public/v1/events/subscriptions';

export function kickTokenBody(
  access = 'kick-access-1',
  refresh = 'kick-refresh-1',
  { expiresIn = 7200, scope = 'user:read events:subscribe' } = {},
) {
  return {
    access_token: access,
    refresh_token: refresh,
    expires_in: expiresIn,
    scope,
    token_type: 'Bearer',
  };
}

export const KICK_USER_BODY = {
  data: [
    {
      user_id: 123456789,
      name: 'kickstreamer',
      email: 'streamer@example.com',
      profile_picture: 'https://files.kick.com/images/user/123456789/profile_image/avatar.webp',
    },
  ],
  message: 'OK',
};
