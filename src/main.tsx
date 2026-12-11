import { createRoot } from 'react-dom/client';
import { registerSW } from 'virtual:pwa-register';
import App from './App.tsx';
import './index.css';

// Register PWA Service Worker with automatic updates in production
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  registerSW({
    immediate: true,
    onRegisterError() {
      // Prevent unhandled registration errors in restricted preview iframes
    },
  });
}

createRoot(document.getElementById('root')!).render(<App />);
