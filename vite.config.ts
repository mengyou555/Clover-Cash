import { defineConfig } from 'vitest/config';
import react from '@vitejs/plugin-react';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    react(),
    tailwindcss(),
    VitePWA({
      registerType: 'autoUpdate',
      // Registered manually in main.tsx, only for the web build (not inside Capacitor/Electron).
      injectRegister: false,
      includeAssets: ['favicon.ico', 'icon.svg', 'apple-touch-icon-180x180.png'],
      manifest: {
        name: 'Clover Cash · บันทึกรายรับรายจ่าย',
        short_name: 'Clover Cash',
        description: 'จดรายรับรายจ่ายไว ใช้ได้แม้ไม่มีเน็ต',
        lang: 'th',
        start_url: './',
        scope: './',
        display: 'standalone',
        orientation: 'portrait',
        background_color: '#121212',
        theme_color: '#121212',
        icons: [
          { src: 'pwa-64x64.png', sizes: '64x64', type: 'image/png' },
          { src: 'pwa-192x192.png', sizes: '192x192', type: 'image/png' },
          { src: 'pwa-512x512.png', sizes: '512x512', type: 'image/png' },
          { src: 'maskable-icon-512x512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      workbox: {
        // Precache everything, including fonts and the lazily-loaded SheetJS chunk, so export works offline.
        globPatterns: ['**/*.{js,css,html,svg,png,ico,woff,woff2}'],
        // The slip-reading OCR engine (~12 MB) isn't pushed to every visitor: it's cached the first
        // time a slip is read, and works offline from then on. (The Android/Windows apps bundle it.)
        globIgnores: ['ocr/**'],
        runtimeCaching: [
          {
            urlPattern: ({ url }) => url.pathname.includes('/ocr/'),
            handler: 'CacheFirst',
            options: { cacheName: 'me2-ocr', expiration: { maxEntries: 10 } },
          },
        ],
        maximumFileSizeToCacheInBytes: 3 * 1024 * 1024,
        navigateFallback: 'index.html',
      },
    }),
  ],
  // Relative asset paths so the same build loads from file:// in Electron
  // and from https://localhost in Capacitor.
  base: './',
  build: {
    rollupOptions: {
      input: {
        app: 'index.html',
        recurringWorker: 'recurring-worker.html',
      },
    },
  },
  test: {
    environment: 'node',
    setupFiles: ['fake-indexeddb/auto'],
  },
});
