// Entry of the landing-only static build (§12): every page of it loads this script, and
// `<body data-page>` says which one to render (landing/index.html, privacidad/, terminos/).
import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import './design/fonts';
import './design/global.css';
import { LegalPage } from './features/landing/LegalPage';
import { Landing } from './routes/Landing';

function Page() {
  switch (document.body.dataset.page) {
    case 'privacy':
      return <LegalPage kind="privacy" />;
    case 'terms':
      return <LegalPage kind="terms" />;
    default:
      return <Landing />;
  }
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <Page />
  </StrictMode>,
);
