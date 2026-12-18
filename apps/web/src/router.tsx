import { createBrowserRouter, Navigate, type RouteObject } from 'react-router';
import { Dashboard } from './routes/Dashboard';
import { Landing } from './routes/Landing';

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
  // The game page: one view, no sub-routes (§7.13); old section URLs land on it.
  { path: '/dashboard', element: <Dashboard /> },
  { path: '/dashboard/*', element: <Navigate to="/dashboard" replace /> },
  ...devRoutes,
];

export const router = createBrowserRouter(routes);
