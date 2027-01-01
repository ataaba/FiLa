import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { BrowserRouter } from 'react-router-dom';
import App from './App';
import { AuthProvider } from './auth/AuthContext';
import { ReferentielsProvider } from './lib/referentiels';
import './index.css';

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <BrowserRouter>
      <AuthProvider>
        <ReferentielsProvider>
          <App />
        </ReferentielsProvider>
      </AuthProvider>
    </BrowserRouter>
  </StrictMode>,
);

// PWA : cache des pages publiques (cahier des charges, 8).
if ('serviceWorker' in navigator && import.meta.env.PROD) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js').catch(() => undefined);
  });
}
