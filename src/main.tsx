import { createRoot } from 'react-dom/client';
import App from './App.tsx';
import { ErrorBoundary } from './components/ErrorBoundary.tsx';
import './index.css';

// Ignore transient @vite/client HMR WebSocket closures behind cloud proxies
window.addEventListener('unhandledrejection', (event) => {
  const reason = event.reason;
  const msg =
    typeof reason === 'string'
      ? reason
      : reason instanceof Error
        ? `${reason.message} ${reason.stack ?? ''}`
        : String(reason ?? '');

  if (
    /WebSocket closed without opened/i.test(msg) ||
    (/@vite\/client/i.test(msg) && /WebSocket/i.test(msg))
  ) {
    event.preventDefault();
  }
});

createRoot(document.getElementById('root')!).render(
  <ErrorBoundary>
    <App />
  </ErrorBoundary>
);
