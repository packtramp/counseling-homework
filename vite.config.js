import { defineConfig } from 'vite'
import react from '@vitejs/plugin-react'
import { VitePWA } from 'vite-plugin-pwa'

// https://vite.dev/config/
export default defineConfig({
  // Local testing only: test/e2e/api-server.mjs runs the api/ functions against the emulators.
  server: process.env.API_PROXY ? { proxy: { '^/api/(?!_lib)': process.env.API_PROXY } } : undefined,
  plugins: [
    react(),
    VitePWA({
      registerType: 'autoUpdate',
      workbox: {
        navigateFallbackDenylist: [/^\/api\//, /\.png$/i, /\.jpg$/i, /\.jpeg$/i, /\.gif$/i, /\.svg$/i, /\.ico$/i, /\.webp$/i],
        skipWaiting: true,
        clientsClaim: true
      },
      manifest: {
        name: 'Counseling Homework',
        short_name: 'Homework',
        description: 'Biblical counseling homework tracker',
        theme_color: '#2c5282',
        background_color: '#ffffff',
        display: 'standalone',
        start_url: '/',
        icons: [
          {
            src: '/icon-192.png',
            sizes: '192x192',
            type: 'image/png'
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png'
          },
          {
            src: '/icon-512.png',
            sizes: '512x512',
            type: 'image/png',
            purpose: 'maskable'
          }
        ]
      }
    })
  ],
})
