import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { Capacitor } from '@capacitor/core';
import '@fontsource/noto-sans-thai/400.css';
import '@fontsource/noto-sans-thai/600.css';
import '@fontsource/noto-sans-thai/700.css';
import './index.css';
import { App } from './App';
import { requestPersistentStorage } from './db/db';

requestPersistentStorage();

// Offline caching for the web PWA only. The Android/Windows apps already ship their files locally,
// and a service worker there could serve stale files after an app update.
if (!Capacitor.isNativePlatform() && location.protocol.startsWith('http')) {
  import('virtual:pwa-register').then(({ registerSW }) => registerSW({ immediate: true }));
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
