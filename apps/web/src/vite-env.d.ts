/// <reference types="vite/client" />

interface ImportMetaEnv {
  /**
   * Origin of the app (API + game page) the landing's login buttons go to, e.g.
   * `https://palabreo-app.onrender.com`. Required by the landing-only build, which is served
   * from another domain (§12); empty in the app build, where the landing shares the origin.
   */
  readonly VITE_APP_URL?: string;
}

interface ImportMeta {
  readonly env: ImportMetaEnv;
}
