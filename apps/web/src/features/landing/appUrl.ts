// Where the landing's login buttons go (§12). The landing-only build is a static site on its own
// domain, so it links to the app's origin, baked in at build time (`VITE_APP_URL`); the app build
// serves the landing at `/` of its own origin and links relatively.
import type { StreamerPlatform } from '@palabreo/shared';

export type LoginPlatform = Exclude<StreamerPlatform, 'dev'>;

const APP_URL = import.meta.env.VITE_APP_URL ?? '';

/** The app's login route for a platform; the server sends the browser on to its OAuth page. */
export function loginUrl(platform: LoginPlatform, appUrl: string = APP_URL): string {
  return `${appUrl.replace(/\/+$/, '')}/auth/${platform}/login`;
}
