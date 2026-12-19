import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { Dashboard } from './routes/Dashboard';
import { LegalPage } from './features/landing/LegalPage';
import { PRIVACY_PATH, TERMS_PATH } from './features/landing/paths';
import { Landing } from './routes/Landing';
import { NewRoom } from './routes/NewRoom';
import { Room } from './routes/Room';

// Development-only pages. `import.meta.env.DEV` is a build-time constant, so the
// production build drops this branch and never emits the preview chunk.
const devRoutes: RouteObject[] = import.meta.env.DEV
  ? [
      {
        path: '/dev/design',
        lazy: async () => ({ Component: (await import('./dev/DesignPreview')).DesignPreview }),
      },
    ]
  : [];

export const routes: RouteObject[] = [
  { path: '/', element: <Landing /> },
  // The landing's legal pages (§7.10); the landing-only build has them as static pages too.
  { path: PRIVACY_PATH, element: <LegalPage kind="privacy" /> },
  { path: TERMS_PATH, element: <LegalPage kind="terms" /> },
  // The game page: one view, no sub-routes (§7.13); old section URLs land on it.
  { path: '/dashboard', element: <Dashboard /> },
  { path: '/dashboard/*', element: <Navigate to="/dashboard" replace /> },
  // Online rooms (§13): create or join by code, and each room's page.
  { path: '/sala/nueva', element: <NewRoom /> },
  { path: '/sala/:code', element: <Room /> },
  ...devRoutes,
];

export const router = createBrowserRouter(routes);
