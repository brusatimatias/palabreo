// Where the landing's buttons go (§12): the logins and the rooms. The landing-only build is a static site on its own
// domain, so it links to the app's origin, baked in at build time (`VITE_APP_URL`); the app build
// serves the landing at `/` of its own origin and links relatively.
import type { StreamerPlatform } from '@palabreo/shared';

export type LoginPlatform = Exclude<StreamerPlatform, 'dev'>;

const APP_URL = import.meta.env.VITE_APP_URL ?? '';

/** A path of the app, on its origin. */
function inApp(path: string, appUrl: string): string {
  return `${appUrl.replace(/\/+$/, '')}${path}`;
}

/** The app's login route for a platform; the server sends the browser on to its OAuth page. */
export function loginUrl(platform: LoginPlatform, appUrl: string = APP_URL): string {
  return inApp(`/auth/${platform}/login`, appUrl);
}

/** "Crear una sala": the app's `/sala/nueva` (§13.2). */
export function newRoomUrl(appUrl: string = APP_URL): string {
  return inApp('/sala/nueva', appUrl);
}

/** A room's page from its code, already normalized (§13.2). */
export function roomUrl(code: string, appUrl: string = APP_URL): string {
  return inApp(`/sala/${code}`, appUrl);
}
