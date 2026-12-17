import { createBrowserRouter } from 'react-router';
import { Dashboard } from './routes/Dashboard';
import { Landing } from './routes/Landing';
import { Overlay } from './routes/Overlay';

export const routes = [
  { path: '/', element: <Landing /> },
  { path: '/dashboard', element: <Dashboard /> },
  { path: '/overlay/:token', element: <Overlay /> },
];

export const router = createBrowserRouter(routes);
