import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { AccountSection } from './features/dashboard/AccountSection';
import { GameSection } from './features/dashboard/GameSection';
import { OverlaySection } from './features/dashboard/OverlaySection';
import { SettingsSection } from './features/dashboard/SettingsSection';
import { Dashboard } from './routes/Dashboard';
import { Landing } from './routes/Landing';
import { Overlay } from './routes/Overlay';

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
  {
    // Every section has its own URL, so a reload keeps it (§7.9).
    path: '/dashboard',
    element: <Dashboard />,
    children: [
      { index: true, element: <GameSection /> },
      { path: 'configuracion', element: <SettingsSection /> },
      { path: 'overlay', element: <OverlaySection /> },
      { path: 'cuenta', element: <AccountSection /> },
      { path: '*', element: <Navigate to="/dashboard" replace /> },
    ],
  },
  { path: '/overlay/:token', element: <Overlay /> },
  ...devRoutes,
];

export const router = createBrowserRouter(routes);
