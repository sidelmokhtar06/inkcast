/// <reference types="vitest/config" />
import { defineConfig } from 'vite';
import tailwindcss from '@tailwindcss/vite';
import { VitePWA } from 'vite-plugin-pwa';

export default defineConfig({
  plugins: [
    tailwindcss(),
    // Offline: our own service worker (src/sw.ts); the plugin only injects the list of built files
    // and writes the web app manifest. No Workbox code ships to the phone.
    VitePWA({
      strategies: 'injectManifest',
      srcDir: 'src',
      filename: 'sw.ts',
      injectRegister: false, // registered in main.tsx
      manifest: {
        name: 'Inkcast',
        short_name: 'Inkcast',
        description: 'Whiteboard lessons with voice, offline.',
        start_url: '.',
        scope: '.',
        display: 'standalone',
        background_color: '#F1EAD8',
        theme_color: '#1F2A44',
        // "Share to Inkcast": once installed on Android, Inkcast is in the Share menu for lesson files
        // (e.g. from WhatsApp). src/sw.ts receives the file; App opens it.
        share_target: {
          action: 'share-target',
          method: 'POST',
          enctype: 'multipart/form-data',
          params: { files: [{ name: 'lesson', accept: ['.inkcast', 'application/octet-stream', 'application/zip'] }] },
        },
        icons: [
          { src: 'icon-192.png', sizes: '192x192', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png' },
          { src: 'icon-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
        ],
      },
      injectManifest: { globPatterns: ['**/*.{js,css,html,svg,png,webmanifest,inkcast}'] },
    }),
  ],
  // Vite compiles JSX straight to Preact, so we don't need @preact/preset-vite (no hot reload; fine).
  oxc: { jsx: { runtime: 'automatic', importSource: 'preact' } },
  resolve: {
    alias: { react: 'preact/compat', 'react-dom': 'preact/compat' },
  },
  test: {
    include: ['src/**/*.test.ts'],
    environment: 'node',
  },
});
