import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './design/global.css';
import { Landing } from './routes/Landing';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Landing />
  </StrictMode>,
);
