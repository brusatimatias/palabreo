import { createBrowserRouter, type RouteObject } from 'react-router';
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
  { path: '/dashboard', element: <Dashboard /> },
  { path: '/overlay/:token', element: <Overlay /> },
  ...devRoutes,
];

export const router = createBrowserRouter(routes);
